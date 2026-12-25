import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { EntityId } from "./types";
import {
  applyLifeRoutineSeed,
  LIFE_ROUTINE_ID_PREFIX,
  lifeRoutineSeededRemotely,
  lifeRoutineSeedPending,
  markLifeRoutineSeeded,
  obsoleteLifeRoutineIds,
} from "./lifeRoutine";
import {
  createRoutine,
  isoWeekday,
  layoutWeekday,
  normalizeStartsAt,
  normalizeYmd,
  loadRoutines,
  mergeRoutines,
  placeRoutine,
  saveRoutines,
  todayYmd,
  touchRoutine,
  type Routine,
  type Weekday,
} from "./routines";
import {
  deleteRemoteRoutine,
  fetchRemoteRoutines,
  pushRemoteRoutine,
  pushRemoteRoutines,
} from "./routinesRemote";
import { routineDoneFromTasks, routineTaskDay } from "./routineDayTasks";
import { loadRoutineHistory, recordRoutineDays, saveRoutineHistory } from "./routineHistory";
import { dropDeletedElsewhere, settleSent } from "./syncLists";
import type { TaskArea, TaskDayBlock } from "./tasks";
import { focusTodayCount, MAX_FOCUS_TODAY } from "./tasks";
import { useTasks } from "./tasksStore";

type RoutineDraft = {
  entityId: EntityId;
  title: string;
  note?: string;
  weekday: Weekday;
  startsAt?: string;
  timeboxMin?: number;
  dayBlock?: TaskDayBlock;
  focusToday?: boolean;
  active?: boolean;
  area?: TaskArea;
};

export type RoutinesSyncStatus = "local" | "loading" | "synced" | "saving" | "error" | "offline";

type RoutinesApi = {
  routines: Routine[];
  syncStatus: RoutinesSyncStatus;
  syncError: string;
  add: (draft: RoutineDraft) => { ok: true } | { ok: false; reason: string };
  addMany: (drafts: RoutineDraft[]) => { ok: true; count: number } | { ok: false; reason: string };
  place: (
    id: string,
    target: { weekday: Weekday; dayBlock: TaskDayBlock; index: number },
  ) => { ok: true } | { ok: false; reason: string };
  update: (
    id: string,
    patch: Partial<
      Pick<
        Routine,
        | "title"
        | "note"
        | "weekday"
        | "startsAt"
        | "timeboxMin"
        | "dayBlock"
        | "focusToday"
        | "active"
        | "entityId"
        | "sortOrder"
        | "area"
        | "doneYmd"
      >
    >,
  ) => { ok: true } | { ok: false; reason: string };
  remove: (id: string) => void;
  spawnToday: () => number;
  pushNow: () => Promise<void>;
};

const Ctx = createContext<RoutinesApi | null>(null);

const DIRTY_KEY = "ph-rotinas-dirty-v1";
const PENDING_DELETE_KEY = "ph-rotinas-pending-delete-v1";
const MAX_RETRIES = 4;
const RETRY_BASE_MS = 800;

function loadIdSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((x): x is string => typeof x === "string"));
  } catch {
    return new Set();
  }
}

function saveIdSet(key: string, set: Set<string>) {
  localStorage.setItem(key, JSON.stringify([...set]));
}

function alreadySpawnedToday(tasks: { routineId: string; due: string; at: string }[], routineId: string, ymd: string) {
  return tasks.some(
    (t) => t.routineId === routineId && (t.due === ymd || t.at === ymd),
  );
}

