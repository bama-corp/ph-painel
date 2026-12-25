import { roundKz, uid } from "./money";
import type { AccountKind, AppState, EntityId, LiquidityAccount } from "./types";

export const BASE_CURRENCY = "AOA";

export const ACCOUNT_KINDS: { id: AccountKind; label: string }[] = [
  { id: "banco", label: "Banco" },
  { id: "caixa", label: "Caixa" },
  { id: "cofre", label: "Carteira" },
  { id: "stand", label: "Stand" },
  { id: "cartao", label: "Cartão" },
  { id: "aplicativo", label: "Aplicativo" },
];

export const SUGGESTED_APPS = ["VISA", "Airtm", "PayPal", "PayPay", "Wise"];

export const SUGGESTED_CURRENCIES = [
  { id: "AOA", label: "Kz" },
  { id: "USD", label: "USD" },
  { id: "EUR", label: "EUR" },
];

const KINDS = new Set<AccountKind>(ACCOUNT_KINDS.map((k) => k.id));

export function normalizeCurrency(raw: unknown): string {
  const code = String(raw ?? "")
    .trim()
    .toUpperCase();
  if (code === "KZ" || code === "AKZ") return BASE_CURRENCY;
  if (/^[A-Z]{3}$/.test(code)) return code;
  return BASE_CURRENCY;
}

export function accountCurrency(account: Pick<LiquidityAccount, "currency"> | null | undefined): string {
  return normalizeCurrency(account?.currency ?? BASE_CURRENCY);
}

export function isBaseCurrency(account: Pick<LiquidityAccount, "currency"> | null | undefined): boolean {
  return accountCurrency(account) === BASE_CURRENCY;
}

export function currencyLabel(code: string): string {
  const currency = normalizeCurrency(code);
  return currency === BASE_CURRENCY ? "Kz" : currency;
}

export function accountKindLabel(kind: AccountKind): string {
  return ACCOUNT_KINDS.find((k) => k.id === kind)?.label ?? kind;
}

export function normalizeAccount(account: LiquidityAccount): LiquidityAccount {
  const kind = KINDS.has(account.kind) ? account.kind : "banco";
  const app = String(account.app ?? "").trim();
  return {
    ...account,
    kind,
    currency: accountCurrency(account),
    app: app || undefined,
  };
}

export function accountMeta(account: LiquidityAccount): string {
  return [account.app, accountKindLabel(account.kind), currencyLabel(accountCurrency(account))]
    .filter(Boolean)
    .join(" · ");
}

export type AccountDraft = {
  entityId: EntityId;
  name: string;
  kind: AccountKind;
  currency: string;
  app?: string;
  opening?: number;
};

export function applyAddAccount(
  state: AppState,
  draft: AccountDraft,
): { ok: true; state: AppState; id: string } | { ok: false; reason: string; state: AppState } {
  const name = draft.name.trim();
  if (!name) return { ok: false, reason: "Dá um nome à conta.", state };
  if (!KINDS.has(draft.kind)) return { ok: false, reason: "Escolhe onde o dinheiro está.", state };
  const currency = normalizeCurrency(draft.currency);
  if (draft.currency.trim() && currency === BASE_CURRENCY && !/^(AOA|KZ|AKZ)$/i.test(draft.currency.trim())) {
    return { ok: false, reason: "A moeda usa 3 letras, como USD ou EUR.", state };
  }
  const opening = roundKz(Number(draft.opening) || 0);
  if (!Number.isFinite(opening) || opening < 0) {
    return { ok: false, reason: "O saldo inicial não pode ser negativo.", state };
  }
  const taken = state.accounts.some(
    (a) => a.entityId === draft.entityId && a.name.trim().toLowerCase() === name.toLowerCase(),
  );
  if (taken) return { ok: false, reason: "Já existe uma conta com esse nome.", state };

  const app = (draft.app ?? "").trim();
  if ((draft.kind === "aplicativo" || draft.kind === "cartao") && !app) {
    return { ok: false, reason: "Indica o aplicativo ou o cartão, como Airtm ou VISA.", state };
  }
  const id = uid("acc");
  const account: LiquidityAccount = {
    id,
    entityId: draft.entityId,
    name,
    kind: draft.kind,
    opening,
    currency,
    app: app || undefined,
  };
  return { ok: true, id, state: { ...state, accounts: [...state.accounts, account] } };
}

export function applyRemoveAccount(
  state: AppState,
  accountId: string,
): { ok: true; state: AppState } | { ok: false; reason: string; state: AppState } {
  const account = state.accounts.find((a) => a.id === accountId);
  if (!account) return { ok: false, reason: "Conta inexistente.", state };
  const used = state.movements.some(
    (m) =>
      (m.from.type === "liquidity" && m.from.id === accountId) ||
      (m.to.type === "liquidity" && m.to.id === accountId),
  );
  if (used) return { ok: false, reason: "Esta conta já tem movimentos. Não a apago.", state };
  if (state.parties.some((p) => p.heldInAccountId === accountId)) {
    return { ok: false, reason: "Há custódia marcada nesta conta.", state };
  }
  const siblings = state.accounts.filter((a) => a.entityId === account.entityId);
  if (siblings.length <= 1) return { ok: false, reason: "Tem de ficar pelo menos uma conta.", state };
  return { ok: true, state: { ...state, accounts: state.accounts.filter((a) => a.id !== accountId) } };
}

export function movementTouchesForeign(state: AppState, movement: { from: { type: string; id?: string }; to: { type: string; id?: string } }): boolean {
  const ids = [movement.from, movement.to]
    .filter((ep) => ep.type === "liquidity" && ep.id)
    .map((ep) => ep.id!);
  return ids.some((id) => {
    const account = state.accounts.find((a) => a.id === id);
    return account ? !isBaseCurrency(account) : false;
  });
}
