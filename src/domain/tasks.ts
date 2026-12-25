import { activeCompanies } from "./companies";
import { entityMeta } from "./labels";
import { routineTaskSpent } from "./routineDayTasks";
import type { AppState, EntityId } from "./types";
import { COMPANIES } from "./types";
import { ENTITY } from "./labels";

/** Kanban do quadro + inbox GTD (fora do quadro até esclarecer) */
export type TaskStatus =
  | "inbox"
  | "para_fazer"
  | "planejar"
  | "executar"
  | "revisar"
  | "ajustar"
  | "feita";

/** Matriz de Eisenhower */
export type TaskQuadrant = "fazer" | "agendar" | "delegar" | "eliminar" | "";

/** Bloco do dia (time blocking leve) */
export type TaskDayBlock = "" | "manha" | "tarde" | "noite";

/** Área da rotina semanal — o que fazes em cada dia */
export type TaskArea =
  | ""
  | "academico"
  | "tecnologia"
  | "profissional"
  | "negocios"
  | "financas"
  | "ingles"
  | "ia"
  | "projeto"
  | "saude"
  | "espiritualidade"
  | "pessoal"
  | "revisao";

export type TaskSubtask = {
  id: string;
  title: string;
  done: boolean;
};

export type TaskRepeat = "" | "diaria" | "semanal" | "mensal";

export const TASK_REPEAT_LABEL: Record<Exclude<TaskRepeat, "">, string> = {
  diaria: "Todos os dias",
  semanal: "Todas as semanas",
  mensal: "Todos os meses",
};

export type Task = {
  id: string;
  entityId: EntityId;
  title: string;
  note: string;
  status: TaskStatus;
  quadrant: TaskQuadrant;
  /** Prioridade do dia (máx. 1) */
  focusToday: boolean;
  at: string;
  due: string;
  /** Duração máxima em minutos (timeboxing). 0 = sem limite. */
  timeboxMin: number;
  /** Reserva no dia: manhã / tarde / noite */
  dayBlock: TaskDayBlock;
  /** Origem: id da rotina semanal (vazio se ad-hoc) */
  routineId: string;
  /** Conjunto / projecto (ex. js-outubro-2026). Vazio = solta. */
  bundle: string;
  /** Área: tecnologia / negócios / finanças / projeto / revisão */
  area: TaskArea;
  /** Id em Projectos. Vazio = sem projecto. */
  projectId: string;
  /** Fase do projecto (`phases[].id`). Vazio = sem fase. */
  phaseId: string;
  /** Id em Experiência (skill). Vazio = sem ligação. */
  skillId: string;
  /** Checklist 1 nível */
  subtasks: TaskSubtask[];
  /** Ao concluir, nasce a seguinte. Vazio = não se repete. */
  repeat: TaskRepeat;
  /** ISO — merge local↔remoto */
  updatedAt: string;
};

/** Eventos do calendário — não entram na lista de tarefas. */
export const EVENT_BUNDLE = "eventos";

export function isEventTask(task: { bundle?: string }): boolean {
  return task.bundle === EVENT_BUNDLE;
}

/** Hora e local ficam no início da nota, para não exigir colunas novas. */
export function parseEventNote(note: string): { time: string; place: string; note: string } {
  let time = "";
  let place = "";
  const rest: string[] = [];
  for (const line of note.split("\n")) {
    const hour = line.match(/^@hora\s+(\d{2}:\d{2})\s*$/);
    const local = line.match(/^@local\s+(.*)$/);
    if (hour) time = hour[1];
    else if (local) place = local[1].trim();
    else rest.push(line);
  }
  return { time, place, note: rest.join("\n").trim() };
}

export function composeEventNote(time: string, place: string, note: string): string {
  const head: string[] = [];
  if (/^\d{2}:\d{2}$/.test(time)) head.push(`@hora ${time}`);
  if (place.trim()) head.push(`@local ${place.trim()}`);
  const body = note.trim();
  if (body) head.push(body);
  return head.join("\n");
}

/** Rótulos dos conjuntos conhecidos. */
export const TASK_BUNDLE_LABEL: Record<string, string> = {
  "js-outubro-2026": "JS · Outubro 2026",
  "js-novembro-2026": "JS · Novembro 2026",
  [EVENT_BUNDLE]: "Eventos",
};

