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
import {
  achieveSkillMarco,
  addExperienceSkill,
  archiveExperienceSkill,
  applyTaskDoneToExperience,
  loadExperience,
  logPractice,
  mergeExperienceSkills,
  removeExperienceSkill,
  restoreExperienceSkill,
  saveExperience,
  updateExperienceSkill,
  type ExperienceSkill,
  type ExperienceState,
  type SkillLevel,
} from "./experiencia";
import { setExperienceTaskDoneListener } from "./experienciaBridge";
import { dropDeletedElsewhere, settleSent } from "./syncLists";
import {
  loadPortfolioRoadmap,
  loadSkillRoadmaps,
  markPlanItemDoneByTaskId,
  notifyRoadmapUpdated,
  roadmapProgress,
  savePortfolioRoadmap,
  upsertSkillRoadmap,
} from "./experienciaRoadmap";
import {
  deleteRemoteExperienceSkill,
  fetchRemoteExperience,
  pushRemoteExperienceSkill,
  pushRemoteExperienceSkills,
} from "./experienciaRemote";

export type ExperienciaSyncStatus = "local" | "loading" | "synced" | "saving" | "error" | "offline";

type ExperienciaApi = {
  state: ExperienceState;
  syncStatus: ExperienciaSyncStatus;
  syncError: string;
  add: (draft: {
    name: string;
    area?: string;
    level?: SkillLevel;
    goal?: string;
    goalTargetLevel?: SkillLevel | null;
    goalAchievedAt?: string | null;
    roadmapSource?: ExperienceSkill["roadmapSource"];
  }) => { ok: true; id: string } | { ok: false; reason: string };
  update: (
    id: string,
    patch: Partial<Omit<ExperienceSkill, "id" | "createdAt" | "logs">>,
  ) => { ok: true } | { ok: false; reason: string };
  archive: (id: string) => { ok: true } | { ok: false; reason: string };
  restore: (id: string) => { ok: true } | { ok: false; reason: string };
  remove: (id: string) => void;
  log: (
    skillId: string,
    draft: { minutes?: number; note?: string; levelAfter?: SkillLevel; at?: string },
  ) => { ok: true } | { ok: false; reason: string };
  pushNow: () => Promise<void>;
};

const Ctx = createContext<ExperienciaApi | null>(null);

/* Marcas do que falta enviar; a cópia de segurança e o aviso também as lêem. */
const DIRTY_KEY = "ph-experiencia-dirty-v1";
const PENDING_DELETE_KEY = "ph-experiencia-pending-delete-v1";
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

