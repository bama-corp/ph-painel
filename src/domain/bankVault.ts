import type { BankVaultInstitution, BankVaultItem } from "./types";

/*
 * O cofre só existe nos dados do utilizador. Nunca pôr números aqui: este ficheiro vai no
 * JavaScript público, que se descarrega sem login.
 */

function cleanSecret(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s || /^[×xX·.•]+$/.test(s) || /^n\/?a$/i.test(s)) return "";
  return s;
}

function normalizeItem(raw: unknown, fallbackId: string): BankVaultItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<BankVaultItem>;
  const id = String(r.id ?? fallbackId).trim() || fallbackId;
  return {
    id,
    label: typeof r.label === "string" && r.label.trim() ? r.label.trim() : undefined,
    accountNumber: cleanSecret(r.accountNumber) || undefined,
    iban: cleanSecret(r.iban) || undefined,
    nip: cleanSecret(r.nip) || undefined,
    cardNumber: cleanSecret(r.cardNumber) || undefined,
    expiry: cleanSecret(r.expiry) || undefined,
    securityCode: cleanSecret(r.securityCode) || undefined,
    card: r.card === true || undefined,
  };
}

export function normalizeBankVault(raw: unknown): BankVaultInstitution[] {
  if (!Array.isArray(raw)) return [];
  const out: BankVaultInstitution[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const r = row as Partial<BankVaultInstitution>;
    const id = String(r.id ?? "").trim();
    if (!id || seen.has(id)) continue;
    const name = String(r.name ?? id).trim() || id;
    const itemsRaw = Array.isArray(r.items) ? r.items : [];
    const items = itemsRaw
      .map((it, i) => normalizeItem(it, `${id}-${i + 1}`))
      .filter((x): x is BankVaultItem => x != null);
    out.push({ id, name, items });
    seen.add(id);
  }
  return out;
}

/** Junta uma conta ou cartão a um banco; cria o banco se ainda não existir. */
export function applyAddBankVaultItem(
  vault: BankVaultInstitution[],
  bankName: string,
  item: BankVaultItem,
): BankVaultInstitution[] {
  const name = bankName.trim();
  const key = name.toLowerCase();
  if (vault.some((b) => b.name.trim().toLowerCase() === key)) {
    return vault.map((b) =>
      b.name.trim().toLowerCase() === key ? { ...b, items: [...b.items, item] } : b,
    );
  }
  return [...vault, { id: `b-${item.id}`, name, items: [item] }];
}

/** Tira a conta; um banco sem contas sai com ela. */
export function applyRemoveBankVaultItem(
  vault: BankVaultInstitution[],
  bankId: string,
  itemId: string,
): BankVaultInstitution[] {
  return vault
    .map((b) => (b.id === bankId ? { ...b, items: b.items.filter((i) => i.id !== itemId) } : b))
    .filter((b) => b.id !== bankId || b.items.length > 0);
}

export function applyUpdateBankVaultItem(
  vault: BankVaultInstitution[],
  bankId: string,
  itemId: string,
  patch: Partial<Omit<BankVaultItem, "id">>,
): BankVaultInstitution[] {
  return vault.map((bank) => {
    if (bank.id !== bankId) return bank;
    return {
      ...bank,
      items: bank.items.map((item) => {
        if (item.id !== itemId) return item;
        const next: BankVaultItem = { ...item };
        if ("label" in patch) {
          const v = String(patch.label ?? "").trim();
          next.label = v || undefined;
        }
        if ("accountNumber" in patch) {
          const v = cleanSecret(patch.accountNumber);
          next.accountNumber = v || undefined;
        }
        if ("iban" in patch) {
          const v = cleanSecret(patch.iban);
          next.iban = v || undefined;
        }
        if ("nip" in patch) {
          const v = cleanSecret(patch.nip);
          next.nip = v || undefined;
        }
        if ("cardNumber" in patch) {
          const v = cleanSecret(patch.cardNumber);
          next.cardNumber = v || undefined;
        }
        if ("expiry" in patch) {
          const v = cleanSecret(patch.expiry);
          next.expiry = v || undefined;
        }
        if ("securityCode" in patch) {
          const v = cleanSecret(patch.securityCode);
          next.securityCode = v || undefined;
        }
        return next;
      }),
    };
  });
}
