import { activeCompanies } from "./companies";
import { ENTITY, entityMeta } from "./labels";
import {
  migrateProjectRecord,
  normalizePhasesV2,
  normalizePriority,
  normalizeProjectPlan,
  phaseIsDone,
  syncPhaseFields,
  type ProjectPhaseV2,
  type ProjectPlan,
  type ProjectPriority,
} from "./projectPlan";
import type { AppState, EntityId } from "./types";
import { COMPANIES } from "./types";

export type ProjectStatus = "activo" | "parado" | "fechado";

/** Fase / marco do projecto (schema v2; `done` mantém a UI actual). */
export type ProjectPhase = ProjectPhaseV2;

export type { ProjectPlan, ProjectPriority };

export type Project = {
  id: string;
  name: string;
  note: string;
  status: ProjectStatus;
  /** YYYY-MM-DD. Vazio = sem prazo. */
  due: string;
  entityId: EntityId;
  /** Id em Experiência (skill). Vazio = sem ligação. */
  skillId: string;
  /** Fases / marcos internos do projecto. */
  phases: ProjectPhase[];
  /** Slug da Biblioteca PH, se criado a partir do catálogo. */
  catalogSlug: string;
  updatedAt: string;
  /** 2 = planeamento estruturado (`plan`, prioridade, etc.). */
  version: 2;
  category: string;
  priority: ProjectPriority | null;
  /** YYYY-MM-DD */
  startsAt: string;
  plan: ProjectPlan;
};

export const PROJECTS_STORAGE_KEY = "ph-projectos-v1";
export const PROJECT_SCHEMA_VERSION = 2 as const;

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  activo: "Activo",
  parado: "Parado",
  fechado: "Fechado",
};

export const PROJECT_STATUSES: ProjectStatus[] = ["activo", "parado", "fechado"];

