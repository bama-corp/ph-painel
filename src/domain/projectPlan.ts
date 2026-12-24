/**
 * Planeamento estruturado do projecto (schema v2).
 * Campos opcionais na criação; listas com limite para não inflar sync/localStorage.
 */

import { uid } from "./money";

export type ProjectPriority = 1 | 2 | 3 | 4 | 5;

export type PhaseState = "planeada" | "em_curso" | "concluida" | "cancelada";

export type ProjectDeliverable = {
  id: string;
  title: string;
  done: boolean;
  phaseId?: string;
};

export type ProjectObjective = {
  id: string;
  title: string;
  done: boolean;
};

export type ProjectKpi = {
  id: string;
  label: string;
  target?: string;
  current?: string;
  unit?: string;
};

export type ProjectRisk = {
  id: string;
  title: string;
  severity?: "baixa" | "media" | "alta";
  mitigation?: string;
};

export type ProjectDependency = {
  id: string;
  title: string;
  resolved: boolean;
};

export type ProjectDecision = {
  id: string;
  at: string;
  text: string;
};

export type ProjectCommitment = {
  id: string;
  label: string;
  amount: number;
  due?: string;
  status?: "aberto" | "liquidado";
};

export type ProjectFinancePlan = {
  budgetInitial?: number;
  budgetCurrent?: number;
  commitments?: ProjectCommitment[];
};

export type ProjectActivity = {
  id: string;
  at: string;
  kind: string;
  text: string;
};

/** Conteúdo guardado em `plan` (Neon JSONB + localStorage). */
export type ProjectPlan = {
  objective?: string;
  expectedOutcome?: string;
  successCriteria?: string[];
  owner?: string;
  blocked?: boolean;
  blockedReason?: string;
  objectives?: ProjectObjective[];
  deliverables?: ProjectDeliverable[];
  kpis?: ProjectKpi[];
  risks?: ProjectRisk[];
  dependencies?: ProjectDependency[];
  decisions?: ProjectDecision[];
  finance?: ProjectFinancePlan;
  activityLog?: ProjectActivity[];
};

export type ProjectPhaseV2 = {
  id: string;
  title: string;
  due: string;
  /** Mantido para a UI actual e registos antigos. */
  done: boolean;
  description?: string;
  startsAt?: string;
  state?: PhaseState;
  /** 0–100; fases sem peso dividem o resto em igualdade na Fase 3+. */
  weight?: number;
  milestone?: boolean;
  deliverables?: ProjectDeliverable[];
};

const MAX_PHASES = 40;
const MAX_LIST = 30;
const MAX_LOG = 200;
const MAX_TEXT = 2000;
const MAX_SHORT = 200;

function ymd(raw: unknown): string {
  const s = String(raw ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

function trim(raw: unknown, max: number): string {
  return String(raw ?? "").trim().slice(0, max);
}

export function normalizePriority(raw: unknown): ProjectPriority | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Math.round(Number(raw));
  if (n >= 1 && n <= 5) return n as ProjectPriority;
  return null;
}

export function phaseIsDone(ph: Pick<ProjectPhaseV2, "done" | "state">): boolean {
  if (ph.state === "concluida") return true;
  if (ph.state === "cancelada") return false;
  return Boolean(ph.done);
}

/**
 * Alinha `done` e `state`. O checkbox da UI muda só `done`; se `state` já existir,
 * não pode sobrescrever o `done` (senão a fase nunca marca como concluída).
 */
export function syncPhaseFields(ph: ProjectPhaseV2): ProjectPhaseV2 {
  if (ph.state === "cancelada") {
    return { ...ph, done: false };
  }
  if (ph.done) {
    return { ...ph, state: "concluida", done: true };
  }
  if (ph.state === "concluida") {
    return { ...ph, state: "planeada", done: false };
  }
  const state: PhaseState = ph.state === "em_curso" ? "em_curso" : "planeada";
  return { ...ph, state, done: false };
}

function normalizeDeliverable(raw: unknown, i: number): ProjectDeliverable | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const title = trim(o.title, MAX_SHORT);
  if (!title) return null;
  const id = trim(o.id, 40) || `del-${i}`;
  return {
    id,
    title,
    done: Boolean(o.done),
    phaseId: trim(o.phaseId, 40) || undefined,
  };
}

