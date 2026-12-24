/**
 * Roadmaps Experiência (portfolio + por skill) — gerados por LLM, persistidos localmente.
 */

import {
  activeSkills,
  isStaleSkill,
  logPractice,
  practiceMinutesTotal,
  STALE_PRACTICE_DAYS,
  type ExperienceSkill,
  type ExperienceState,
} from "./experiencia";

import { notifyPrefsSaved } from "./cloudPrefs";

export const EXPERIENCIA_ROADMAP_KEY = "ph-experiencia-roadmap-v1";
export const EXPERIENCIA_SKILL_ROADMAPS_KEY = "ph-experiencia-skill-roadmaps-v1";
/** Disparado quando plano/roadmap muda por tarefa concluída (outras vistas devem recarregar). */
export const EXPERIENCIA_ROADMAP_UPDATED_EVENT = "ph-experiencia-roadmap-updated";

export function notifyRoadmapUpdated() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(EXPERIENCIA_ROADMAP_UPDATED_EVENT));
}

export type RoadmapMode = "portfolio" | "skill";

export type RoadmapHorizon = "semana" | "mes";

export type RoadmapPriority = {
  skillId: string;
  reason: string;
  focus: string;
};

export type RoadmapPlanItem = {
  id: string;
  dayOrWeek: string;
  skillId: string;
  title: string;
  minutes: number;
  why: string;
  done: boolean;
  taskId?: string;
  sourceUrl?: string;
};

export type RoadmapAlert = {
  skillId: string;
  message: string;
};

export type PortfolioRoadmap = {
  generatedAt: string;
  horizon: RoadmapHorizon;
  summaryPt: string;
  priorities: RoadmapPriority[];
  plan: RoadmapPlanItem[];
  alerts: RoadmapAlert[];
  completedAt?: string | null;
};

