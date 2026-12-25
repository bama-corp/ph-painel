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
import { notifyExperienceTaskDone } from "./experienciaBridge";
import { routineTaskSpent } from "./routineDayTasks";
import { readPhaseProjects } from "./projectPhaseBridge";
import { phaseActionBlock } from "./projectPhaseFlow";
import { setProjectRemovedListener } from "./projectTasksBridge";
import type { EntityId } from "./types";
import {
  createTask,
  executarWipCount,
  focusTodayCount,
  isMockTaskId,
  isPessoalPurgePending,
  loadTasks,
  markPessoalPurged,
  MAX_FOCUS_TODAY,
  mergeTasks,
  nextOccurrence,
  normalizeSubtasks,
  saveTasks,
  stripMockTasks,
  stripPessoalWorkTasks,
  touchTask,
  WIP_EXECUTAR_LIMIT,
  type Task,
  type TaskQuadrant,
  type TaskRepeat,
  type TaskStatus,
} from "./tasks";
import { todayYmd } from "./routines";
import { dropDeletedElsewhere, settleSent } from "./syncLists";
import { shiftOctoberTechTasks } from "./octoberShift";
import {
  deleteRemoteTask,
  fetchRemoteTasks,
  pushRemoteTask,
  pushRemoteTasks,
} from "./tasksRemote";

export type TaskDraft = {
  entityId: EntityId;
  title: string;
  note?: string;
  due?: string;
  at?: string;
  status?: TaskStatus;
  quadrant?: TaskQuadrant;
  focusToday?: boolean;
  timeboxMin?: number;
  dayBlock?: Task["dayBlock"];
  routineId?: string;
  bundle?: string;
  area?: Task["area"];
  projectId?: string;
  phaseId?: string;
  skillId?: string;
  repeat?: TaskRepeat;
};

export type TasksSyncStatus = "local" | "loading" | "synced" | "saving" | "error" | "offline";

type TasksApi = {
  tasks: Task[];
  syncStatus: TasksSyncStatus;
  syncError: string;
  add: (draft: TaskDraft) => { ok: true; id: string } | { ok: false; reason: string };
  setStatus: (id: string, status: TaskStatus) => { ok: true } | { ok: false; reason: string };
  setQuadrant: (id: string, quadrant: TaskQuadrant) => void;
  toggleFocusToday: (id: string) => { ok: true } | { ok: false; reason: string };
  update: (
    id: string,
    patch: Partial<
      Pick<
        Task,
        | "title"
        | "note"
        | "due"
        | "quadrant"
        | "focusToday"
        | "status"
        | "timeboxMin"
        | "dayBlock"
        | "bundle"
        | "area"
        | "projectId"
        | "phaseId"
        | "skillId"
        | "subtasks"
        | "repeat"
      >
    >,
  ) => { ok: true } | { ok: false; reason: string };
  remove: (id: string) => void;
  /** Volta a pôr uma tarefa que acabou de ser apagada. */
  restore: (task: Task) => void;
  /** Tira as tarefas da rotina cujo dia já passou. O registo fica no histórico da rotina. */
  expireSpentRoutineTasks: (today: string) => number;
  pushNow: () => Promise<void>;
};

const Ctx = createContext<TasksApi | null>(null);

const DIRTY_KEY = "ph-tarefas-dirty-v1";
const PENDING_DELETE_KEY = "ph-tarefas-pending-delete-v1";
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

