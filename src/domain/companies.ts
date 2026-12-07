import { applyAddMovement, liquidityByEntity, liquidityOf } from "./engine";
import { roundKz, todayIso, uid } from "./money";
import type { AppState, CompanyId, CompanyRecord, EntityId, EntityTone } from "./types";

/** Ids históricos das 4 empresas seed — lógica especial (PDS/Plural) continua a usá-los. */
export const BUILTIN_COMPANY_IDS = ["cw", "rove", "picasso", "ph"] as const;
export type BuiltinCompanyId = (typeof BUILTIN_COMPANY_IDS)[number];

export const COMPANY_TONES: EntityTone[] = ["copper", "moss", "ink", "clay", "pine"];

const TONE_RAIL: Record<EntityTone, string> = {
  ink: "rgb(var(--ink))",
  pine: "rgb(var(--pine))",
  copper: "rgb(var(--copper))",
  moss: "rgb(var(--moss))",
  clay: "rgb(var(--clay))",
};

/** Seed / migrate — as 4 empresas actuais. */
export const SEED_COMPANIES: CompanyRecord[] = [
  {
    id: "cw",
    short: "PDS",
    full: "PADStation",
    path: "/pds",
    tone: "copper",
    lede: "PADStation — empresa independente. A caixa dela não é tua. Se tirares dinheiro, o sistema pergunta o tipo.",
  },
  {
    id: "rove",
    short: "Plural",
    full: "Plural",
    path: "/plural",
    tone: "moss",
    lede: "Operação no Plural · dinheiro aqui. Cliente activo ≠ pagamento na caixa até registares.",
  },
  {
    id: "picasso",
    short: "Picasso's",
    full: "Picasso's",
    path: "/picasso",
    tone: "ink",
    lede: "Picasso's — empresa independente. A caixa dela não é tua. Se tirares dinheiro, o sistema pergunta o tipo.",
  },
  {
    id: "ph",
    short: "PH",
    full: "PH",
    path: "/ph",
    tone: "clay",
    lede: "PH — empresa independente. A caixa dela não é tua. Se tirares dinheiro, o sistema pergunta o tipo.",
  },
];

/** @deprecated Prefer activeCompanyIds(state). Mantido para testes/legado. */
export const COMPANIES: CompanyId[] = [...BUILTIN_COMPANY_IDS];

export function isPessoal(id: EntityId): boolean {
  return id === "pessoal";
}

export function allCompanies(state: Pick<AppState, "companies">): CompanyRecord[] {
  // Cópia defensiva do seed — nunca devolver a constante mutável.
  if (!state.companies?.length) return SEED_COMPANIES.map((c) => ({ ...c }));
  return state.companies;
}

export function activeCompanies(state: Pick<AppState, "companies">): CompanyRecord[] {
  return allCompanies(state).filter((c) => !c.archived);
}

export function archivedCompanies(state: Pick<AppState, "companies">): CompanyRecord[] {
  return allCompanies(state).filter((c) => c.archived);
}

export function activeCompanyIds(state: Pick<AppState, "companies">): CompanyId[] {
  return activeCompanies(state).map((c) => c.id);
}

export function findCompany(
  state: Pick<AppState, "companies">,
  id: string,
): CompanyRecord | undefined {
  return allCompanies(state).find((c) => c.id === id);
}

export function companyByPath(
  state: Pick<AppState, "companies">,
  pathname: string,
): CompanyRecord | undefined {
  return allCompanies(state).find((c) => c.path === pathname);
}

export function toneRail(tone: EntityTone): string {
  return TONE_RAIL[tone] ?? TONE_RAIL.ink;
}

/** Slug URL-safe a partir do nome. */
export function slugifyCompanyName(raw: string): string {
  const base = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return base || "empresa";
}

