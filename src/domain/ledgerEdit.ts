import { partyOf, validateMovement } from "./engine";
import { inMonth, roundKz } from "./money";
import type { AppState, Movement, SettledParty } from "./types";

type Result = { ok: true; state: AppState } | { ok: false; reason: string };

export type MovementPatch = Partial<
  Pick<Movement, "at" | "amount" | "from" | "to" | "note" | "envelopeId" | "projectId">
>;

function partyIdOf(m: Movement): string | null {
  if (m.to.type === "party") return m.to.id;
  if (m.from.type === "party") return m.from.id;
  return null;
}

/** Saldo a zero: sai da lista activa e fica em «Saldadas», com o total e a data. */
export function settleParty(state: AppState, partyId: string, at: string): AppState {
  const p = state.parties.find((x) => x.id === partyId);
  if (!p || p.role === "owner_current" || partyOf(state, partyId) > 0.001) return state;
  const paid = roundKz(
    state.movements
      .filter(
        (m) =>
          (m.kind === "pagamento_party" || m.kind === "cobranca_party") && partyIdOf(m) === partyId,
      )
      .reduce((s, m) => s + m.amount, 0),
  );
  const settled: SettledParty = { id: p.id, party: p, paid, at };
  return {
    ...state,
    parties: state.parties.filter((x) => x.id !== partyId),
    removedPartyIds: [...new Set([...(state.removedPartyIds ?? []), partyId])],
    settledParties: [settled, ...(state.settledParties ?? []).filter((x) => x.id !== partyId)],
  };
}

/** Traz de volta uma dívida saldada (o pagamento foi apagado ou corrigido). */
export function reopenParty(state: AppState, partyId: string): AppState {
  const settled = (state.settledParties ?? []).find((x) => x.id === partyId);
  if (!settled || state.parties.some((p) => p.id === partyId)) return state;
  return {
    ...state,
    parties: [...state.parties, settled.party],
    removedPartyIds: (state.removedPartyIds ?? []).filter((id) => id !== partyId),
    settledParties: (state.settledParties ?? []).filter((x) => x.id !== partyId),
  };
}

export function removeMovementAt(
  state: AppState,
  id: string,
): { state: AppState; movement: Movement; index: number } | null {
  const index = state.movements.findIndex((m) => m.id === id);
  if (index < 0) return null;
  const movement = state.movements[index]!;
  const party = partyIdOf(movement);
  const next = { ...state, movements: state.movements.filter((m) => m.id !== id) };
  return { state: party ? reopenParty(next, party) : next, movement, index };
}

export function insertMovementAt(
  state: AppState,
  movement: Movement,
  index: number,
  settledAt: string,
): AppState {
  if (state.movements.some((m) => m.id === movement.id)) return state;
  const movements = [...state.movements];
  movements.splice(Math.max(0, Math.min(index, movements.length)), 0, movement);
  const next = { ...state, movements };
  const party = partyIdOf(movement);
  return party ? settleParty(next, party, settledAt) : next;
}

/** Corrige um movimento no mesmo sítio, com as regras de quem regista um novo. */
export function applyEditMovement(
  state: AppState,
  id: string,
  patch: MovementPatch,
  settledAt: string,
): Result {
  const taken = removeMovementAt(state, id);
  if (!taken) return { ok: false, reason: "Movimento inexistente." };
  if (taken.movement.kind === "alocacao") {
    return { ok: false, reason: "Os bolsos corrigem-se em Orçamento." };
  }
  const next: Movement = { ...taken.movement, ...patch };
  next.amount = roundKz(next.amount);
  if (!/^\d{4}-\d{2}-\d{2}/.test(next.at)) return { ok: false, reason: "Data inválida." };
  // Só a nota ou a data, ou gastar menos do mesmo sítio: não precisa de verba nova.
  const old = taken.movement;
  const samePlace =
    JSON.stringify([old.from, old.to, old.envelopeId]) ===
    JSON.stringify([next.from, next.to, next.envelopeId]);
  const reason =
    samePlace && next.amount > 0 && next.amount <= old.amount
      ? null
      : // Uma despesa antiga sem bolso pode continuar sem bolso ao ser corrigida.
        validateMovement(taken.state, next, { noEnvelope: !old.envelopeId });
  if (reason) return { ok: false, reason };
  return { ok: true, state: insertMovementAt(taken.state, next, taken.index, settledAt) };
}

/** Grupos do «Fluxo do mês» de Eu: o mesmo critério de `fluxoMes`. */
export const FLOW_GROUPS = {
  entradas: { label: "Entradas", match: (m: Movement) => m.kind === "receita" },
  despesas: { label: "Despesas", match: (m: Movement) => m.kind === "despesa" },
  transferencias: { label: "Transferências", match: (m: Movement) => m.kind === "transferencia" },
  investimentos: {
    label: "Investimentos",
    match: (m: Movement) => m.kind === "investimento_proprietario",
  },
  dividas: {
    label: "Dívidas",
    match: (m: Movement) => m.kind === "pagamento_party" || m.kind === "cobranca_party",
  },
} as const;

export type FlowGroup = keyof typeof FLOW_GROUPS;

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Todas as palavras têm de aparecer, sem ligar a acentos nem maiúsculas. */
export function matchesText(query: string, ...fields: (string | undefined)[]): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fold(fields.filter(Boolean).join(" "));
  return words.every((w) => hay.includes(w));
}

export function filterMovements(
  list: Movement[],
  opts: { query: string; month: string; group: FlowGroup | "" },
  text: (m: Movement) => string,
): Movement[] {
  return list.filter(
    (m) =>
      (!opts.month || inMonth(m.at, opts.month)) &&
      (!opts.group || FLOW_GROUPS[opts.group].match(m)) &&
      matchesText(opts.query, text(m), m.note, String(m.amount), String(Math.round(m.amount))),
  );
}