export function bundleLabel(bundle: string): string {
  if (!bundle) return "";
  return TASK_BUNDLE_LABEL[bundle] ?? bundle;
}

export const TASK_AREA_LABEL: Record<Exclude<TaskArea, "">, string> = {
  academico: "Académico",
  tecnologia: "Tecnologia",
  profissional: "Profissional",
  negocios: "Negócios",
  financas: "Finanças",
  ingles: "Inglês",
  ia: "Inteligência Artificial",
  projeto: "Projeto",
  saude: "Saúde",
  espiritualidade: "Espiritualidade",
  pessoal: "Pessoal",
  revisao: "Revisão",
};

export const TASK_AREAS: Exclude<TaskArea, "">[] = [
  "academico",
  "tecnologia",
  "profissional",
  "negocios",
  "financas",
  "ingles",
  "ia",
  "projeto",
  "saude",
  "espiritualidade",
  "pessoal",
  "revisao",
];

export function areaLabel(area: TaskArea): string {
  if (!area) return "";
  return TASK_AREA_LABEL[area] ?? area;
}

export function normalizeArea(raw: unknown): TaskArea {
  if (typeof raw !== "string") return "";
  if ((TASK_AREAS as string[]).includes(raw)) return raw as Exclude<TaskArea, "">;
  return "";
}

/**
 * Quatro eixos (0=seg … 6=dom). Uma prioridade «Hoje» por dia.
 * 15 h/semana de aprendizagem: TCC 5 + inglês 4 + finanças 3 + IA 3 (+ ISPTEC à quarta).
 */
export const WEEKDAY_AREA_FOCUS: Record<
  0 | 1 | 2 | 3 | 4 | 5 | 6,
  { areas: Exclude<TaskArea, "">[]; hours: string; label: string; primary: Exclude<TaskArea, ""> }
> = {
  0: {
    areas: ["academico", "profissional", "negocios", "financas", "espiritualidade"],
    hours: "5h30",
    label: "TCC + finanças",
    primary: "academico",
  },
  1: {
    areas: ["ingles", "profissional", "ia", "saude", "espiritualidade"],
    hours: "5h30",
    label: "Inglês + IA",
    primary: "ingles",
  },
  2: {
    areas: ["academico", "profissional", "pessoal"],
    hours: "8h",
    label: "ISPTEC + descanso",
    primary: "academico",
  },
  3: {
    areas: ["ingles", "profissional", "ia", "saude", "espiritualidade"],
    hours: "5h30",
    label: "Inglês + IA",
    primary: "ingles",
  },
  4: {
    areas: ["academico", "profissional", "financas", "ia", "negocios"],
    hours: "5h30",
    label: "TCC + finanças + IA",
    primary: "academico",
  },
  5: {
    areas: ["academico", "financas", "negocios", "espiritualidade"],
    hours: "2h",
    label: "TCC + negócios",
    primary: "academico",
  },
  6: {
    areas: ["ingles", "revisao", "espiritualidade", "pessoal", "saude"],
    hours: "1h",
    label: "Inglês + revisão",
    primary: "revisao",
  },
};

export const TASKS_STORAGE_KEY = "ph-tarefas-v2";
const LEGACY_KEY = "ph-tarefas-v1";

export const STATUS_LABEL: Record<TaskStatus, string> = {
  inbox: "Caixa de entrada",
  para_fazer: "Para fazer",
  planejar: "Planejar",
  executar: "Executar",
  revisar: "Revisar",
  ajustar: "Ajustar",
  feita: "Feito",
};

/** Colunas do quadro Kanban (inbox fica só na Revisão / captura). */
export const KANBAN_COLUMNS: Exclude<TaskStatus, "inbox">[] = [
  "para_fazer",
  "planejar",
  "executar",
  "revisar",
  "ajustar",
  "feita",
];

export const NEXT_STATUS: Partial<Record<TaskStatus, TaskStatus>> = {
  inbox: "para_fazer",
  para_fazer: "planejar",
  planejar: "executar",
  executar: "revisar",
  revisar: "ajustar",
  ajustar: "feita",
};

export const QUADRANT_LABEL: Record<Exclude<TaskQuadrant, "">, string> = {
  fazer: "Fazer agora",
  agendar: "Agendar",
  delegar: "Delegar",
  eliminar: "Eliminar",
};

export const DAY_BLOCK_LABEL: Record<Exclude<TaskDayBlock, "">, string> = {
  manha: "Manhã",
  tarde: "Tarde",
  noite: "Noite",
};