export function uniqueCompanyId(state: Pick<AppState, "companies">, short: string): string {
  const reserved = new Set(["pessoal", "eu", "contas", "e", ...allCompanies(state).map((c) => c.id)]);
  let base = slugifyCompanyName(short);
  if (!reserved.has(base)) return base;
  for (let i = 2; i < 100; i++) {
    const cand = `${base}-${i}`;
    if (!reserved.has(cand)) return cand;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export function nextCompanyTone(state: Pick<AppState, "companies">): EntityTone {
  const n = allCompanies(state).length;
  return COMPANY_TONES[n % COMPANY_TONES.length]!;
}

export type AddCompanyInput = { short: string; full?: string; lede?: string };

export type CompanyMutationResult =
  | { ok: true; state: AppState; id: string }
  | { ok: false; reason: string; state: AppState };

export function applyAddCompany(state: AppState, input: AddCompanyInput): CompanyMutationResult {
  const short = input.short.trim();
  if (!short) return { ok: false, reason: "Indica o nome curto da empresa.", state };
  const id = uniqueCompanyId(state, short);
  if (id === "pessoal") return { ok: false, reason: "Id reservado.", state };
  const full = (input.full ?? short).trim() || short;
  const tone = nextCompanyTone(state);
  const record: CompanyRecord = {
    id,
    short,
    full,
    path: `/e/${id}`,
    tone,
    lede:
      input.lede?.trim() ||
      `${short} — empresa independente. A caixa dela não é tua. Se tirares dinheiro, o sistema pergunta o tipo.`,
  };
  const accountId = `${id}-caixa`;
  if (state.accounts.some((a) => a.id === accountId)) {
    return { ok: false, reason: "Conta caixa já existe para este id.", state };
  }
  const next: AppState = {
    ...state,
    companies: [...allCompanies(state), record],
    accounts: [
      ...state.accounts,
      {
        id: accountId,
        entityId: id,
        name: `Caixa ${short}`,
        kind: "caixa",
        opening: 0,
      },
    ],
  };
  return { ok: true, state: next, id };
}

export function applyUpdateCompany(
  state: AppState,
  id: CompanyId,
  patch: { short?: string; full?: string; lede?: string },
): CompanyMutationResult {
  const list = allCompanies(state);
  const cur = list.find((c) => c.id === id);
  if (!cur) return { ok: false, reason: "Empresa inexistente.", state };
  const short = patch.short !== undefined ? patch.short.trim() : cur.short;
  if (!short) return { ok: false, reason: "Nome curto obrigatório.", state };
  const full = patch.full !== undefined ? patch.full.trim() || short : cur.full;
  const lede = patch.lede !== undefined ? patch.lede.trim() || undefined : cur.lede;
  const next: AppState = {
    ...state,
    companies: list.map((c) => (c.id === id ? { ...c, short, full, lede } : c)),
  };
  return { ok: true, state: next, id };
}

function resolveDestCaixa(state: AppState, entity: EntityId): string | null {
  const preferred = entity === "pessoal" ? "caixa-p" : `${entity}-caixa`;
  if (state.accounts.some((a) => a.id === preferred)) return preferred;
  const named = state.accounts.find((a) => a.entityId === entity && /caixa/i.test(a.name));
  if (named) return named.id;
  const ofEntity = state.accounts.filter((a) => a.entityId === entity);
  return ofEntity[0]?.id ?? null;
}

/** Destinos possíveis ao arquivar (outras empresas activas; pessoal se for a última). */
export function archiveTransferDestinations(
  state: Pick<AppState, "companies">,
  archiveId: CompanyId,
): { id: EntityId; short: string }[] {
  const others = activeCompanies(state)
    .filter((c) => c.id !== archiveId)
    .map((c) => ({ id: c.id as EntityId, short: c.short }));
  if (others.length === 0) {
    return [{ id: "pessoal", short: "Pessoal (caixa)" }];
  }
  return others;
}

/**
 * Arquiva empresa. Se tiver saldo vivo > 0, exige `transferTo`
 * (outra empresa activa, ou «pessoal» se não houver mais empresas).
 */
export function applyArchiveCompany(
  state: AppState,
  id: CompanyId,
  opts?: { transferTo?: EntityId; at?: string },
): CompanyMutationResult {
  const list = allCompanies(state);
  const cur = list.find((c) => c.id === id);
  if (!cur) return { ok: false, reason: "Empresa inexistente.", state };

  let next = state;
  const live = roundKz(liquidityByEntity(next, id));
  let archivedSaldo: number | undefined;
  let archivedSaldoTo: EntityId | undefined;

  if (live > 0.001) {
    const dest = opts?.transferTo;
    if (!dest) {
      return {
        ok: false,
        reason: "Indica para que empresa enviar o saldo antes de arquivar.",
        state,
      };
    }
    if (dest === id) {
      return { ok: false, reason: "O destino tem de ser outra empresa (ou Pessoal).", state };
    }
    const allowed = new Set(archiveTransferDestinations(next, id).map((d) => d.id));
    if (!allowed.has(dest)) {
      return { ok: false, reason: "Destino inválido para o saldo.", state };
    }
    const destCaixa = resolveDestCaixa(next, dest);
    if (!destCaixa) {
      return { ok: false, reason: "Destino sem conta de caixa.", state };
    }

    const at = opts?.at ?? todayIso();
    const sources = next.accounts.filter((a) => a.entityId === id);
    for (const acc of sources) {
      const bal = roundKz(liquidityOf(next, acc.id));
      if (bal <= 0.001) continue;
      const r = applyAddMovement(
        next,
        {
          at,
          kind: "interempresa",
          amount: bal,
          from: { type: "liquidity", id: acc.id },
          to: { type: "liquidity", id: destCaixa },
          entityId: id,
          otherEntityId: dest,
          note: `Arquivo «${cur.short}» — saldo → ${dest === "pessoal" ? "Pessoal" : dest}`,
        },
        uid("m-arch"),
      );
      if (!r.ok) return { ok: false, reason: r.reason, state: next };
      next = r.state;
    }

    const left = liquidityByEntity(next, id);
    if (left > 0.001) {
      return {
        ok: false,
        reason: `Ainda resta ${left.toLocaleString("pt-PT")} Kz na empresa — não arquivei.`,
        state: next,
      };
    }
    archivedSaldo = live;
    archivedSaldoTo = dest;
  }

  next = {
    ...next,
    companies: allCompanies(next).map((c) =>
      c.id === id
        ? {
            ...c,
            archived: true,
            archivedSaldo,
            archivedSaldoTo,
          }
        : c,
    ),
    hiddenCompanyIds: (next.hiddenCompanyIds ?? []).filter((x) => x !== id),
  };
  return { ok: true, state: next, id };
}

/** Origens possíveis ao reactivar (empresas activas + Pessoal). */
export function restoreTransferSources(
  state: AppState,
  restoreId: CompanyId,
): { id: EntityId; short: string; live: number }[] {
  const companies = activeCompanies(state).map((c) => ({
    id: c.id as EntityId,
    short: c.short,
    live: roundKz(liquidityByEntity(state, c.id)),
  }));
  const pessoalLive = roundKz(liquidityByEntity(state, "pessoal"));
  return [
    ...companies,
    { id: "pessoal", short: "Pessoal (caixa)", live: pessoalLive },
  ].filter((d) => d.id !== restoreId);
}

/**
 * Reactiva empresa. Se `amount` > 0, exige `transferFrom` e traz o saldo
 * (interempresa) para a caixa da empresa.
 */
export function applyRestoreCompany(
  state: AppState,
  id: CompanyId,
  opts?: { amount?: number; transferFrom?: EntityId; at?: string },
): CompanyMutationResult {
  const list = allCompanies(state);
  const cur = list.find((c) => c.id === id);
  if (!cur) return { ok: false, reason: "Empresa inexistente.", state };
  if (!cur.archived) return { ok: false, reason: "Empresa já está activa.", state };

  let next = state;
  const amount = roundKz(opts?.amount ?? 0);
  if (amount < -0.001) {
    return { ok: false, reason: "O saldo a repor não pode ser negativo.", state };
  }

  if (amount > 0.001) {
    const from = opts?.transferFrom;
    if (!from) {
      return {
        ok: false,
        reason: "Indica de onde tirar o saldo a repor.",
        state,
      };
    }
    if (from === id) {
      return { ok: false, reason: "A origem tem de ser outra empresa (ou Pessoal).", state };
    }
    const allowed = new Set(restoreTransferSources(next, id).map((d) => d.id));
    if (!allowed.has(from)) {
      return { ok: false, reason: "Origem inválida para o saldo.", state };
    }
    const fromCaixa = resolveDestCaixa(next, from);
    const toCaixa = resolveDestCaixa(next, id);
    if (!fromCaixa) return { ok: false, reason: "Origem sem conta de caixa.", state };
    if (!toCaixa) return { ok: false, reason: "Empresa sem conta de caixa.", state };

    const avail = roundKz(liquidityOf(next, fromCaixa));
    if (amount > avail + 0.001) {
      return {
        ok: false,
        reason: `Liquidez insuficiente na origem (${avail.toLocaleString("pt-PT")} Kz).`,
        state,
      };
    }

    const r = applyAddMovement(
      next,
      {
        at: opts?.at ?? todayIso(),
        kind: "interempresa",
        amount,
        from: { type: "liquidity", id: fromCaixa },
        to: { type: "liquidity", id: toCaixa },
        entityId: from,
        otherEntityId: id,
        note: `Reactivação «${cur.short}» — saldo ← ${from === "pessoal" ? "Pessoal" : from}`,
      },
      uid("m-rest"),
    );
    if (!r.ok) return { ok: false, reason: r.reason, state: next };
    next = r.state;
  }

  next = {
    ...next,
    companies: allCompanies(next).map((c) =>
      c.id === id
        ? {
            ...c,
            archived: false,
            archivedSaldo: undefined,
            archivedSaldoTo: undefined,
          }
        : c,
    ),
  };
  return { ok: true, state: next, id };
}

/** Normaliza companies vindas da BD / migrate. */
export function normalizeCompanies(raw: unknown): CompanyRecord[] {
  if (!Array.isArray(raw) || raw.length === 0) return SEED_COMPANIES.map((c) => ({ ...c }));
  const out: CompanyRecord[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const r = row as Partial<CompanyRecord>;
    const id = String(r.id ?? "").trim();
    if (!id || id === "pessoal" || seen.has(id)) continue;
    const short = String(r.short ?? id).trim() || id;
    const full = String(r.full ?? short).trim() || short;
    const path =
      typeof r.path === "string" && r.path.startsWith("/")
        ? r.path
        : BUILTIN_COMPANY_IDS.includes(id as BuiltinCompanyId)
          ? SEED_COMPANIES.find((s) => s.id === id)!.path
          : `/e/${id}`;
    const tone = (COMPANY_TONES as string[]).includes(String(r.tone))
      ? (r.tone as EntityTone)
      : "ink";
    const archivedSaldo =
      typeof r.archivedSaldo === "number" && Number.isFinite(r.archivedSaldo) && r.archivedSaldo > 0
        ? roundKz(r.archivedSaldo)
        : undefined;
    const archivedSaldoTo =
      typeof r.archivedSaldoTo === "string" && r.archivedSaldoTo.trim()
        ? r.archivedSaldoTo.trim()
        : undefined;
    out.push({
      id,
      short,
      full,
      path,
      tone,
      lede: typeof r.lede === "string" ? r.lede : undefined,
      archived: Boolean(r.archived),
      archivedSaldo: Boolean(r.archived) ? archivedSaldo : undefined,
      archivedSaldoTo: Boolean(r.archived) ? archivedSaldoTo : undefined,
    });
    seen.add(id);
  }
  // Garante builtins em falta (upgrade).
  for (const seed of SEED_COMPANIES) {
    if (!seen.has(seed.id)) {
      out.push({ ...seed });
      seen.add(seed.id);
    }
  }
  return out;
}