export function ExperienciaProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ExperienceState>(() => loadExperience());
  const [syncStatus, setSyncStatus] = useState<ExperienciaSyncStatus>("loading");
  const [syncError, setSyncError] = useState("");
  const stateRef = useRef(state);
  const dirtyRef = useRef(loadIdSet(DIRTY_KEY));
  const pendingDeleteRef = useRef(loadIdSet(PENDING_DELETE_KEY));
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttempt = useRef(0);
  const missingConfig = useRef(false);

  stateRef.current = state;

  const persistLocal = useCallback((next: ExperienceState) => {
    stateRef.current = next;
    setState(next);
    saveExperience(next);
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
    const deleteIds = [...pendingDeleteRef.current];
    const dirtyIds = [...dirtyRef.current];
    if (dirtyIds.length === 0 && deleteIds.length === 0) return;

    setSyncStatus("saving");
    setSyncError("");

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

    for (const id of deleteIds) {
      const r = await deleteRemoteExperienceSkill(id);
      if (!r.ok) {
        setSyncStatus("error");
        setSyncError(r.reason);
        scheduleRetry();
        return;
      }
      pendingDeleteRef.current.delete(id);
    }
    saveIdSet(PENDING_DELETE_KEY, pendingDeleteRef.current);

    const toPush = stateRef.current.skills.filter((s) => dirtyRef.current.has(s.id));
    if (toPush.length === 1) {
      const r = await pushRemoteExperienceSkill(toPush[0]);
      if (!r.ok) {
        setSyncStatus("error");
        setSyncError(r.reason);
        scheduleRetry();
        return;
      }
      const settled = settleSent(stateRef.current.skills, toPush, [r.skill]);
      for (const id of settled.done) dirtyRef.current.delete(id);
      persistLocal({ ...stateRef.current, skills: settled.list });
    } else if (toPush.length > 1) {
      const r = await pushRemoteExperienceSkills(toPush);
      if (!r.ok) {
        setSyncStatus("error");
        setSyncError(r.reason);
        scheduleRetry();
        return;
      }
      const settled = settleSent(stateRef.current.skills, toPush, r.skills);
      for (const id of settled.done) dirtyRef.current.delete(id);
      persistLocal({ ...stateRef.current, skills: settled.list });
    }
    // Marcas do que já não existe não têm nada para enviar.
    const here = new Set(stateRef.current.skills.map((r) => r.id));
    for (const id of [...dirtyRef.current]) if (!here.has(id)) dirtyRef.current.delete(id);
    saveIdSet(DIRTY_KEY, dirtyRef.current);
    retryAttempt.current = 0;
    setSyncStatus("synced");
  }, [persistLocal]);

  const scheduleFlush = useCallback(() => {
    if (flushTimer.current) clearTimeout(flushTimer.current);
    flushTimer.current = setTimeout(() => {
      void flushPending();
    }, 450);
  }, [flushPending]);

  const persist = useCallback(
    (next: ExperienceState, dirtyIds: string[]) => {
      persistLocal(next);
      markDirty(dirtyIds);
      scheduleFlush();
    },
    [markDirty, persistLocal, scheduleFlush],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const remote = await fetchRemoteExperience();
      if (cancelled) return;
      if (!remote.ok) {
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
      const local = loadExperience();
      const merged = mergeExperienceSkills(
        dropDeletedElsewhere(local.skills, remote.skills, dirtyRef.current),
        remote.skills,
      ).filter(
        (s) => !pendingDeleteRef.current.has(s.id),
      );
      persistLocal({ version: 1, skills: merged });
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
  }, [persistLocal, scheduleFlush]);

  useEffect(() => {
    setExperienceTaskDoneListener((meta) => {
      const r = applyTaskDoneToExperience(stateRef.current, meta);
      if (!r.ok) return;
      let nextState = r.state;
      let roadmapsChanged = false;

      const portfolio = loadPortfolioRoadmap();
      if (portfolio && meta.taskId) {
        const marked = markPlanItemDoneByTaskId(portfolio, meta.taskId);
        if (marked) {
          savePortfolioRoadmap(marked);
          roadmapsChanged = true;
        }
      }

      const skillMap = loadSkillRoadmaps();
      const skillRm = skillMap[meta.skillId];
      if (skillRm && meta.taskId) {
        const marked = markPlanItemDoneByTaskId(skillRm, meta.taskId);
        if (marked) {
          let nextRm = marked;
          const progress = roadmapProgress(marked);
          if (progress.complete && !marked.completedAt) {
            const ach = achieveSkillMarco(nextState, meta.skillId);
            if (ach.ok) nextState = ach.state;
            nextRm = { ...marked, completedAt: new Date().toISOString() };
          }
          upsertSkillRoadmap(meta.skillId, nextRm);
          roadmapsChanged = true;
        }
      }

      persist(nextState, [meta.skillId]);
      if (roadmapsChanged) notifyRoadmapUpdated();
    });
    return () => setExperienceTaskDoneListener(null);
  }, [persist]);

  const pushNow = useCallback(async () => {
    if (missingConfig.current) return;
    retryAttempt.current = 0;
    if (flushTimer.current) clearTimeout(flushTimer.current);
    if (retryTimer.current) clearTimeout(retryTimer.current);
    if (dirtyRef.current.size === 0 && pendingDeleteRef.current.size === 0) {
      for (const s of stateRef.current.skills) dirtyRef.current.add(s.id);
      saveIdSet(DIRTY_KEY, dirtyRef.current);
    }
    await flushPending();
  }, [flushPending]);

  const add: ExperienciaApi["add"] = useCallback(
    (draft) => {
      const r = addExperienceSkill(stateRef.current, draft);
      if (!r.ok) return r;
      persist(r.state, [r.id]);
      return { ok: true, id: r.id };
    },
    [persist],
  );

  const update: ExperienciaApi["update"] = useCallback(
    (id, patch) => {
      const r = updateExperienceSkill(stateRef.current, id, patch);
      if (!r.ok) return r;
      persist(r.state, [id]);
      return { ok: true };
    },
    [persist],
  );

  const archive: ExperienciaApi["archive"] = useCallback(
    (id) => {
      const r = archiveExperienceSkill(stateRef.current, id);
      if (!r.ok) return r;
      persist(r.state, [id]);
      return { ok: true };
    },
    [persist],
  );

  const restore: ExperienciaApi["restore"] = useCallback(
    (id) => {
      const r = restoreExperienceSkill(stateRef.current, id);
      if (!r.ok) return r;
      persist(r.state, [id]);
      return { ok: true };
    },
    [persist],
  );

  const remove: ExperienciaApi["remove"] = useCallback(
    (id) => {
      const r = removeExperienceSkill(stateRef.current, id);
      if (!r.ok) return;
      persistLocal(r.state);
      markPendingDelete(id);
      scheduleFlush();
    },
    [markPendingDelete, persistLocal, scheduleFlush],
  );

  const log: ExperienciaApi["log"] = useCallback(
    (skillId, draft) => {
      const r = logPractice(stateRef.current, skillId, draft);
      if (!r.ok) return r;
      persist(r.state, [skillId]);
      return { ok: true };
    },
    [persist],
  );

  const value = useMemo(
    () => ({
      state,
      syncStatus,
      syncError,
      add,
      update,
      archive,
      restore,
      remove,
      log,
      pushNow,
    }),
    [state, syncStatus, syncError, add, update, archive, restore, remove, log, pushNow],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useExperiencia() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useExperiencia fora de ExperienciaProvider");
  return ctx;
}