export const TIMEBOX_PRESETS = [0, 2, 15, 25, 45, 60, 90] as const;

function normalizeDayBlock(raw: unknown): TaskDayBlock {
  if (raw === "manha" || raw === "tarde" || raw === "noite") return raw;
  return "";
}

function normalizeTimebox(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(480, Math.round(n));
}

export const TASK_NAV: { entityId: EntityId; to: string; label: string }[] = [
  { entityId: "pessoal", to: "/tarefas", label: "Minhas" },
  ...COMPANIES.map((id) => ({
    entityId: id,
    to: `/tarefas/${ENTITY[id].path.replace(/^\//, "")}`,
    label: ENTITY[id].short,
  })),
];

type CompanyState = Pick<AppState, "companies" | "hiddenCompanyIds">;

function companyUrlSegment(path: string, id: string): string {
  if (path.startsWith("/e/")) return id;
  return path.replace(/^\//, "") || id;
}

/** Nav de âmbitos com empresas activas e visíveis. */
export function taskNavFor(state: CompanyState) {
  const hidden = new Set(state.hiddenCompanyIds ?? []);
  return [
    { entityId: "pessoal" as EntityId, to: "/tarefas", label: "Minhas" },
    ...activeCompanies(state)
      .filter((c) => !hidden.has(c.id))
      .map((c) => ({
        entityId: c.id as EntityId,
        to: `/tarefas/${companyUrlSegment(c.path, c.id)}`,
        label: c.short,
      })),
  ];
}

export const TASK_SYSTEM_NAV = { to: "/tarefas/sistema", label: "Sistema" } as const;
export const TASK_CALENDAR_NAV = { to: "/tarefas/calendario", label: "Calendário" } as const;
export const TASK_ALERTS_NAV = { to: "/tarefas/alertas", label: "Alertas" } as const;
export const TASK_ROUTINE_NAV = { to: "/tarefas/rotina", label: "Rotina" } as const;

/** path segment → entityId (minhas = pessoal) */
export function entityFromTasksPath(
  segment: string | undefined,
  state?: Pick<AppState, "companies">,
): EntityId {
  if (!segment || segment === "minhas") return "pessoal";
  if (state) {
    const hit = activeCompanies(state).find(
      (c) => c.id === segment || c.path === `/${segment}` || c.path === `/e/${segment}`,
    );
    if (hit) return hit.id;
  }
  const hit = COMPANIES.find((id) => ENTITY[id]?.path === `/${segment}`);
  return hit ?? "pessoal";
}

export function tasksPathFor(entityId: EntityId, state?: Pick<AppState, "companies">): string {
  if (entityId === "pessoal") return "/tarefas";
  const meta = entityMeta(state, entityId);
  return `/tarefas/${companyUrlSegment(meta.path, entityId)}`;
}

function uid() {
  return `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function subUid() {
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createSubtask(title: string, done = false): TaskSubtask {
  return { id: subUid(), title: title.trim(), done };
}

export function normalizeSubtasks(raw: unknown): TaskSubtask[] {
  if (!Array.isArray(raw)) return [];
  const out: TaskSubtask[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const title = typeof s.title === "string" ? s.title.trim() : "";
    if (!title) continue;
    const id =
      typeof s.id === "string" && s.id.trim()
        ? s.id.trim()
        : `s-${out.length}-${Math.random().toString(36).slice(2, 7)}`;
    out.push({ id, title, done: Boolean(s.done) });
    if (out.length >= 40) break;
  }
  return out;
}

export function subtasksProgress(subtasks: TaskSubtask[]): { done: number; total: number } {
  const total = subtasks.length;
  const done = subtasks.filter((s) => s.done).length;
  return { done, total };
}

function normalizeStatus(raw: unknown): TaskStatus {
  if (raw === "aberta" || raw === "a_fazer") return "para_fazer";
  if (raw === "em_curso") return "executar";
  if (
    raw === "inbox" ||
    raw === "para_fazer" ||
    raw === "planejar" ||
    raw === "executar" ||
    raw === "revisar" ||
    raw === "ajustar" ||
    raw === "feita"
  ) {
    return raw;
  }
  return "para_fazer";
}

function normalizeQuadrant(raw: unknown): TaskQuadrant {
  if (raw === "fazer" || raw === "agendar" || raw === "delegar" || raw === "eliminar") return raw;
  return "";
}

export function nowIso() {
  return new Date().toISOString();
}

export function touchTask(task: Task): Task {
  return { ...task, updatedAt: nowIso() };
}

export function createTask(
  draft: {
    entityId: EntityId;
    title: string;
    note?: string;
    due?: string;
    status?: TaskStatus;
    quadrant?: TaskQuadrant;
    focusToday?: boolean;
    timeboxMin?: number;
    dayBlock?: TaskDayBlock;
    routineId?: string;
    bundle?: string;
    area?: TaskArea;
    projectId?: string;
    phaseId?: string;
    skillId?: string;
    subtasks?: TaskSubtask[];
    repeat?: TaskRepeat;
  },
  at = new Date().toISOString().slice(0, 10),
): Task {
  return {
    id: uid(),
    entityId: draft.entityId,
    title: draft.title.trim(),
    note: (draft.note ?? "").trim(),
    status: draft.status ?? "inbox",
    quadrant: draft.quadrant ?? "",
    focusToday: Boolean(draft.focusToday),
    at,
    due: (draft.due ?? "").trim(),
    timeboxMin: normalizeTimebox(draft.timeboxMin ?? 0),
    dayBlock: draft.dayBlock ?? "",
    routineId: (draft.routineId ?? "").trim(),
    bundle: (draft.bundle ?? "").trim(),
    area: normalizeArea(draft.area),
    projectId: (draft.projectId ?? "").trim(),
    phaseId: (draft.phaseId ?? "").trim(),
    skillId: (draft.skillId ?? "").trim(),
    subtasks: normalizeSubtasks(draft.subtasks ?? []),
    repeat: normalizeRepeat(draft.repeat),
    updatedAt: nowIso(),
  };
}

function normalizeRepeat(raw: unknown): TaskRepeat {
  return raw === "diaria" || raw === "semanal" || raw === "mensal" ? raw : "";
}

function ymdPlus(ymd: string, repeat: Exclude<TaskRepeat, "">, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  let next: Date;
  if (repeat === "mensal") {
    // Dia 31 num mês curto fica no último dia desse mês.
    const last = new Date(Date.UTC(y!, m! - 1 + n + 1, 0)).getUTCDate();
    next = new Date(Date.UTC(y!, m! - 1 + n, Math.min(d!, last)));
  } else {
    next = new Date(Date.UTC(y!, m! - 1, d! + n * (repeat === "semanal" ? 7 : 1)));
  }
  return next.toISOString().slice(0, 10);
}

/**
 * A tarefa seguinte de uma que se repete: primeiro prazo depois de hoje, sem acumular as que
 * ficaram para trás. O id vem da data, por isso concluir duas vezes não a duplica.
 */
export function nextOccurrence(task: Task, today: string): Task | null {
  if (!task.repeat) return null;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(task.due) ? task.due : today;
  let n = 1;
  let due = ymdPlus(from, task.repeat, n);
  while (due <= today) due = ymdPlus(from, task.repeat, ++n);
  return {
    ...task,
    id: `${task.id.split("~")[0]}~${due}`,
    status: "para_fazer",
    focusToday: false,
    at: today,
    due,
    subtasks: task.subtasks.map((s) => ({ ...s, done: false })),
    updatedAt: nowIso(),
  };
}

export function coerceTask(x: unknown): Task | null {
  if (!x || typeof x !== "object") return null;
  const t = x as Record<string, unknown>;
  if (typeof t.id !== "string" || typeof t.entityId !== "string" || typeof t.title !== "string") {
    return null;
  }
  const at = typeof t.at === "string" ? t.at : new Date().toISOString().slice(0, 10);
  const updatedAt =
    typeof t.updatedAt === "string" && t.updatedAt
      ? t.updatedAt
      : `${at}T00:00:00.000Z`;
  return {
    id: t.id,
    entityId: t.entityId as EntityId,
    title: t.title,
    note: typeof t.note === "string" ? t.note : "",
    status: normalizeStatus(t.status),
    quadrant: normalizeQuadrant(t.quadrant),
    focusToday: Boolean(t.focusToday),
    at,
    due: typeof t.due === "string" ? t.due : "",
    timeboxMin: normalizeTimebox(t.timeboxMin ?? t.timebox_min),
    dayBlock: normalizeDayBlock(t.dayBlock ?? t.day_block),
    routineId: typeof t.routineId === "string" ? t.routineId : typeof t.routine_id === "string" ? t.routine_id : "",
    bundle: typeof t.bundle === "string" ? t.bundle.trim() : "",
    area: normalizeArea(t.area),
    projectId:
      typeof t.projectId === "string"
        ? t.projectId.trim()
        : typeof t.project_id === "string"
          ? t.project_id.trim()
          : "",
    phaseId:
      typeof t.phaseId === "string"
        ? t.phaseId.trim()
        : typeof t.phase_id === "string"
          ? t.phase_id.trim()
          : "",
    skillId:
      typeof t.skillId === "string"
        ? t.skillId.trim()
        : typeof t.skill_id === "string"
          ? t.skill_id.trim()
          : "",
    subtasks: normalizeSubtasks(t.subtasks),
    repeat: normalizeRepeat(t.repeat),
    updatedAt,
  };
}

/** Merge por id: local ganha se updatedAt for mais recente; respeita deletes pendentes. */
export function mergeTasks(
  local: Task[],
  remote: Task[],
  pendingDeleteIds: ReadonlySet<string> = new Set(),
): Task[] {
  const map = new Map<string, Task>();
  for (const t of remote) {
    if (pendingDeleteIds.has(t.id)) continue;
    map.set(t.id, t);
  }
  for (const t of local) {
    if (pendingDeleteIds.has(t.id)) continue;
    const existing = map.get(t.id);
    if (!existing) {
      map.set(t.id, t);
      continue;
    }
    const lu = t.updatedAt || "";
    const ru = existing.updatedAt || "";
    if (lu > ru) map.set(t.id, t);
  }
  return Array.from(map.values());
}

export function loadTasks(): Task[] {
  try {
    const raw = localStorage.getItem(TASKS_STORAGE_KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(coerceTask).filter((t): t is Task => t !== null);
  } catch {
    return [];
  }
}

export function saveTasks(tasks: Task[]) {
  localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
}

export function tasksOf(tasks: Task[], entityId: EntityId, today = new Date().toISOString().slice(0, 10)) {
  return tasks.filter((t) => t.entityId === entityId && !isEventTask(t) && !routineTaskSpent(t, today));
}

/** Conjuntos presentes nesta entidade (com contagem de abertas). */
export function bundlesOf(tasks: Task[], entityId: EntityId): { id: string; label: string; open: number }[] {
  const map = new Map<string, number>();
  for (const t of tasksOf(tasks, entityId)) {
    if (!t.bundle || t.status === "feita") continue;
    map.set(t.bundle, (map.get(t.bundle) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([id, open]) => ({ id, label: bundleLabel(id), open }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt"));
}

/** Contagem de abertas por área. */
export function areasOpenCount(
  tasks: Task[],
  entityId: EntityId,
): Record<Exclude<TaskArea, "">, number> {
  const out = Object.fromEntries(TASK_AREAS.map((a) => [a, 0])) as Record<
    Exclude<TaskArea, "">,
    number
  >;
  for (const t of tasksOf(tasks, entityId)) {
    if (t.status === "feita" || !t.area) continue;
    out[t.area] += 1;
  }
  return out;
}

/** Agenda do dia: atrasadas + due hoje + marcadas «Hoje». */
export function tasksForDay(tasks: Task[], entityId: EntityId, today = new Date().toISOString().slice(0, 10)) {
  return tasksOf(tasks, entityId)
    .filter((t) => {
      if (t.status === "feita") return false;
      if (t.focusToday) return true;
      if (t.due && (t.due === today || t.due < today)) return true;
      return false;
    })
    .sort((a, b) => {
      const ua = a.due && a.due < today ? 0 : a.due === today ? 1 : 2;
      const ub = b.due && b.due < today ? 0 : b.due === today ? 1 : 2;
      if (ua !== ub) return ua - ub;
      if (a.focusToday !== b.focusToday) return a.focusToday ? -1 : 1;
      return (a.due || "").localeCompare(b.due || "") || a.title.localeCompare(b.title, "pt");
    });
}

/** Contagem «ainda aberta» (inbox + a fazer + em curso). */
export function openCount(tasks: Task[], entityId: EntityId) {
  return tasksOf(tasks, entityId).filter((t) => t.status !== "feita").length;
}

export function focusTodayCount(tasks: Task[], entityId: EntityId) {
  return tasksOf(tasks, entityId).filter((t) => t.focusToday && t.status !== "feita").length;
}

/** 90 dias TCC: uma prioridade principal por dia. */
export const MAX_FOCUS_TODAY = 1;

/** Limite WIP na coluna Executar (Kanban). */
export const WIP_EXECUTAR_LIMIT = 3;

export function executarWipCount(tasks: Task[], entityId: EntityId) {
  return tasksOf(tasks, entityId).filter((t) => t.status === "executar").length;
}

/**
 * Score 80/20: Eisenhower + prazo. Maior = mais impacto no dia.
 * Sem campo extra na BD — ranking derivado.
 */
export function impactScore(t: Task, today = new Date().toISOString().slice(0, 10)): number {
  let score = 0;
  if (t.quadrant === "fazer") score += 40;
  else if (t.quadrant === "agendar") score += 25;
  else if (t.quadrant === "delegar") score += 12;
  else if (t.quadrant === "eliminar") score += 0;
  else score += 8;
  if (t.due) {
    if (t.due < today) score += 20;
    else if (t.due === today) score += 14;
    else {
      const diff = Math.round(
        (new Date(`${t.due}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) /
          86400000,
      );
      if (diff <= 3) score += 8;
    }
  }
  if (t.focusToday) score += 5;
  return score;
}

