import type { BankVaultInstitution, BankVaultItem } from "./types";

/** Dados pessoais do cofre bancário (seed / migrate se faltar). */
export const SEED_BANK_VAULT: BankVaultInstitution[] = [
  {
    id: "atlantico",
    name: "Atlântico",
    items: [
      {
        id: "atlantico-1",
        accountNumber: "18679438310001",
        iban: "0055 0000 8679 4383 1015 0",
        nip: "7856",
      },
    ],
  },
  {
    id: "standard",
    name: "Standard",
    items: [
      {
        id: "standard-1",
        accountNumber: "",
        iban: "0060 0128 0100 3443 7450 8",
        nip: "1557",
      },
    ],
  },
  {
    id: "bai",
    name: "BAI",
    items: [
      {
        id: "bai-01",
        label: "Conta 01",
        accountNumber: "168603263 10 001",
        iban: "0040 0000 6860 3263 1011 5",
        nip: "4178",
      },
      {
        id: "bai-02",
        label: "Conta 02",
        accountNumber: "168603263 10 002",
        iban: "0040 0000 6860 3263 1021 2",
        nip: "",
      },
    ],
  },
  {
    id: "visa",
    name: "VISA",
    items: [
      {
        id: "visa-1",
        cardNumber: "4220 3600 4284 2660",
        expiry: "05/27",
        securityCode: "404",
        nip: "9063",
      },
    ],
  },
  {
    id: "sol",
    name: "SOL",
    items: [
      {
        id: "sol-1",
        accountNumber: "13020164610001",
        iban: "0060 0128 0100 3443 7450 8",
        nip: "7215",
      },
    ],
  },
  {
    id: "bfa",
    name: "BFA",
    items: [
      {
        id: "bfa-1",
        accountNumber: "19483945430001",
        iban: "0006 0000 9483 9454 3016 4",
        nip: "5838",
      },
    ],
  },
];

/** Correcção de NIPs (schema 33). */
export const BANK_VAULT_NIP_FIX: Record<string, string> = {
  "atlantico-1": "7856",
  "standard-1": "1557",
  "bai-01": "4178",
  "visa-1": "9063",
  "bfa-1": "5838",
  "sol-1": "7215",
};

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
  };
}

export function normalizeBankVault(raw: unknown): BankVaultInstitution[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return SEED_BANK_VAULT.map((b) => ({
      ...b,
      items: b.items.map((i) => ({ ...i })),
    }));
  }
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
  // Garante bancos do seed em falta (upgrade).
  for (const seed of SEED_BANK_VAULT) {
    if (!seen.has(seed.id)) {
      out.push({
        ...seed,
        items: seed.items.map((i) => ({ ...i })),
      });
      seen.add(seed.id);
    }
  }
  return out;
}

export function applyBankVaultNipFix(
  vault: BankVaultInstitution[],
): BankVaultInstitution[] {
  return vault.map((bank) => ({
    ...bank,
    items: bank.items.map((item) => {
      const nip = BANK_VAULT_NIP_FIX[item.id];
      return nip != null ? { ...item, nip } : item;
    }),
  }));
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
