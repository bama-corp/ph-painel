/**
 * Normalização de projectos (v2) no servidor — manter alinhado com src/domain/projectPlan.ts
 */

const MAX_PHASES = 40;
const MAX_LIST = 30;
const MAX_LOG = 200;
const MAX_TEXT = 2000;
const MAX_SHORT = 200;

function ymd(raw) {
  const s = String(raw ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

function trim(raw, max) {
  return String(raw ?? "").trim().slice(0, max);
}

export function normalizePriority(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Math.round(Number(raw));
  if (n >= 1 && n <= 5) return n;
  return null;
}

function phaseIsDone(ph) {
  if (ph.state === "concluida") return true;
  if (ph.state === "cancelada") return false;
  return Boolean(ph.done);
}

function syncPhaseFields(ph) {
  if (ph.state === "cancelada") {
    return { ...ph, done: false };
  }
  if (ph.done) {
    return { ...ph, state: "concluida", done: true };
  }
  if (ph.state === "concluida") {
    return { ...ph, state: "planeada", done: false };
  }
  const state = ph.state === "em_curso" ? "em_curso" : "planeada";
  return { ...ph, state, done: false };
}

function normalizeDeliverable(raw, i) {
  if (!raw || typeof raw !== "object") return null;
  const title = trim(raw.title, MAX_SHORT);
  if (!title) return null;
  return {
    id: trim(raw.id, 40) || `del-${i}`,
    title,
    done: Boolean(raw.done),
    phaseId: trim(raw.phaseId, 40) || undefined,
  };
}

export function normalizeProjectPhases(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const title = trim(item.title, MAX_SHORT);
    if (!title) continue;
    const id = trim(item.id, 40) || `ph-${out.length}`;
    const stateRaw = item.state;
    const state =
      stateRaw === "planeada" ||
      stateRaw === "em_curso" ||
      stateRaw === "concluida" ||
      stateRaw === "cancelada"
        ? stateRaw
        : undefined;
    const weight = Number(item.weight);
    const dels = Array.isArray(item.deliverables)
      ? item.deliverables
          .map((d, i) => normalizeDeliverable(d, i))
          .filter(Boolean)
          .slice(0, 12)
      : undefined;
    out.push(
      syncPhaseFields({
        id,
        title,
        due: ymd(item.due),
        done: Boolean(item.done),
        description: trim(item.description, MAX_TEXT) || undefined,
        startsAt: ymd(item.startsAt) || undefined,
        state,
        weight: Number.isFinite(weight) && weight >= 0 && weight <= 100 ? Math.round(weight) : undefined,
        milestone: Boolean(item.milestone),
        deliverables: dels?.length ? dels : undefined,
      }),
    );
    if (out.length >= MAX_PHASES) break;
  }
  return out;
}

function stringList(raw, max) {
  if (!Array.isArray(raw)) return undefined;
  const list = raw.map((x) => trim(x, MAX_SHORT)).filter(Boolean).slice(0, max);
  return list.length ? list : undefined;
}

function mapList(raw, map, max) {
  if (!Array.isArray(raw)) return undefined;
  const list = raw.map(map).filter(Boolean).slice(0, max);
  return list.length ? list : undefined;
}

export function normalizeProjectPlan(raw) {
  if (!raw || typeof raw !== "object") return {};
  const financeRaw = raw.finance;
  let finance;
  if (financeRaw && typeof financeRaw === "object") {
    const bi = Number(financeRaw.budgetInitial);
    const bc = Number(financeRaw.budgetCurrent);
    const commitments = mapList(
      financeRaw.commitments,
      (c, i) => {
        if (!c || typeof c !== "object") return null;
        const label = trim(c.label, MAX_SHORT);
        if (!label) return null;
        const amount = Number(c.amount);
        if (!Number.isFinite(amount)) return null;
        return {
          id: trim(c.id, 40) || `com-${i}`,
          label,
          amount: Math.round(amount),
          due: ymd(c.due) || undefined,
          status: c.status === "liquidado" ? "liquidado" : "aberto",
        };
      },
      MAX_LIST,
    );
    finance = {
      ...(Number.isFinite(bi) ? { budgetInitial: Math.round(bi) } : {}),
      ...(Number.isFinite(bc) ? { budgetCurrent: Math.round(bc) } : {}),
      ...(commitments ? { commitments } : {}),
    };
    if (!Object.keys(finance).length) finance = undefined;
  }

  const plan = {
    objective: trim(raw.objective, MAX_TEXT) || undefined,
    expectedOutcome: trim(raw.expectedOutcome, MAX_TEXT) || undefined,
    successCriteria: stringList(raw.successCriteria, 12),
    owner: trim(raw.owner, MAX_SHORT) || undefined,
    blocked: raw.blocked === true ? true : undefined,
    blockedReason: trim(raw.blockedReason, MAX_TEXT) || undefined,
    objectives: mapList(raw.objectives, (x, i) => {
      if (!x || typeof x !== "object") return null;
      const title = trim(x.title, MAX_SHORT);
      if (!title) return null;
      return { id: trim(x.id, 40) || `obj-${i}`, title, done: Boolean(x.done) };
    }, MAX_LIST),
    deliverables: mapList(raw.deliverables, normalizeDeliverable, MAX_LIST),
    kpis: mapList(raw.kpis, (x, i) => {
      if (!x || typeof x !== "object") return null;
      const label = trim(x.label, MAX_SHORT);
      if (!label) return null;
      return {
        id: trim(x.id, 40) || `kpi-${i}`,
        label,
        target: trim(x.target, 80) || undefined,
        current: trim(x.current, 80) || undefined,
        unit: trim(x.unit, 40) || undefined,
      };
    }, MAX_LIST),
    risks: mapList(raw.risks, (x, i) => {
      if (!x || typeof x !== "object") return null;
      const title = trim(x.title, MAX_SHORT);
      if (!title) return null;
      const sev = x.severity;
      return {
        id: trim(x.id, 40) || `risk-${i}`,
        title,
        severity: sev === "baixa" || sev === "media" || sev === "alta" ? sev : undefined,
        mitigation: trim(x.mitigation, MAX_TEXT) || undefined,
      };
    }, MAX_LIST),
    dependencies: mapList(raw.dependencies, (x, i) => {
      if (!x || typeof x !== "object") return null;
      const title = trim(x.title, MAX_SHORT);
      if (!title) return null;
      return { id: trim(x.id, 40) || `dep-${i}`, title, resolved: Boolean(x.resolved) };
    }, MAX_LIST),
    decisions: mapList(raw.decisions, (x, i) => {
      if (!x || typeof x !== "object") return null;
      const text = trim(x.text, MAX_TEXT);
      if (!text) return null;
      return { id: trim(x.id, 40) || `dec-${i}`, at: trim(x.at, 40) || new Date().toISOString(), text };
    }, MAX_LIST),
    finance,
    activityLog: mapList(raw.activityLog, (x, i) => {
      if (!x || typeof x !== "object") return null;
      const text = trim(x.text, MAX_TEXT);
      if (!text) return null;
      return {
        id: trim(x.id, 40) || `act-${i}`,
        at: trim(x.at, 40) || new Date().toISOString(),
        kind: trim(x.kind, 40) || "nota",
        text,
      };
    }, MAX_LOG),
  };

  return Object.fromEntries(Object.entries(plan).filter(([, v]) => v !== undefined));
}

/** Fase concluída (usado em testes de progresso no servidor, se necessário). */
export function phaseProgressPct(phases) {
  if (!phases?.length) return null;
  const done = phases.filter((p) => phaseIsDone(p)).length;
  return Math.round((100 * done) / phases.length);
}