export function rankByImpact(tasks: Task[], today?: string): Task[] {
  const day = today ?? new Date().toISOString().slice(0, 10);
  return [...tasks].sort((a, b) => {
    const d = impactScore(b, day) - impactScore(a, day);
    if (d !== 0) return d;
    return a.title.localeCompare(b.title, "pt");
  });
}

export function impactTier(score: number): "alto" | "medio" | "baixo" {
  if (score >= 45) return "alto";
  if (score >= 28) return "medio";
  return "baixo";
}

export const IMPACT_TIER_LABEL = {
  alto: "Impacto alto",
  medio: "Impacto médio",
  baixo: "Impacto baixo",
} as const;

/** Candidato óbvio à regra dos 2 min (inbox). */
export function isTwoMinCandidate(t: Task): boolean {
  if (t.status !== "inbox") return false;
  if (t.timeboxMin === 2) return true;
  return !t.quadrant && t.timeboxMin <= 2;
}

export function isMockTaskId(id: string) {
  return id.startsWith("mock-");
}

/** Quando pediste a limpeza. O que mudou depois disso nunca é apagado, em nenhum aparelho. */
const PESSOAL_PURGE_BEFORE = "2026-12-22T22:00:00.000Z";

export function isPessoalWorkTask(task: Pick<Task, "entityId" | "bundle" | "updatedAt">) {
  return (
    task.entityId === "pessoal" && !isEventTask(task) && task.updatedAt < PESSOAL_PURGE_BEFORE
  );
}