export function normalizePhasesV2(raw: unknown): ProjectPhaseV2[] {
  if (!Array.isArray(raw)) return [];
  const out: ProjectPhaseV2[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const title = trim(s.title, MAX_SHORT);
    if (!title) continue;
    const id = trim(s.id, 40) || `ph-${out.length}-${Math.random().toString(36).slice(2, 7)}`;
    const stateRaw = s.state;
    const state =
      stateRaw === "planeada" ||
      stateRaw === "em_curso" ||
      stateRaw === "concluida" ||
      stateRaw === "cancelada"
        ? stateRaw
        : undefined;
    const done = Boolean(s.done);
    const dels = Array.isArray(s.deliverables)
      ? s.deliverables
          .map((d, i) => normalizeDeliverable(d, i))
          .filter((d): d is ProjectDeliverable => d !== null)
          .slice(0, 12)
      : undefined;
    const weight = Number(s.weight);
    out.push(
      syncPhaseFields({
        id,
        title,
        due: ymd(s.due),
        done,
        description: trim(s.description, MAX_TEXT) || undefined,
        startsAt: ymd(s.startsAt) || undefined,
        state,
        weight: Number.isFinite(weight) && weight >= 0 && weight <= 100 ? Math.round(weight) : undefined,
        milestone: Boolean(s.milestone),
        deliverables: dels?.length ? dels : undefined,
      }),
    );
    if (out.length >= MAX_PHASES) break;
  }
  return out;
}

function stringList(raw: unknown, max: number): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = raw
    .map((x) => trim(x, MAX_SHORT))
    .filter(Boolean)
    .slice(0, max);
  return list.length ? list : undefined;
}

function mapList<T>(raw: unknown, map: (x: unknown, i: number) => T | null, max: number): T[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = raw.map(map).filter((x): x is T => x !== null).slice(0, max);
  return list.length ? list : undefined;
}

export function emptyProjectPlan(): ProjectPlan {
  return {};
}

