import { useCallback, useState, type FormEvent } from "react";
import { useStore } from "../domain/store";
import type { BankVaultItem } from "../domain/types";
import { Mark, PageHeader, Section } from "../ui/Page";

type ItemDraft = {
  label: string;
  accountNumber: string;
  iban: string;
  nip: string;
  cardNumber: string;
  expiry: string;
  securityCode: string;
};

function toDraft(item: BankVaultItem): ItemDraft {
  return {
    label: item.label ?? "",
    accountNumber: item.accountNumber ?? "",
    iban: item.iban ?? "",
    nip: item.nip ?? "",
    cardNumber: item.cardNumber ?? "",
    expiry: item.expiry ?? "",
    securityCode: item.securityCode ?? "",
  };
}

function maskValue(value: string, revealed: boolean): string {
  if (revealed) return value;
  if (value.length <= 4) return "·".repeat(Math.max(value.length, 2));
  return `${"·".repeat(Math.min(8, value.length - 4))}${value.slice(-4)}`;
}

function SecretRow({
  label,
  value,
  sensitive = false,
}: {
  label: string;
  value?: string;
  sensitive?: boolean;
}) {
  const [revealed, setRevealed] = useState(!sensitive);
  const [copied, setCopied] = useState(false);
  const empty = !value?.trim();

  const copy = useCallback(async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      /* ignore */
    }
  }, [value]);

  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-ink/[0.06] py-2.5 last:border-0">
      <span className="text-[0.65rem] font-medium uppercase tracking-[0.14em] text-ink/40">
        {label}
      </span>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        {empty ? (
          <span className="text-sm text-ink/30">—</span>
        ) : (
          <>
            <span className="num max-w-full truncate text-right text-sm text-ink">
              {sensitive ? maskValue(value!, revealed) : value}
            </span>
            {sensitive ? (
              <button
                type="button"
                className="shrink-0 text-[0.65rem] text-ink/40 hover:text-ink"
                onClick={() => setRevealed((v) => !v)}
              >
                {revealed ? "Ocultar" : "Ver"}
              </button>
            ) : null}
            <button
              type="button"
              className="shrink-0 text-[0.65rem] text-ink/40 hover:text-ink"
              onClick={() => void copy()}
            >
              {copied ? "Copiado" : "Copiar"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function EditField({
  label,
  value,
  onChange,
  sensitive = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  sensitive?: boolean;
}) {
  return (
    <label className="field-label m-0 block">
      {label}
      <input
        className="field num m-0 text-sm font-normal normal-case tracking-normal text-ink"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        type={sensitive ? "password" : "text"}
        autoComplete="off"
        spellCheck={false}
      />
    </label>
  );
}

function ItemBlock({
  bankId,
  item,
}: {
  bankId: string;
  item: BankVaultItem;
}) {
  const { setBankVaultItem } = useStore();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ItemDraft>(() => toDraft(item));
  const [err, setErr] = useState("");
  const isCard = Boolean(item.cardNumber) || Boolean(draft.cardNumber);

  function startEdit() {
    setDraft(toDraft(item));
    setErr("");
    setEditing(true);
  }

  function save(e: FormEvent) {
    e.preventDefault();
    const r = setBankVaultItem(bankId, item.id, {
      label: draft.label,
      accountNumber: draft.accountNumber,
      iban: draft.iban,
      nip: draft.nip,
      cardNumber: draft.cardNumber,
      expiry: draft.expiry,
      securityCode: draft.securityCode,
    });
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    setEditing(false);
    setErr("");
  }

  if (editing) {
    return (
      <form
        onSubmit={save}
        className="mt-3 space-y-3 border border-ink/10 bg-wash/40 p-3 first:mt-0"
      >
        <EditField
          label="Etiqueta (opcional)"
          value={draft.label}
          onChange={(v) => setDraft((d) => ({ ...d, label: v }))}
        />
        {isCard ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <EditField
              label="N° do Cartão"
              value={draft.cardNumber}
              onChange={(v) => setDraft((d) => ({ ...d, cardNumber: v }))}
              sensitive
            />
            <EditField
              label="Data"
              value={draft.expiry}
              onChange={(v) => setDraft((d) => ({ ...d, expiry: v }))}
            />
            <EditField
              label="Security Code"
              value={draft.securityCode}
              onChange={(v) => setDraft((d) => ({ ...d, securityCode: v }))}
              sensitive
            />
            <EditField
              label="NIP"
              value={draft.nip}
              onChange={(v) => setDraft((d) => ({ ...d, nip: v }))}
              sensitive
            />
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <EditField
              label="N° Conta"
              value={draft.accountNumber}
              onChange={(v) => setDraft((d) => ({ ...d, accountNumber: v }))}
            />
            <EditField
              label="IBAN"
              value={draft.iban}
              onChange={(v) => setDraft((d) => ({ ...d, iban: v }))}
            />
            <EditField
              label="NIP"
              value={draft.nip}
              onChange={(v) => setDraft((d) => ({ ...d, nip: v }))}
              sensitive
            />
          </div>
        )}
        {err ? <p className="text-xs text-rust">{err}</p> : null}
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="submit" className="btn-solid !min-h-8 !px-3 !py-1.5 text-[0.7rem]">
            Guardar
          </button>
          <button
            type="button"
            className="min-h-8 px-2 text-[0.7rem] text-ink/45 hover:text-ink"
            onClick={() => {
              setEditing(false);
              setErr("");
            }}
          >
            Cancelar
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="mt-3 first:mt-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        {item.label ? (
          <p className="font-display text-[0.95rem] tracking-tight text-ink/80">{item.label}</p>
        ) : (
          <span />
        )}
        <button
          type="button"
          className="text-[0.68rem] text-ink/40 hover:text-ink"
          onClick={startEdit}
        >
          Editar
        </button>
      </div>
      {isCard ? (
        <>
          <SecretRow label="N° do Cartão" value={item.cardNumber} sensitive />
          <SecretRow label="Data" value={item.expiry} />
          <SecretRow label="Security Code" value={item.securityCode} sensitive />
          <SecretRow label="NIP" value={item.nip} sensitive />
        </>
      ) : (
        <>
          <SecretRow label="N° Conta" value={item.accountNumber} />
          <SecretRow label="IBAN" value={item.iban} />
          <SecretRow label="NIP" value={item.nip} sensitive />
        </>
      )}
    </div>
  );
}

export function Bancos() {
  const { state } = useStore();
  const vault = state.bankVault ?? [];

  return (
    <div className="page">
      <PageHeader title="Bancos">
        Contas, IBANs e NIPs — dados locais deste dispositivo. NIP e CVV começam ocultos.
      </PageHeader>

      <p className="mt-3 max-w-xl text-xs leading-relaxed text-ink/45">
        Isto não é o saldo do painel (isso fica em Contas). Aqui é o cofre de referência para
        transferências e cartões. Usa Editar para corrigir.
      </p>

      <div className="mt-10 space-y-10">
        {vault.map((bank) => (
          <Section
            key={bank.id}
            title={bank.name}
            mark="ink"
            hint={bank.items.length > 1 ? `${bank.items.length} contas` : undefined}
          >
            <div>
              {bank.items.map((item) => (
                <ItemBlock key={item.id} bankId={bank.id} item={item} />
              ))}
            </div>
          </Section>
        ))}
      </div>

      {vault.length === 0 ? (
        <p className="mt-8 flex items-start gap-2 text-sm text-ink/45">
          <Mark />
          Sem bancos no cofre.
        </p>
      ) : null}
    </div>
  );
}