function uid() {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function phaseUid() {
  return `ph-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function nowIso() {
  return new Date().toISOString();
}

function normalizeStatus(raw: unknown): ProjectStatus {
  if (raw === "activo" || raw === "parado" || raw === "fechado") return raw;
  return "activo";
}

function normalizeDue(raw: unknown): string {
  const s = String(raw ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

function normalizeEntity(raw: unknown): EntityId {
  if (raw === "pessoal" || raw === "cw" || raw === "rove" || raw === "picasso" || raw === "ph") {
    return raw;
  }
  return "pessoal";
}

export function createPhase(title: string, due = "", done = false): ProjectPhase {
  return syncPhaseFields({
    id: phaseUid(),
    title: title.trim(),
    due: normalizeDue(due),
    done,
  });
}

/** @deprecated preferir normalizePhasesV2 */
export function normalizePhases(raw: unknown): ProjectPhase[] {
  return normalizePhasesV2(raw);
}

export function phasesProgress(phases: ProjectPhase[]): { done: number; total: number; pct: number } {
  const total = phases.length;
  const done = phases.filter((p) => phaseIsDone(p)).length;
  const pct = total <= 0 ? 0 : Math.round((100 * done) / total);
  return { done, total, pct };
}

export function touchProject(p: Project): Project {
  return { ...p, updatedAt: nowIso() };
}

export function createProject(draft: {
  name: string;
  note?: string;
  status?: ProjectStatus;
  due?: string;
  startsAt?: string;
  entityId?: EntityId;
  skillId?: string;
  category?: string;
  priority?: ProjectPriority | null;
  phases?: ProjectPhase[];
  catalogSlug?: string;
  plan?: ProjectPlan;
}): Project {
  const note = (draft.note ?? "").trim();
  const plan = normalizeProjectPlan(draft.plan ?? {});
  if (!plan.objective && note) plan.objective = note.slice(0, 2000);
  return {
    id: uid(),
    name: draft.name.trim(),
    note,
    status: draft.status ?? "activo",
    due: normalizeDue(draft.due),
    startsAt: normalizeDue(draft.startsAt),
    entityId: draft.entityId ?? "pessoal",
    skillId: (draft.skillId ?? "").trim(),
    category: String(draft.category ?? "").trim().slice(0, 60),
    priority: draft.priority === undefined ? null : normalizePriority(draft.priority),
    phases: normalizePhasesV2(draft.phases),
    catalogSlug: (draft.catalogSlug ?? "").trim(),
    plan,
    version: PROJECT_SCHEMA_VERSION,
    updatedAt: nowIso(),
  };
}

/** Rascunho de projecto a partir de um item da Biblioteca PH. */
export function draftProjectFromCatalogItem(item: {
  id: string;
  title: string;
  url?: string;
  description?: string;
  kind?: string;
}): {
  name: string;
  note: string;
  entityId: EntityId;
  catalogSlug: string;
  phases: ProjectPhase[];
  plan: ProjectPlan;
} {
  const title = item.title.trim() || item.id;
  const noteParts = [
    (item.description ?? "").trim(),
    item.url ? `Origem: ${item.url}` : "",
  ].filter(Boolean);
  const note = noteParts.join("\n\n");
  return {
    name: title,
    note,
    entityId: "pessoal",
    catalogSlug: item.id.trim(),
    phases: [
      createPhase("Arranque / definição"),
      createPhase("Execução"),
      createPhase("Revisão / fecho"),
    ],
    plan: { objective: note.slice(0, 2000) || title },
  };
}

export function findProjectByCatalogSlug(
  projects: Project[],
  slug: string,
): Project | undefined {
  const id = slug.trim();
  if (!id) return undefined;
  return projects.find((p) => p.catalogSlug === id && p.status !== "fechado");
}

export { normalizeProjectPlan } from "./projectPlan";

export function coerceProject(x: unknown): Project | null {
  if (!x || typeof x !== "object") return null;
  const p = x as Record<string, unknown>;
  if (typeof p.id !== "string" || typeof p.name !== "string") return null;
  const name = p.name.trim();
  if (!name) return null;
  const updatedAt =
    typeof p.updatedAt === "string" && p.updatedAt
      ? p.updatedAt
      : typeof p.updated_at === "string" && p.updated_at
        ? p.updated_at
        : nowIso();
  const base = {
    id: p.id,
    name,
    note: typeof p.note === "string" ? p.note : "",
    status: normalizeStatus(p.status),
    due: normalizeDue(p.due),
    entityId: normalizeEntity(p.entityId ?? p.entity_id),
    skillId:
      typeof p.skillId === "string"
        ? p.skillId.trim()
        : typeof p.skill_id === "string"
          ? p.skill_id.trim()
          : "",
    phases: normalizePhasesV2(p.phases),
    catalogSlug:
      typeof p.catalogSlug === "string"
        ? p.catalogSlug.trim()
        : typeof p.catalog_slug === "string"
          ? p.catalog_slug.trim()
          : "",
    updatedAt,
    version: p.version === 2 ? 2 : 2,
    category: typeof p.category === "string" ? p.category.trim().slice(0, 60) : "",
    priority: normalizePriority(p.priority),
    startsAt: normalizeDue(p.startsAt ?? p.starts_at),
    plan: normalizeProjectPlan(p.plan),
  };
  return migrateProjectRecord(base);
}

export function loadProjects(): Project[] {
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(coerceProject).filter((p): p is Project => p !== null);
  } catch {
    return [];
  }
}

export function saveProjects(projects: Project[]) {
  localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(projects));
}

export function mergeProjects(local: Project[], remote: Project[]): Project[] {
  const map = new Map<string, Project>();
  for (const p of remote) map.set(p.id, p);
  for (const p of local) {
    const cur = map.get(p.id);
    if (!cur || p.updatedAt >= cur.updatedAt) map.set(p.id, p);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "pt"));
}

export function projectsByStatus(projects: Project[], status: ProjectStatus): Project[] {
  return projects.filter((p) => p.status === status).sort((a, b) => a.name.localeCompare(b.name, "pt"));
}

/** Nav do shell Projectos — Todos + âmbitos (participação por entidade). */
export const PROJECT_NAV: {
  to: string;
  label: string;
  entityId: EntityId | "all";
  end: boolean;
}[] = [
  { to: "/projectos", label: "Todos", entityId: "all", end: true },
  { to: "/projectos/minhas", label: "Minhas", entityId: "pessoal", end: true },
  ...COMPANIES.map((id) => ({
    to: `/projectos${ENTITY[id].path}`,
    label: ENTITY[id].short,
    entityId: id as EntityId,
    end: true,
  })),
];

type CompanyState = Pick<AppState, "companies" | "hiddenCompanyIds">;

/** PROJECT_NAV sem empresas ocultas/arquivadas (Finanças → Gerir). */
export function projectNavFor(state: CompanyState) {
  const hidden = new Set(state.hiddenCompanyIds ?? []);
  return [
    { to: "/projectos", label: "Todos", entityId: "all" as const, end: true },
    { to: "/projectos/minhas", label: "Minhas", entityId: "pessoal" as EntityId, end: true },
    ...activeCompanies(state)
      .filter((c) => !hidden.has(c.id))
      .map((c) => {
        const seg = c.path.startsWith("/e/") ? c.id : c.path.replace(/^\//, "");
        return {
          to: `/projectos/${seg}`,
          label: c.short,
          entityId: c.id as EntityId,
          end: true,
        };
      }),
  ];
}

/** Segmento de URL → filtro de entidade. `undefined` / desconhecido = detalhe. */
export function entityFromProjectsPath(
  segment: string | undefined,
  state?: Pick<AppState, "companies">,
): EntityId | "all" | null {
  if (!segment) return "all";
  if (segment === "minhas") return "pessoal";
  if (state) {
    const hit = activeCompanies(state).find(
      (c) => c.id === segment || c.path === `/${segment}` || c.path === `/e/${segment}`,
    );
    if (hit) return hit.id;
  }
  const hit = COMPANIES.find((id) => ENTITY[id]?.path === `/${segment}`);
  return hit ?? null;
}

export function isProjectsNavSegment(
  segment: string | undefined,
  state?: Pick<AppState, "companies">,
): boolean {
  if (!segment) return true;
  if (segment === "minhas") return true;
  if (state) {
    return activeCompanies(state).some(
      (c) => c.id === segment || c.path === `/${segment}` || c.path === `/e/${segment}`,
    );
  }
  return COMPANIES.some((id) => ENTITY[id]?.path === `/${segment}`);
}

export function projectsPathFor(
  entityId: EntityId | "all",
  state?: Pick<AppState, "companies">,
): string {
  if (entityId === "all") return "/projectos";
  if (entityId === "pessoal") return "/projectos/minhas";
  const meta = entityMeta(state, entityId);
  const seg = meta.path.startsWith("/e/") ? entityId : meta.path.replace(/^\//, "");
  return `/projectos/${seg}`;
}

/** Contagem de projectos activos por âmbito (para badges do menu). */
export function activeProjectCount(
  projects: Project[],
  entityId: EntityId | "all",
): number {
  return projects.filter(
    (p) =>
      p.status === "activo" && (entityId === "all" || p.entityId === entityId),
  ).length;
}