export function normalizeProjectPlan(raw: unknown): ProjectPlan {
  if (!raw || typeof raw !== "object") return emptyProjectPlan();
  const o = raw as Record<string, unknown>;
  const financeRaw = o.finance;
  let finance: ProjectFinancePlan | undefined;
  if (financeRaw && typeof financeRaw === "object") {
    const f = financeRaw as Record<string, unknown>;
    const bi = Number(f.budgetInitial);
    const bc = Number(f.budgetCurrent);
    const commitments = mapList(
      f.commitments,
      (x, i) => {
        if (!x || typeof x !== "object") return null;
        const c = x as Record<string, unknown>;
        const label = trim(c.label, MAX_SHORT);
        if (!label) return null;
        const amount = Number(c.amount);
        if (!Number.isFinite(amount)) return null;
        const st = c.status;
        const status: ProjectCommitment["status"] = st === "liquidado" ? "liquidado" : "aberto";
        return {
          id: trim(c.id, 40) || `com-${i}`,
          label,
          amount: Math.round(amount),
          due: ymd(c.due) || undefined,
          status,
        };
      },
      MAX_LIST,
    );
    finance = {
      ...(Number.isFinite(bi) ? { budgetInitial: Math.round(bi) } : {}),
      ...(Number.isFinite(bc) ? { budgetCurrent: Math.round(bc) } : {}),
      ...(commitments ? { commitments } : {}),
    };
    if (finance && !Object.keys(finance).length) finance = undefined;
  }

  const plan: ProjectPlan = {
    objective: trim(o.objective, MAX_TEXT) || undefined,
    expectedOutcome: trim(o.expectedOutcome, MAX_TEXT) || undefined,
    successCriteria: stringList(o.successCriteria, 12),
    owner: trim(o.owner, MAX_SHORT) || undefined,
    blocked: o.blocked === true ? true : undefined,
    blockedReason: trim(o.blockedReason, MAX_TEXT) || undefined,
    objectives: mapList(o.objectives, (x, i) => {
      if (!x || typeof x !== "object") return null;
      const obj = x as Record<string, unknown>;
      const title = trim(obj.title, MAX_SHORT);
      if (!title) return null;
      return { id: trim(obj.id, 40) || `obj-${i}`, title, done: Boolean(obj.done) };
    }, MAX_LIST),
    deliverables: mapList(o.deliverables, normalizeDeliverable, MAX_LIST),
    kpis: mapList(o.kpis, (x, i) => {
      if (!x || typeof x !== "object") return null;
      const k = x as Record<string, unknown>;
      const label = trim(k.label, MAX_SHORT);
      if (!label) return null;
      return {
        id: trim(k.id, 40) || `kpi-${i}`,
        label,
        target: trim(k.target, 80) || undefined,
        current: trim(k.current, 80) || undefined,
        unit: trim(k.unit, 40) || undefined,
      };
    }, MAX_LIST),
    risks: mapList(o.risks, (x, i) => {
      if (!x || typeof x !== "object") return null;
      const r = x as Record<string, unknown>;
      const title = trim(r.title, MAX_SHORT);
      if (!title) return null;
      const sev = r.severity;
      return {
        id: trim(r.id, 40) || `risk-${i}`,
        title,
        severity: sev === "baixa" || sev === "media" || sev === "alta" ? sev : undefined,
        mitigation: trim(r.mitigation, MAX_TEXT) || undefined,
      };
    }, MAX_LIST),
    dependencies: mapList(o.dependencies, (x, i) => {
      if (!x || typeof x !== "object") return null;
      const d = x as Record<string, unknown>;
      const title = trim(d.title, MAX_SHORT);
      if (!title) return null;
      return {
        id: trim(d.id, 40) || `dep-${i}`,
        title,
        resolved: Boolean(d.resolved),
      };
    }, MAX_LIST),
    decisions: mapList(o.decisions, (x, i) => {
      if (!x || typeof x !== "object") return null;
      const d = x as Record<string, unknown>;
      const text = trim(d.text, MAX_TEXT);
      if (!text) return null;
      return {
        id: trim(d.id, 40) || `dec-${i}`,
        at: trim(d.at, 40) || new Date().toISOString(),
        text,
      };
    }, MAX_LIST),
    finance,
    activityLog: mapList(o.activityLog, (x, i) => {
      if (!x || typeof x !== "object") return null;
      const a = x as Record<string, unknown>;
      const text = trim(a.text, MAX_TEXT);
      if (!text) return null;
      return {
        id: trim(a.id, 40) || `act-${i}`,
        at: trim(a.at, 40) || new Date().toISOString(),
        kind: trim(a.kind, 40) || "nota",
        text,
      };
    }, MAX_LOG),
  };

  return Object.fromEntries(Object.entries(plan).filter(([, v]) => v !== undefined)) as ProjectPlan;
}

/** Registo antigo sem `version` → schema 2. */
export function migrateProjectRecord<T extends Record<string, unknown>>(raw: T): T & {
  version: 2;
  category: string;
  priority: ProjectPriority | null;
  startsAt: string;
  plan: ProjectPlan;
  phases: ProjectPhaseV2[];
} {
  const phases = normalizePhasesV2(raw.phases);
  const plan = normalizeProjectPlan(raw.plan);
  const objective = plan.objective || trim(raw.note, MAX_TEXT);
  const migratedPlan =
    objective && !plan.objective ? { ...plan, objective: objective.slice(0, MAX_TEXT) } : plan;
  return {
    ...raw,
    version: 2,
    category: trim(raw.category, 60),
    priority: normalizePriority(raw.priority),
    startsAt: ymd(raw.startsAt ?? raw.starts_at),
    plan: migratedPlan,
    phases,
  } as T & {
    version: 2;
    category: string;
    priority: ProjectPriority | null;
    startsAt: string;
    plan: ProjectPlan;
    phases: ProjectPhaseV2[];
  };
}

export function newActivity(kind: string, text: string): ProjectActivity {
  return {
    id: uid("act"),
    at: new Date().toISOString(),
    kind: kind.trim().slice(0, 40) || "nota",
    text: text.trim().slice(0, MAX_TEXT),
  };
}