export function RoutinesProvider({ children }: { children: ReactNode }) {
  const { tasks, add: addTask, setStatus, expireSpentRoutineTasks, syncStatus: tasksSync } = useTasks();
  const [routines, setRoutines] = useState<Routine[]>(() => {
    const loaded = loadRoutines();
    return lifeRoutineSeedPending() ? applyLifeRoutineSeed(loaded) : loaded;
  });
  const [syncStatus, setSyncStatus] = useState<RoutinesSyncStatus>("loading");
  const [syncError, setSyncError] = useState("");
  const routinesRef = useRef(routines);
  const dirtyRef = useRef(loadIdSet(DIRTY_KEY));
  const pendingDeleteRef = useRef(loadIdSet(PENDING_DELETE_KEY));
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttempt = useRef(0);
  const missingConfig = useRef(false);
  const spawnedYmdRef = useRef("");

  routinesRef.current = routines;

  const persistLocal = useCallback((next: Routine[]) => {
    routinesRef.current = next;
    setRoutines(next);
    saveRoutines(next);
  }, []);

  const markDirty = useCallback((ids: string[]) => {
    for (const id of ids) dirtyRef.current.add(id);
    saveIdSet(DIRTY_KEY, dirtyRef.current);
  }, []);

  const markPendingDelete = useCallback((id: string) => {
    pendingDeleteRef.current.add(id);
    dirtyRef.current.delete(id);
    saveIdSet(PENDING_DELETE_KEY, pendingDeleteRef.current);
    saveIdSet(DIRTY_KEY, dirtyRef.current);
  }, []);

  const flushPending = useCallback(async () => {
    if (missingConfig.current) return;
    const dirtyIds = [...dirtyRef.current];
    const deleteIds = [...pendingDeleteRef.current];
    if (dirtyIds.length === 0 && deleteIds.length === 0) return;

    setSyncStatus("saving");
    setSyncError("");

    for (const id of deleteIds) {
      const r = await deleteRemoteRoutine(id);
      if (!r.ok) {
        setSyncStatus("error");
        setSyncError(r.reason);
        scheduleRetry();
        return;
      }
      pendingDeleteRef.current.delete(id);
    }
    saveIdSet(PENDING_DELETE_KEY, pendingDeleteRef.current);

    const toPush = routinesRef.current.filter((r) => dirtyRef.current.has(r.id));
    if (toPush.length === 1) {
      const r = await pushRemoteRoutine(toPush[0]);
      if (!r.ok) {
        setSyncStatus("error");
        setSyncError(r.reason);
        scheduleRetry();
        return;
      }
      const settled = settleSent(routinesRef.current, toPush, [r.routine]);
      for (const id of settled.done) dirtyRef.current.delete(id);
      persistLocal(settled.list);
    } else if (toPush.length > 1) {
      const r = await pushRemoteRoutines(toPush);
      if (!r.ok) {
        setSyncStatus("error");
        setSyncError(r.reason);
        scheduleRetry();
        return;
      }
      const settled = settleSent(routinesRef.current, toPush, r.routines);
      for (const id of settled.done) dirtyRef.current.delete(id);
      persistLocal(settled.list);
    }
    // Marcas do que já não existe não têm nada para enviar.
    const here = new Set(routinesRef.current.map((r) => r.id));
    for (const id of [...dirtyRef.current]) if (!here.has(id)) dirtyRef.current.delete(id);
    saveIdSet(DIRTY_KEY, dirtyRef.current);
    retryAttempt.current = 0;
    setSyncStatus("synced");

    function scheduleRetry() {
      if (retryAttempt.current >= MAX_RETRIES) {
        setSyncStatus("offline");
        return;
      }
      const delay = RETRY_BASE_MS * 2 ** retryAttempt.current;
      retryAttempt.current += 1;
      if (retryTimer.current) clearTimeout(retryTimer.current);
      retryTimer.current = setTimeout(() => {
        void flushPending();
      }, delay);
    }
  }, [persistLocal]);

  const scheduleFlush = useCallback(() => {
    if (flushTimer.current) clearTimeout(flushTimer.current);
    flushTimer.current = setTimeout(() => {
      void flushPending();
    }, 450);
  }, [flushPending]);

  const persist = useCallback(
    (next: Routine[], dirtyIds: string[]) => {
      persistLocal(next);
      markDirty(dirtyIds);
      scheduleFlush();
    },
    [markDirty, persistLocal, scheduleFlush],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const remote = await fetchRemoteRoutines();
      if (cancelled) return;
      if (!remote.ok) {
        if (lifeRoutineSeedPending()) {
          const loaded = loadRoutines();
          for (const id of obsoleteLifeRoutineIds(loaded)) markPendingDelete(id);
          const seeded = applyLifeRoutineSeed(loaded);
          markLifeRoutineSeeded();
          persist(
            seeded,
            seeded.filter((r) => r.id.startsWith(LIFE_ROUTINE_ID_PREFIX)).map((r) => r.id),
          );
        }
        if (remote.missingConfig) {
          missingConfig.current = true;
          setSyncStatus("local");
          setSyncError(remote.reason);
          return;
        }
        setSyncStatus("offline");
        setSyncError(remote.reason);
        return;
      }
      if (lifeRoutineSeedPending() && lifeRoutineSeededRemotely(remote.routines)) {
        markLifeRoutineSeeded();
      }
      let merged = mergeRoutines(
        dropDeletedElsewhere(loadRoutines(), remote.routines, dirtyRef.current),
        remote.routines,
      ).filter((r) => !pendingDeleteRef.current.has(r.id));
      if (lifeRoutineSeedPending()) {
        for (const id of obsoleteLifeRoutineIds(merged)) markPendingDelete(id);
        merged = applyLifeRoutineSeed(merged);
        markLifeRoutineSeeded();
        persist(
          merged,
          merged.filter((r) => r.id.startsWith(LIFE_ROUTINE_ID_PREFIX)).map((r) => r.id),
        );
      } else {
        persistLocal(merged);
      }
      setSyncStatus("synced");
      setSyncError("");
      if (dirtyRef.current.size > 0 || pendingDeleteRef.current.size > 0) {
        scheduleFlush();
      }
    })();
    return () => {
      cancelled = true;
      if (flushTimer.current) clearTimeout(flushTimer.current);
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, [markPendingDelete, persist, persistLocal, scheduleFlush]);

  const pushNow = useCallback(async () => {
    if (missingConfig.current) return;
    retryAttempt.current = 0;
    if (flushTimer.current) clearTimeout(flushTimer.current);
    if (retryTimer.current) clearTimeout(retryTimer.current);
    if (dirtyRef.current.size === 0 && pendingDeleteRef.current.size === 0) {
      for (const r of routinesRef.current) dirtyRef.current.add(r.id);
      saveIdSet(DIRTY_KEY, dirtyRef.current);
    }
    await flushPending();
  }, [flushPending]);

  const add: RoutinesApi["add"] = useCallback(
    (draft) => {
      const title = draft.title.trim();
      if (!title) return { ok: false, reason: "Título obrigatório." };
      const routines = routinesRef.current;
      const block = draft.dayBlock ?? "";
      const sortOrder = routines.filter((r) => r.weekday === draft.weekday && r.dayBlock === block).length;
      const created = createRoutine({ ...draft, title, sortOrder });
      const next = layoutWeekday([created, ...routines], created.weekday, {
        fromId: created.startsAt ? created.id : undefined,
      });
      const dirty = next
        .filter(
          (r) =>
            r.id === created.id || r.updatedAt !== routines.find((x) => x.id === r.id)?.updatedAt,
        )
        .map((r) => r.id);
      persist(next, dirty);
      return { ok: true };
    },
    [persist],
  );

  const addMany: RoutinesApi["addMany"] = useCallback(
    (drafts) => {
      if (!drafts.length) return { ok: false, reason: "Escolhe pelo menos um dia." };
      const routines = routinesRef.current;
      const created: Routine[] = [];
      const extra = new Map<string, number>();
      for (const draft of drafts) {
        const title = draft.title.trim();
        if (!title) return { ok: false, reason: "Título obrigatório." };
        const block = draft.dayBlock ?? "";
        const key = `${draft.weekday}:${block}`;
        const n = extra.get(key) ?? 0;
        extra.set(key, n + 1);
        const sortOrder =
          routines.filter((r) => r.weekday === draft.weekday && r.dayBlock === block).length + n;
        created.push(createRoutine({ ...draft, title, sortOrder }));
      }
      let next = [...created, ...routines];
      const days = [...new Set(created.map((r) => r.weekday))];
      for (const d of days) next = layoutWeekday(next, d);
      const dirtyIds = next
        .filter((r) => created.some((c) => c.id === r.id) || r.updatedAt !== routines.find((x) => x.id === r.id)?.updatedAt)
        .map((r) => r.id);
      persist(next, dirtyIds);
      return { ok: true, count: created.length };
    },
    [persist],
  );

  const place: RoutinesApi["place"] = useCallback(
    (id, target) => {
      const routines = routinesRef.current;
      const next = placeRoutine(routines, id, target);
      if (!next) return { ok: false, reason: "Rotina em falta." };
      if (next === routines) return { ok: true };
      const dirtyIds = next.filter((r) => routines.find((x) => x.id === r.id) !== r).map((r) => r.id);
      persist(next, dirtyIds);
      return { ok: true };
    },
    [persist],
  );

  const update: RoutinesApi["update"] = useCallback(
    (id, patch) => {
      const routines = routinesRef.current;
      const target = routines.find((r) => r.id === id);
      if (!target) return { ok: false, reason: "Rotina em falta." };
      const next = routines.map((r) =>
        r.id === id
          ? touchRoutine({
              ...r,
              title: patch.title !== undefined ? patch.title.trim() : r.title,
              note: patch.note !== undefined ? patch.note.trim() : r.note,
              weekday: patch.weekday !== undefined ? patch.weekday : r.weekday,
              startsAt:
                patch.startsAt !== undefined ? normalizeStartsAt(patch.startsAt) : r.startsAt,
              timeboxMin: patch.timeboxMin !== undefined ? patch.timeboxMin : r.timeboxMin,
              dayBlock: patch.dayBlock !== undefined ? patch.dayBlock : r.dayBlock,
              focusToday: patch.focusToday !== undefined ? patch.focusToday : r.focusToday,
              active: patch.active !== undefined ? patch.active : r.active,
              entityId: patch.entityId !== undefined ? patch.entityId : r.entityId,
              sortOrder: patch.sortOrder !== undefined ? patch.sortOrder : r.sortOrder,
              area: patch.area !== undefined ? patch.area : r.area,
              doneYmd: patch.doneYmd !== undefined ? normalizeYmd(patch.doneYmd) : r.doneYmd,
            })
          : r,
      );
      if (patch.doneYmd !== undefined) {
        const day = normalizeYmd(patch.doneYmd);
        const ymd = day || todayYmd();
        const spawned = tasks.find((t) => t.routineId === id && routineTaskDay(t) === ymd);
        if (spawned) {
          if (day && spawned.status !== "feita") setStatus(spawned.id, "feita");
          if (!day && spawned.status === "feita") setStatus(spawned.id, "para_fazer");
        }
      }
      const timeChanged =
        patch.startsAt !== undefined ||
        patch.timeboxMin !== undefined ||
        patch.weekday !== undefined ||
        patch.dayBlock !== undefined;
      if (!timeChanged) {
        persist(next, [id]);
        return { ok: true };
      }
      const days = new Set<typeof target.weekday>([target.weekday]);
      if (patch.weekday !== undefined) days.add(patch.weekday);
      const pin =
        patch.startsAt !== undefined || patch.timeboxMin !== undefined || patch.dayBlock !== undefined
          ? id
          : undefined;
      let laid = next;
      for (const d of days) laid = layoutWeekday(laid, d, pin ? { fromId: pin } : undefined);
      const dirty = laid
        .filter((r) => r.id === id || r.updatedAt !== routines.find((x) => x.id === r.id)?.updatedAt)
        .map((r) => r.id);
      persist(laid, dirty);
      return { ok: true };
    },
    [persist, setStatus, tasks],
  );

  const remove: RoutinesApi["remove"] = useCallback(
    (id) => {
      const routines = routinesRef.current;
      const target = routines.find((r) => r.id === id);
      const rest = routines.filter((r) => r.id !== id);
      const laid = target ? layoutWeekday(rest, target.weekday) : rest;
      const dirty = laid
        .filter((r) => r.updatedAt !== rest.find((x) => x.id === r.id)?.updatedAt)
        .map((r) => r.id);
      persistLocal(laid);
      if (dirty.length) markDirty(dirty);
      markPendingDelete(id);
      scheduleFlush();
    },
    [markDirty, markPendingDelete, persistLocal, scheduleFlush],
  );

  const spawnToday = useCallback(() => {
    const ymd = todayYmd();
    const wd = isoWeekday();
    let created = 0;
    let focusCreated = 0;
    const snapshot = [...routines];
    const dirtySpawn: string[] = [];

    for (const r of routines) {
      if (!r.active || r.weekday !== wd) continue;
      if (r.spawn === false) continue;
      if (r.lastSpawnYmd === ymd) continue;
      if (alreadySpawnedToday(tasks, r.id, ymd)) {
        dirtySpawn.push(r.id);
        continue;
      }

      let focus = r.focusToday;
      if (
        focus &&
        focusTodayCount(tasks, r.entityId) + focusCreated >= MAX_FOCUS_TODAY
      ) {
        focus = false;
      }

      const result = addTask({
        entityId: r.entityId,
        title: r.title,
        note: r.note,
        due: ymd,
        at: ymd,
        status: "para_fazer",
        focusToday: focus,
        timeboxMin: r.timeboxMin,
        dayBlock: r.dayBlock,
        routineId: r.id,
        area: r.area || undefined,
      });
      if (result.ok) {
        created += 1;
        if (focus) focusCreated += 1;
        dirtySpawn.push(r.id);
      }
    }

    if (dirtySpawn.length) {
      const next = snapshot.map((r) =>
        dirtySpawn.includes(r.id) ? touchRoutine({ ...r, lastSpawnYmd: ymd }) : r,
      );
      persist(next, dirtySpawn);
    }
    spawnedYmdRef.current = ymd;
    return created;
  }, [addTask, persist, routines, tasks]);

  useEffect(() => {
    if (tasksSync === "loading") return;
    if (syncStatus === "loading") return;
    const ymd = todayYmd();
    if (spawnedYmdRef.current === ymd) return;
    spawnToday();
  }, [spawnToday, syncStatus, tasksSync]);

  // O histórico dos 90 dias escreve-se daqui, só com a lista já acertada com a nuvem.
  useEffect(() => {
    if (syncStatus !== "synced" && syncStatus !== "local") return;
    const before = loadRoutineHistory();
    const after = recordRoutineDays(before, routines, todayYmd());
    if (after !== before) saveRoutineHistory(after);
  }, [routines, syncStatus]);

  // A tarefa da rotina só vale no dia. Depois disso sai da lista; o falhanço fica no histórico.
  useEffect(() => {
    if (tasksSync === "loading") return;
    if (syncStatus !== "synced" && syncStatus !== "local") return;
    const ymd = todayYmd();
    const routinesNow = routinesRef.current;
    const synced = routinesNow.map((r) => {
      const doneYmd = routineDoneFromTasks(r.id, r.doneYmd, tasks, ymd);
      return doneYmd === r.doneYmd ? r : touchRoutine({ ...r, doneYmd });
    });
    const dirty = synced.filter((r, i) => r !== routinesNow[i]).map((r) => r.id);
    if (dirty.length) {
      persist(synced, dirty);
      return;
    }
    expireSpentRoutineTasks(ymd);
  }, [expireSpentRoutineTasks, persist, routines, syncStatus, tasks, tasksSync]);

  const value = useMemo(
    () => ({
      routines,
      syncStatus,
      syncError,
      add,
      addMany,
      place,
      update,
      remove,
      spawnToday,
      pushNow,
    }),
    [routines, syncStatus, syncError, add, addMany, place, update, remove, spawnToday, pushNow],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRoutines() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useRoutines fora de RoutinesProvider");
  return ctx;
}