function planItemId() {
  return `rp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Snapshot enviado ao LLM / API. */
export type SkillRoadmapSnapshot = {
  id: string;
  name: string;
  area: string;
  level: number;
  goal: string;
  lastPracticedAt: string | null;
  minutesTotal: number;
  stale: boolean;
  daysSincePractice: number;
};

function nowIso() {
  return new Date().toISOString();
}

function clampMinutes(n: unknown): number {
  const v = Math.round(Number(n) || 0);
  if (v < 0) return 0;
  if (v > 480) return 480;
  return v;
}

function daysBetween(fromYmd: string | null, todayYmd: string): number {
  if (!fromYmd) return 0;
  const a = /^(\d{4})-(\d{2})-(\d{2})/.exec(fromYmd.trim());
  const b = /^(\d{4})-(\d{2})-(\d{2})/.exec(todayYmd.trim());
  if (!a || !b) return 0;
  const ms =
    Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3])) -
    Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
  return Math.max(0, Math.round(ms / 86_400_000));
}

function todayYmd() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function buildSkillRoadmapSnapshot(
  skills: ExperienceSkill[],
  today = todayYmd(),
): SkillRoadmapSnapshot[] {
  return skills
    .filter((s) => s.active)
    .map((s) => {
      const ref = s.lastPracticedAt || s.createdAt;
      return {
        id: s.id,
        name: s.name,
        area: s.area,
        level: s.level,
        goal: s.goal,
        lastPracticedAt: s.lastPracticedAt,
        minutesTotal: practiceMinutesTotal(s),
        stale: isStaleSkill(s, STALE_PRACTICE_DAYS, today),
        daysSincePractice: daysBetween(ref, today),
      };
    });
}

export function buildSkillRoadmapSnapshotFromState(
  state: ExperienceState,
  today = todayYmd(),
): SkillRoadmapSnapshot[] {
  return buildSkillRoadmapSnapshot(activeSkills(state), today);
}

export function coercePortfolioRoadmap(
  raw: unknown,
  knownSkillIds?: Set<string>,
): PortfolioRoadmap | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const summaryPt = String(o.summaryPt ?? "").trim();
  if (!summaryPt) return null;
  const horizon: RoadmapHorizon = o.horizon === "mes" ? "mes" : "semana";
  const generatedAt =
    typeof o.generatedAt === "string" && o.generatedAt.trim()
      ? o.generatedAt.trim()
      : nowIso();

  const allow = (id: string) => !knownSkillIds || knownSkillIds.has(id);

  const priorities: RoadmapPriority[] = [];
  if (Array.isArray(o.priorities)) {
    for (const item of o.priorities) {
      if (!item || typeof item !== "object") continue;
      const p = item as Record<string, unknown>;
      const skillId = String(p.skillId ?? "").trim();
      if (!skillId || !allow(skillId)) continue;
      priorities.push({
        skillId,
        reason: String(p.reason ?? "").trim() || "Prioridade",
        focus: String(p.focus ?? "").trim() || "Praticar",
      });
      if (priorities.length >= 5) break;
    }
  }

  const plan: RoadmapPlanItem[] = [];
  if (Array.isArray(o.plan)) {
    for (const item of o.plan) {
      if (!item || typeof item !== "object") continue;
      const p = item as Record<string, unknown>;
      const skillId = String(p.skillId ?? "").trim();
      if (!skillId || !allow(skillId)) continue;
      const title = String(p.title ?? "").trim();
      if (!title) continue;
      const taskId = typeof p.taskId === "string" ? p.taskId.trim() : "";
      const sourceUrl = typeof p.sourceUrl === "string" ? p.sourceUrl.trim() : "";
      plan.push({
        id: String(p.id ?? "").trim() || planItemId(),
        dayOrWeek: String(p.dayOrWeek ?? "").trim() || "Esta semana",
        skillId,
        title,
        minutes: clampMinutes(p.minutes),
        why: String(p.why ?? "").trim() || "Prática",
        done: Boolean(p.done),
        ...(taskId ? { taskId } : {}),
        ...(sourceUrl ? { sourceUrl } : {}),
      });
      if (plan.length >= 8) break;
    }
  }

  const alerts: RoadmapAlert[] = [];
  if (Array.isArray(o.alerts)) {
    for (const item of o.alerts) {
      if (!item || typeof item !== "object") continue;
      const a = item as Record<string, unknown>;
      const skillId = String(a.skillId ?? "").trim();
      if (!skillId || !allow(skillId)) continue;
      const message = String(a.message ?? "").trim();
      if (!message) continue;
      alerts.push({ skillId, message });
      if (alerts.length >= 10) break;
    }
  }

  if (priorities.length === 0 && plan.length === 0) return null;

  const completedAt =
    typeof o.completedAt === "string" && o.completedAt.trim()
      ? o.completedAt.trim()
      : null;

  return { generatedAt, horizon, summaryPt, priorities, plan, alerts, completedAt };
}

export function roadmapProgress(roadmap: PortfolioRoadmap): {
  done: number;
  total: number;
  ratio: number;
  complete: boolean;
} {
  const total = roadmap.plan.length;
  const done = roadmap.plan.filter((p) => p.done).length;
  return {
    done,
    total,
    ratio: total === 0 ? 0 : done / total,
    complete: total > 0 && done >= total,
  };
}

export function markPlanItemDone(
  roadmap: PortfolioRoadmap,
  planItemId: string,
  done = true,
): PortfolioRoadmap {
  return {
    ...roadmap,
    plan: roadmap.plan.map((p) => (p.id === planItemId ? { ...p, done } : p)),
  };
}

export function attachTaskToPlanItem(
  roadmap: PortfolioRoadmap,
  planItemId: string,
  taskId: string,
): PortfolioRoadmap {
  const tid = taskId.trim();
  return {
    ...roadmap,
    plan: roadmap.plan.map((p) =>
      p.id === planItemId ? { ...p, taskId: tid || undefined } : p,
    ),
  };
}

export function markPlanItemDoneByTaskId(
  roadmap: PortfolioRoadmap,
  taskId: string,
): PortfolioRoadmap | null {
  const tid = taskId.trim();
  if (!tid) return null;
  if (!roadmap.plan.some((p) => p.taskId === tid)) return null;
  return {
    ...roadmap,
    plan: roadmap.plan.map((p) => (p.taskId === tid ? { ...p, done: true } : p)),
  };
}

/** Se o plano está 100% done, sobe nível da skill (máx. 5). */
export function tryLevelUpFromRoadmap(
  state: ExperienceState,
  skillId: string,
  roadmap: PortfolioRoadmap,
): {
  state: ExperienceState;
  roadmap: PortfolioRoadmap;
  leveledUp: boolean;
  fromLevel?: number;
  toLevel?: number;
} {
  const progress = roadmapProgress(roadmap);
  if (!progress.complete || roadmap.completedAt) {
    return { state, roadmap, leveledUp: false };
  }
  const skill = state.skills.find((s) => s.id === skillId);
  if (!skill) return { state, roadmap, leveledUp: false };
  if (skill.level >= 5) {
    return {
      state,
      roadmap: { ...roadmap, completedAt: nowIso() },
      leveledUp: false,
    };
  }
  const fromLevel = skill.level;
  const toLevel = Math.min(5, (skill.level + 1) as 1 | 2 | 3 | 4 | 5);
  const logged = logPractice(state, skillId, {
    minutes: 0,
    note: `Roadmap concluído → nível ${toLevel}`,
    levelAfter: toLevel as 1 | 2 | 3 | 4 | 5,
  });
  if (!logged.ok) return { state, roadmap, leveledUp: false };
  return {
    state: logged.state,
    roadmap: { ...roadmap, completedAt: nowIso() },
    leveledUp: true,
    fromLevel,
    toLevel,
  };
}

export function loadPortfolioRoadmap(storage: Storage = localStorage): PortfolioRoadmap | null {
  try {
    const raw = storage.getItem(EXPERIENCIA_ROADMAP_KEY);
    if (!raw) return null;
    return coercePortfolioRoadmap(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function savePortfolioRoadmap(
  roadmap: PortfolioRoadmap | null,
  storage: Storage = localStorage,
): void {
  if (!roadmap) {
    storage.removeItem(EXPERIENCIA_ROADMAP_KEY);
    notifyPrefsSaved();
    return;
  }
  storage.setItem(EXPERIENCIA_ROADMAP_KEY, JSON.stringify(roadmap));
  notifyPrefsSaved();
}

/** Mapa skillId → roadmap individual. */
export type SkillRoadmapMap = Record<string, PortfolioRoadmap>;

export function loadSkillRoadmaps(storage: Storage = localStorage): SkillRoadmapMap {
  try {
    const raw = storage.getItem(EXPERIENCIA_SKILL_ROADMAPS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: SkillRoadmapMap = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      const key = String(id || "").trim();
      if (!key) continue;
      const roadmap = coercePortfolioRoadmap(value, new Set([key]));
      if (roadmap) out[key] = roadmap;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveSkillRoadmaps(map: SkillRoadmapMap, storage: Storage = localStorage): void {
  storage.setItem(EXPERIENCIA_SKILL_ROADMAPS_KEY, JSON.stringify(map));
  notifyPrefsSaved();
}

export function upsertSkillRoadmap(
  skillId: string,
  roadmap: PortfolioRoadmap,
  storage: Storage = localStorage,
): SkillRoadmapMap {
  const id = skillId.trim();
  const next = { ...loadSkillRoadmaps(storage), [id]: roadmap };
  saveSkillRoadmaps(next, storage);
  return next;
}

/** Plano inicial (nível 1→2) a partir de tópicos da Biblioteca. */
export function buildStarterSkillRoadmap(opts: {
  skillId: string;
  title: string;
  topics?: { id?: string; label: string }[];
  sourceUrl?: string;
}): PortfolioRoadmap {
  const skillId = opts.skillId.trim();
  const labels = (opts.topics || [])
    .map((t) => String(t.label || "").trim())
    .filter(Boolean)
    .slice(0, 6);
  const plan: RoadmapPlanItem[] =
    labels.length > 0
      ? labels.map((label, i) => ({
          id: `rp-lib-${i}-${Math.random().toString(36).slice(2, 6)}`,
          dayOrWeek: `Etapa ${i + 1}`,
          skillId,
          title: label,
          minutes: 45,
          why: "Fundação · nível 1 → 2",
          done: false,
          ...(opts.sourceUrl ? { sourceUrl: opts.sourceUrl } : {}),
        }))
      : [
          {
            id: `rp-lib-0-${Math.random().toString(36).slice(2, 6)}`,
            dayOrWeek: "Etapa 1",
            skillId,
            title: `Explorar fundações: ${opts.title}`,
            minutes: 45,
            why: "Fundação · nível 1 → 2",
            done: false,
            ...(opts.sourceUrl ? { sourceUrl: opts.sourceUrl } : {}),
          },
          {
            id: `rp-lib-1-${Math.random().toString(36).slice(2, 6)}`,
            dayOrWeek: "Etapa 2",
            skillId,
            title: `Praticar o essencial de «${opts.title}»`,
            minutes: 60,
            why: "Marco nível 2",
            done: false,
            ...(opts.sourceUrl ? { sourceUrl: opts.sourceUrl } : {}),
          },
        ];

  return {
    generatedAt: nowIso(),
    horizon: "semana",
    summaryPt: `Plano inicial para subir de Iniciante a Básico em «${opts.title}». Conclui todas as etapas para subir de nível.`,
    priorities: [
      {
        skillId,
        reason: "Skill nova a partir da Biblioteca",
        focus: "Fundações (nível 1 → 2)",
      },
    ],
    plan,
    alerts: [],
    completedAt: null,
  };
}

export function removeSkillRoadmap(
  skillId: string,
  storage: Storage = localStorage,
): SkillRoadmapMap {
  const next = { ...loadSkillRoadmaps(storage) };
  delete next[skillId.trim()];
  saveSkillRoadmaps(next, storage);
  return next;
}