const MOCK_VER_KEY = "ph-tarefas-mock-ver";
export const PESSOAL_PURGE_KEY = "ph-tarefas-purge-pessoal-v1";

export function isPessoalPurgePending(): boolean {
  try {
    return localStorage.getItem(PESSOAL_PURGE_KEY) !== "1";
  } catch {
    return true;
  }
}

export function markPessoalPurged() {
  try {
    localStorage.setItem(PESSOAL_PURGE_KEY, "1");
  } catch {
    /* ignore */
  }
}

/** Tira tarefas de «Minhas» (não eventos). Usar só enquanto a limpeza única não correu. */
export function stripPessoalWorkTasks(tasks: Task[]): { tasks: Task[]; removedIds: string[] } {
  const removedIds: string[] = [];
  const next: Task[] = [];
  for (const t of tasks) {
    if (isPessoalWorkTask(t)) removedIds.push(t.id);
    else next.push(t);
  }
  return { tasks: next, removedIds };
}

/** Remove tarefas demo (ids mock-*) e limpa a flag de seed no browser. */
export function stripMockTasks(tasks: Task[]): { tasks: Task[]; removedIds: string[] } {
  try {
    localStorage.removeItem(MOCK_VER_KEY);
  } catch {
    /* ignore */
  }
  const removedIds: string[] = [];
  const next: Task[] = [];
  for (const t of tasks) {
    if (isMockTaskId(t.id)) removedIds.push(t.id);
    else next.push(t);
  }
  return { tasks: next, removedIds };
}