export function TasksProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>(() => {
    const stripped = stripMockTasks(loadTasks());
    const pessoal = isPessoalPurgePending() ? stripPessoalWorkTasks(stripped.tasks) : stripped;
    return shiftOctoberTechTasks(pessoal.tasks).tasks;
  });
  const [syncStatus, setSyncStatus] = useState<TasksSyncStatus>("loading");
  const [syncError, setSyncError] = useState("");
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  const dirtyRef = useRef<Set<string>>(loadIdSet(DIRTY_KEY));
  const pendingDeleteRef = useRef<Set<string>>(loadIdSet(PENDING_DELETE_KEY));
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttempt = useRef(0);
  const flushing = useRef(false);
  const missingConfig = useRef(false);
  const flushPendingRef = useRef<() => Promise<void>>(async () => {});

  const persistLocal = useCallback((next: Task[]) => {
    // Várias alterações seguidas partem sempre da última, não da que está no ecrã.
    tasksRef.current = next;
    setTasks(next);
    saveTasks(next);
  }, []);

  const queueDeletes = useCallback((removedIds: string[]) => {
    if (!removedIds.length) return;
    for (const id of removedIds) {
      dirtyRef.current.delete(id);
      pendingDeleteRef.current.add(id);
    }
    saveIdSet(DIRTY_KEY, dirtyRef.current);
    saveIdSet(PENDING_DELETE_KEY, pendingDeleteRef.current);
  }, []);

  /** Tira mocks (e, uma vez, Minhas tarefas) e marca-os para apagar na BD remota. */
  const purgeMocks = useCallback((list: Task[]) => {
    const mocks = stripMockTasks(list);
    const pessoal = isPessoalPurgePending()
      ? stripPessoalWorkTasks(mocks.tasks)
      : { tasks: mocks.tasks, removedIds: [] as string[] };
    const removedIds = [...mocks.removedIds, ...pessoal.removedIds];
    if (removedIds.length) {
      queueDeletes(removedIds);
      for (const id of [...dirtyRef.current]) {
        if (isMockTaskId(id)) {
          dirtyRef.current.delete(id);
          pendingDeleteRef.current.add(id);
        }
      }
      saveIdSet(DIRTY_KEY, dirtyRef.current);
      saveIdSet(PENDING_DELETE_KEY, pendingDeleteRef.current);
    }
    return pessoal.tasks.filter((t) => !pendingDeleteRef.current.has(t.id));
  }, [queueDeletes]);

  const markDirty = useCallback((ids: string[]) => {
    for (const id of ids) {
      dirtyRef.current.add(id);
      pendingDeleteRef.current.delete(id);
    }
    saveIdSet(DIRTY_KEY, dirtyRef.current);
    saveIdSet(PENDING_DELETE_KEY, pendingDeleteRef.current);
  }, []);

  const markPendingDelete = useCallback((id: string) => {
    dirtyRef.current.delete(id);
    pendingDeleteRef.current.add(id);
    saveIdSet(DIRTY_KEY, dirtyRef.current);
    saveIdSet(PENDING_DELETE_KEY, pendingDeleteRef.current);
  }, []);

  const clearDirty = useCallback((ids: string[]) => {
    for (const id of ids) dirtyRef.current.delete(id);
    saveIdSet(DIRTY_KEY, dirtyRef.current);
  }, []);

  const clearPendingDelete = useCallback((ids: string[]) => {
    for (const id of ids) pendingDeleteRef.current.delete(id);
    saveIdSet(PENDING_DELETE_KEY, pendingDeleteRef.current);
  }, []);

  const flushPending = useCallback(async () => {
    if (missingConfig.current || flushing.current) return;
    const dirtyIds = [...dirtyRef.current];
    const deleteIds = [...pendingDeleteRef.current];
    if (dirtyIds.length === 0 && deleteIds.length === 0) {
      setSyncStatus((s) => (s === "saving" || s === "error" || s === "offline" ? "synced" : s));
      setSyncError("");
      retryAttempt.current = 0;
      return;
    }

    flushing.current = true;
    setSyncStatus("saving");

    try {
      const toUpsert = tasksRef.current.filter((t) => dirtyRef.current.has(t.id));
      let failed = false;
      let lastReason = "";

      if (toUpsert.length === 1) {
        const r = await pushRemoteTask(toUpsert[0]);
        if (!r.ok) {
          failed = true;
          lastReason = r.reason;
        } else {
          const settled = settleSent(tasksRef.current, toUpsert, [r.task]);
          clearDirty(settled.done);
          persistLocal(settled.list);
        }
      } else if (toUpsert.length > 1) {
        const r = await pushRemoteTasks(toUpsert);
        if (!r.ok) {
          failed = true;
          lastReason = r.reason;
        } else {
          const settled = settleSent(tasksRef.current, toUpsert, r.tasks);
          clearDirty(settled.done);
          persistLocal(settled.list);
        }
      }

      for (const id of deleteIds) {
        if (!pendingDeleteRef.current.has(id)) continue;
        const r = await deleteRemoteTask(id);
        if (!r.ok) {
          failed = true;
          lastReason = r.reason;
        } else {
          clearPendingDelete([id]);
        }
      }

      if (failed) {
        setSyncStatus("error");
        setSyncError(lastReason || "Falha ao sincronizar.");
        if (retryAttempt.current < MAX_RETRIES) {
          const delay = RETRY_BASE_MS * 2 ** retryAttempt.current;
          retryAttempt.current += 1;
          if (retryTimer.current) clearTimeout(retryTimer.current);
          retryTimer.current = setTimeout(() => {
            void flushPendingRef.current();
          }, delay);
        }
        return;
      }

      retryAttempt.current = 0;
      // Marcas de tarefas que já não existem não têm nada para enviar.
      const here = new Set(tasksRef.current.map((t) => t.id));
      clearDirty([...dirtyRef.current].filter((id) => !here.has(id)));
      if (dirtyRef.current.size > 0 || pendingDeleteRef.current.size > 0) {
        // Mudou alguma coisa durante o envio: vai a seguir.
        flushTimer.current = setTimeout(() => void flushPendingRef.current(), 450);
        return;
      }
      setSyncStatus("synced");
      setSyncError("");
    } finally {
      flushing.current = false;
    }
  }, [clearDirty, clearPendingDelete, persistLocal]);

  flushPendingRef.current = flushPending;

  const scheduleFlush = useCallback(() => {
    if (missingConfig.current) return;
    if (flushTimer.current) clearTimeout(flushTimer.current);
    flushTimer.current = setTimeout(() => {
      void flushPendingRef.current();
    }, 450);
  }, []);

  const persist = useCallback(
    (next: Task[], dirtyIds: string[]) => {
      persistLocal(next);
      if (dirtyIds.length) markDirty(dirtyIds);
      scheduleFlush();
    },
    [markDirty, persistLocal, scheduleFlush],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setSyncStatus("loading");
      const localShift = shiftOctoberTechTasks(purgeMocks(loadTasks()));
      persistLocal(localShift.tasks);
      if (localShift.changedIds.length) markDirty(localShift.changedIds);

      const r = await fetchRemoteTasks();
      if (cancelled) return;
      if (!r.ok) {
        if (r.missingConfig) {
          missingConfig.current = true;
          setSyncStatus("local");
          setSyncError(r.reason);
        } else {
          setSyncStatus("offline");
          setSyncError(r.reason);
        }
        if (isPessoalPurgePending()) markPessoalPurged();
        // Mesmo offline: limpa mocks locais e tenta apagar na BD quando voltar
        if (pendingDeleteRef.current.size > 0 || localShift.changedIds.length > 0) scheduleFlush();
        return;
      }
      const merged = purgeMocks(mergeTasks(
          dropDeletedElsewhere(localShift.tasks, r.tasks, dirtyRef.current),
          r.tasks,
          pendingDeleteRef.current,
        ));
      const mergedShift = shiftOctoberTechTasks(merged);
      if (isPessoalPurgePending()) markPessoalPurged();
      persistLocal(mergedShift.tasks);
      if (mergedShift.changedIds.length) markDirty(mergedShift.changedIds);
      setSyncStatus("synced");
      setSyncError("");
      if (
        dirtyRef.current.size > 0 ||
        pendingDeleteRef.current.size > 0 ||
        mergedShift.changedIds.length > 0
      ) {
        scheduleFlush();
      }
    })();
    return () => {
      cancelled = true;
      if (flushTimer.current) clearTimeout(flushTimer.current);
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, [markDirty, persistLocal, purgeMocks, scheduleFlush]);

  const pushNow = useCallback(async () => {
    if (missingConfig.current) return;
    retryAttempt.current = 0;
    if (flushTimer.current) clearTimeout(flushTimer.current);
    if (retryTimer.current) clearTimeout(retryTimer.current);
    if (dirtyRef.current.size === 0 && pendingDeleteRef.current.size === 0) {
      for (const t of tasksRef.current) dirtyRef.current.add(t.id);
      saveIdSet(DIRTY_KEY, dirtyRef.current);
    }
    await flushPending();
  }, [flushPending]);

  /** Se a concluída se repete, junta já a seguinte. */
  const withNext = useCallback((list: Task[], id: string): { list: Task[]; ids: string[] } => {
    const done = list.find((t) => t.id === id);
    const next = done ? nextOccurrence(done, todayYmd()) : null;
    if (!next || list.some((t) => t.id === next.id)) return { list, ids: [id] };
    return { list: [next, ...list], ids: [id, next.id] };
  }, []);

  const add: TasksApi["add"] = useCallback(
    (draft) => {
      const title = draft.title.trim();
      if (!title) return { ok: false, reason: "Título obrigatório." };
      const tasks = tasksRef.current;
      if (draft.focusToday && focusTodayCount(tasks, draft.entityId) >= MAX_FOCUS_TODAY) {
        return { ok: false, reason: `No máximo ${MAX_FOCUS_TODAY} prioridades «Hoje».` };
      }
      const created = createTask({ ...draft, title }, draft.at);
      const blocked = phaseActionBlock(created, created.status, readPhaseProjects(), tasks);
      if (blocked) return { ok: false, reason: blocked };
      persist([created, ...tasks], [created.id]);
      return { ok: true, id: created.id };
    },
    [persist],
  );

  const setStatus: TasksApi["setStatus"] = useCallback(
    (id, status) => {
      const tasks = tasksRef.current;
      const target = tasks.find((t) => t.id === id);
      if (!target) return { ok: false, reason: "Tarefa em falta." };
      const blocked = phaseActionBlock(target, status, readPhaseProjects(), tasks);
      if (blocked) return { ok: false, reason: blocked };
      if (
        status === "executar" &&
        target.status !== "executar" &&
        executarWipCount(tasks, target.entityId) >= WIP_EXECUTAR_LIMIT
      ) {
        return {
          ok: false,
          reason: `WIP Executar cheio (${WIP_EXECUTAR_LIMIT}). Conclui ou move uma antes.`,
        };
      }
      const next = tasks.map((t) => (t.id === id ? touchTask({ ...t, status }) : t));
      const closed = status === "feita" && target.status !== "feita";
      const saved = closed ? withNext(next, id) : { list: next, ids: [id] };
      persist(saved.list, saved.ids);
      if (status === "feita" && target.status !== "feita" && target.skillId) {
        notifyExperienceTaskDone({
          taskId: target.id,
          skillId: target.skillId,
          title: target.title,
          timeboxMin: target.timeboxMin,
        });
      }
      return { ok: true };
    },
    [persist, withNext],
  );

  const setQuadrant: TasksApi["setQuadrant"] = useCallback(
    (id, quadrant) => {
      const tasks = tasksRef.current;
      const next = tasks.map((t) => (t.id === id ? touchTask({ ...t, quadrant }) : t));
      persist(next, [id]);
    },
    [persist],
  );

  const toggleFocusToday: TasksApi["toggleFocusToday"] = useCallback(
    (id) => {
      const tasks = tasksRef.current;
      const target = tasks.find((t) => t.id === id);
      if (!target) return { ok: false, reason: "Tarefa em falta." };
      if (!target.focusToday && focusTodayCount(tasks, target.entityId) >= MAX_FOCUS_TODAY) {
        return { ok: false, reason: `No máximo ${MAX_FOCUS_TODAY} prioridades «Hoje».` };
      }
      const next = tasks.map((t) =>
        t.id === id ? touchTask({ ...t, focusToday: !t.focusToday }) : t,
      );
      persist(next, [id]);
      return { ok: true };
    },
    [persist],
  );

  const update: TasksApi["update"] = useCallback(
    (id, patch) => {
      const tasks = tasksRef.current;
      const target = tasks.find((t) => t.id === id);
      if (!target) return { ok: false, reason: "Tarefa em falta." };
      const nextStatusPreview = patch.status !== undefined ? patch.status : target.status;
      const blocked = phaseActionBlock(target, nextStatusPreview, readPhaseProjects(), tasks);
      if (blocked) return { ok: false, reason: blocked };
      if (
        patch.status === "executar" &&
        target.status !== "executar" &&
        executarWipCount(tasks, target.entityId) >= WIP_EXECUTAR_LIMIT
      ) {
        return {
          ok: false,
          reason: `WIP Executar cheio (${WIP_EXECUTAR_LIMIT}). Conclui ou move uma antes.`,
        };
      }
      const nextStatus = patch.status !== undefined ? patch.status : target.status;
      const next = tasks.map((t) =>
        t.id === id
          ? touchTask({
              ...t,
              title: patch.title !== undefined ? patch.title.trim() : t.title,
              note: patch.note !== undefined ? patch.note.trim() : t.note,
              due: patch.due !== undefined ? patch.due.trim() : t.due,
              quadrant: patch.quadrant !== undefined ? patch.quadrant : t.quadrant,
              focusToday: patch.focusToday !== undefined ? patch.focusToday : t.focusToday,
              status: nextStatus,
              timeboxMin: patch.timeboxMin !== undefined ? patch.timeboxMin : t.timeboxMin,
              dayBlock: patch.dayBlock !== undefined ? patch.dayBlock : t.dayBlock,
              bundle: patch.bundle !== undefined ? patch.bundle.trim() : t.bundle,
              area: patch.area !== undefined ? patch.area : t.area,
              projectId: patch.projectId !== undefined ? patch.projectId.trim() : t.projectId,
              phaseId: patch.phaseId !== undefined ? patch.phaseId.trim() : t.phaseId,
              skillId: patch.skillId !== undefined ? patch.skillId.trim() : t.skillId,
              subtasks:
                patch.subtasks !== undefined ? normalizeSubtasks(patch.subtasks) : t.subtasks,
              repeat: patch.repeat !== undefined ? patch.repeat : t.repeat,
            })
          : t,
      );
      const closed = nextStatus === "feita" && target.status !== "feita";
      const saved = closed ? withNext(next, id) : { list: next, ids: [id] };
      persist(saved.list, saved.ids);
      if (nextStatus === "feita" && target.status !== "feita") {
        const skillId = (patch.skillId !== undefined ? patch.skillId : target.skillId).trim();
        if (skillId) {
          notifyExperienceTaskDone({
            taskId: target.id,
            skillId,
            title: patch.title !== undefined ? patch.title.trim() : target.title,
            timeboxMin:
              patch.timeboxMin !== undefined ? patch.timeboxMin : target.timeboxMin,
          });
        }
      }
      return { ok: true };
    },
    [persist, withNext],
  );

  const restore: TasksApi["restore"] = useCallback(
    (task) => {
      if (tasksRef.current.some((t) => t.id === task.id)) return;
      persist([touchTask(task), ...tasksRef.current], [task.id]);
    },
    [persist],
  );

  const remove: TasksApi["remove"] = useCallback(
    (id) => {
      persistLocal(tasksRef.current.filter((t) => t.id !== id));
      markPendingDelete(id);
      scheduleFlush();
    },
    [markPendingDelete, persistLocal, scheduleFlush],
  );

  const expireSpentRoutineTasks = useCallback(
    (today: string) => {
      const victims = tasksRef.current.filter((t) => routineTaskSpent(t, today));
      if (victims.length === 0) return 0;
      const ids = new Set(victims.map((t) => t.id));
      persistLocal(tasksRef.current.filter((t) => !ids.has(t.id)));
      queueDeletes([...ids]);
      scheduleFlush();
      return ids.size;
    },
    [persistLocal, queueDeletes, scheduleFlush],
  );

  const removeForProject = useCallback(
    (projectId: string) => {
      const pid = projectId.trim();
      if (!pid) return;
      const victims = tasksRef.current.filter((t) => t.projectId === pid);
      if (victims.length === 0) return;
      const ids = victims.map((t) => t.id);
      persistLocal(tasksRef.current.filter((t) => t.projectId !== pid));
      queueDeletes(ids);
      scheduleFlush();
    },
    [persistLocal, queueDeletes, scheduleFlush],
  );

  useEffect(() => {
    setProjectRemovedListener(removeForProject);
    return () => setProjectRemovedListener(null);
  }, [removeForProject]);

  const value = useMemo(
    () => ({
      tasks,
      syncStatus,
      syncError,
      add,
      setStatus,
      setQuadrant,
      toggleFocusToday,
      update,
      remove,
      restore,
      expireSpentRoutineTasks,
      pushNow,
    }),
    [
      tasks,
      syncStatus,
      syncError,
      add,
      setStatus,
      setQuadrant,
      toggleFocusToday,
      update,
      remove,
      restore,
      expireSpentRoutineTasks,
      pushNow,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTasks() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTasks fora de TasksProvider");
  return ctx;
}
