import {
  activeCompanies,
  allCompanies,
  companyByPath,
  findCompany,
  toneRail,
} from "./companies";
import type { AppState, CompanyId, EntityId, EntityTone } from "./types";

export type { EntityTone };

export type EntityMeta = {
  id: EntityId;
  short: string;
  full: string;
  path: string;
  tone: EntityTone;
  rail: string;
  /** Lede curto nas páginas de entidade (empresas). */
  lede?: string;
};

const PESSOAL_META: EntityMeta = {
  id: "pessoal",
  short: "Pessoal",
  full: "Pessoal",
  path: "/contas",
  tone: "pine",
  rail: toneRail("pine"),
};

/**
 * Metadados estáticos dos builtins (seed / páginas especiais).
 * Preferir `entityMeta(state, id)` em runtime.
 */
export const ENTITY: Record<string, EntityMeta> = {
  pessoal: PESSOAL_META,
  cw: {
    id: "cw",
    short: "PDS",
    full: "PADStation",
    path: "/pds",
    tone: "copper",
    rail: toneRail("copper"),
    lede: "PADStation — empresa independente. A caixa dela não é tua. Se tirares dinheiro, o sistema pergunta o tipo.",
  },
  rove: {
    id: "rove",
    short: "Plural",
    full: "Plural",
    path: "/plural",
    tone: "moss",
    rail: toneRail("moss"),
    lede: "Operação no Plural · dinheiro aqui. Cliente activo ≠ pagamento na caixa até registares.",
  },
  picasso: {
    id: "picasso",
    short: "Picasso's",
    full: "Picasso's",
    path: "/picasso",
    tone: "ink",
    rail: toneRail("ink"),
    lede: "Picasso's — empresa independente. A caixa dela não é tua. Se tirares dinheiro, o sistema pergunta o tipo.",
  },
  ph: {
    id: "ph",
    short: "PH",
    full: "PH",
    path: "/ph",
    tone: "clay",
    rail: toneRail("clay"),
    lede: "PH — empresa independente. A caixa dela não é tua. Se tirares dinheiro, o sistema pergunta o tipo.",
  },
};

function metaFromCompany(c: {
  id: string;
  short: string;
  full: string;
  path: string;
  tone: EntityTone;
  lede?: string;
}): EntityMeta {
  return {
    id: c.id,
    short: c.short,
    full: c.full,
    path: c.path,
    tone: c.tone,
    rail: toneRail(c.tone),
    lede: c.lede,
  };
}

/** Meta de entidade a partir do estado (registo dinâmico). */
export function entityMeta(
  state: Pick<AppState, "companies"> | undefined,
  id: EntityId,
): EntityMeta {
  if (id === "pessoal") return PESSOAL_META;
  if (state) {
    const c = findCompany(state, id);
    if (c) return metaFromCompany(c);
  }
  return (
    ENTITY[id] ?? {
      id,
      short: id,
      full: id,
      path: `/e/${id}`,
      tone: "ink" as EntityTone,
      rail: toneRail("ink"),
    }
  );
}

export function companyMeta(
  state: Pick<AppState, "companies">,
  id: CompanyId,
): EntityMeta | null {
  const c = findCompany(state, id);
  return c ? metaFromCompany(c) : null;
}

export function entityShort(id: EntityId, state?: Pick<AppState, "companies">) {
  return entityMeta(state, id).short;
}

export function entityFull(id: EntityId, state?: Pick<AppState, "companies">) {
  return entityMeta(state, id).full;
}

export function entityLabel(id: EntityId, state?: Pick<AppState, "companies">) {
  const e = entityMeta(state, id);
  return e.short === e.full ? e.short : `${e.short} (${e.full})`;
}

export function entityTone(id: EntityId, state?: Pick<AppState, "companies">): EntityTone {
  return entityMeta(state, id).tone;
}

type StateSlice = Pick<AppState, "companies" | "hiddenCompanyIds">;

/** Opções de select: short (nav/filtro) ou full (formulários). */
export function entitySelectOptions(
  mode: "short" | "full" = "short",
  opts?: { state?: StateSlice; hiddenCompanyIds?: readonly CompanyId[] },
) {
  const state = opts?.state;
  const hidden = new Set(opts?.hiddenCompanyIds ?? state?.hiddenCompanyIds ?? []);
  const companies = state ? activeCompanies(state) : allCompanies({ companies: [] });
  const ids: EntityId[] = ["pessoal", ...companies.map((c) => c.id).filter((id) => !hidden.has(id))];
  return ids.map((id) => ({
    value: id,
    label: mode === "full" ? entityLabel(id, state) : entityShort(id, state),
  }));
}

export const ENTITY_FILTER_OPTIONS = [
  { value: "todas" as const, label: "Todas" },
  ...entitySelectOptions("short"),
];

export function entityFilterOptionsFor(state: StateSlice) {
  return [
    { value: "todas" as const, label: "Todas" },
    ...entitySelectOptions("short", { state }),
  ];
}

const STATIC_NAV_PREFIX = [
  { to: "/eu", label: "Eu" },
  { to: "/definicao", label: "Definição" },
  { to: "/orcamento", label: "Orçamento" },
  { to: "/contas", label: "Contas" },
  { to: "/bancos", label: "Bancos" },
] as const;

const STATIC_NAV_SUFFIX = [
  { to: "/analytics", label: "Analytics" },
  { to: "/movimentos", label: "Registo" },
  { to: "/decisao", label: "Decisão" },
  { to: "/caderno", label: "Caderno" },
] as const;

/** Nav estática (fallback seed). Preferir navLinksFor(state). */
export const NAV_LINKS = [
  ...STATIC_NAV_PREFIX,
  ...activeCompanies({ companies: [] }).map((c) => ({ to: c.path, label: c.short })),
  ...STATIC_NAV_SUFFIX,
];

/** Empresas activas e não ocultas. */
export function visibleCompanies(state: StateSlice): CompanyId[] {
  const hidden = new Set(state.hiddenCompanyIds ?? []);
  return activeCompanies(state)
    .filter((c) => !hidden.has(c.id))
    .map((c) => c.id);
}

export function isCompanyHidden(state: StateSlice, id: CompanyId): boolean {
  return (state.hiddenCompanyIds ?? []).includes(id);
}

/** NAV Finanças com empresas activas e visíveis. */
export function navLinksFor(state: StateSlice): { to: string; label: string }[] {
  const hidden = new Set(state.hiddenCompanyIds ?? []);
  const companyLinks = activeCompanies(state)
    .filter((c) => !hidden.has(c.id))
    .map((c) => ({ to: c.path, label: c.short }));
  return [...STATIC_NAV_PREFIX, ...companyLinks, ...STATIC_NAV_SUFFIX];
}

/** Se o path é de empresa oculta ou arquivada → `/eu`. */
export function redirectIfHiddenCompany(pathname: string, state: StateSlice): string | null {
  const company = companyByPath(state, pathname);
  if (!company) {
    // /e/:id
    const m = pathname.match(/^\/e\/([^/]+)$/);
    if (!m) return null;
    const c = findCompany(state, m[1]!);
    if (!c || c.archived || isCompanyHidden(state, c.id)) return "/eu";
    return null;
  }
  if (company.archived || isCompanyHidden(state, company.id)) return "/eu";
  return null;
}
