import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  canEditPartyOpening,
  custodyInAccount,
  custodyLiquidity,
  liquidityByEntity,
  liquidityOf,
  ownLiquidityOf,
  partiesSum,
  partyOf,
  personalOwnLiquidity,
} from "../domain/engine";
import {
  ACCOUNT_KINDS,
  accountCurrency,
  accountMeta,
  currencyLabel,
  isBaseCurrency,
  SUGGESTED_APPS,
  SUGGESTED_CURRENCIES,
} from "../domain/accounts";
import { formatDatePt, parseKzInput } from "../domain/money";
import { useStore } from "../domain/store";
import type { AccountKind, AppState, LiquidityAccount, OwnershipClass, Party } from "../domain/types";
import { Money } from "../ui/Money";
import { MoveForm } from "../ui/MoveForm";
import { Mark, PageHeader, Section, Stat, TotalRow } from "../ui/Page";
import { PagedList } from "../ui/Pager";
import { Select } from "../ui/Select";

const OWN_LABEL: Record<OwnershipClass, string> = {
  own: "próprio",
  custody: "custódia",
  company: "empresa",
};

export function Contas() {
  const {
    state,
    ready,
    setParty,
    reconcileAccountBalance,
    payParty,
    collectParty,
    addParty,
    removeParty,
    addAccount,
    removeAccount,
  } = useStore();
  const [extractErr, setExtractErr] = useState<Record<string, string>>({});

  // Uma vez: arquiva dívidas / a receber / custódias já a 0 que ficaram na lista.
  const cleanedSettled = useRef(false);
  useEffect(() => {
    if (!ready || cleanedSettled.current) return;
    cleanedSettled.current = true;
    for (const p of state.parties) {
      if (p.role === "owner_current" || p.unknown) continue;
      if (partyOf(state, p.id) <= 0.001) removeParty(p.id);
    }
  }, [ready, state, removeParty]);

  const isOpenParty = (p: (typeof state.parties)[number]) =>
    Boolean(p.unknown) || partyOf(state, p.id) > 0.001;
  const receber = state.parties.filter(
    (p) => p.entityId === "pessoal" && p.side === "receber" && isOpenParty(p),
  );
  const dividaPropria = state.parties.filter(
    (p) =>
      p.entityId === "pessoal" &&
      p.side === "pagar" &&
      p.ownership !== "custody" &&
      isOpenParty(p),
  );
  const custodiaParties = state.parties.filter(
    (p) =>
      p.entityId === "pessoal" &&
      p.side === "pagar" &&
      p.ownership === "custody" &&
      isOpenParty(p),
  );
  const liq = liquidityByEntity(state, "pessoal");
  const teuTotal = personalOwnLiquidity(state);
  const sumReceber = partiesSum(state, "pessoal", "receber");
  const sumPagarOwn = partiesSum(state, "pessoal", "pagar", "own");
  const custodia = custodyLiquidity(state);
  const personalAccounts = state.accounts.filter((a) => a.entityId === "pessoal");
  const [accountId, setAccountId] = useState(personalAccounts[0]?.id ?? "bai");
  const cashNaConta = liquidityOf(state, accountId);
  const teuNaConta = ownLiquidityOf(state, accountId);
  const custodiaNaConta = custodyInAccount(state, accountId);

  return (
    <div className="page">
      <PageHeader title="Contas pessoais" mark="pine">
        O saldo do banco mistura o teu dinheiro com custódia. Em cada conta vês separado: total ·
        custódia · teu. Devolver custódia só reduz a fatia de terceiros — o «teu» mantém-se.
      </PageHeader>
      <dl className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        <Stat label="Teu" n={teuTotal} mark="pine" note="Próprio, sem custódia." />
        <Stat label="A receber" n={sumReceber} mark="pine" tone="in" />
        <Stat
          label="Dívida própria"
          n={sumPagarOwn}
          mark="rust"
          tone={sumPagarOwn > 0.001 ? "out" : undefined}
        />
        <Stat label="Custódia" n={custodia} mark="soft" note="De terceiros — não gastes." />
      </dl>
      <div className="mt-8">
        <MoveForm defaultEntity="pessoal" />
      </div>

      <Section
        title="Liquidez"
        mark="pine"
        hint={`Bruto ${liq.toLocaleString("pt-PT")} Kz · custódia ${custodia.toLocaleString("pt-PT")} Kz (não é teu). Em «Saldo no extracto» escreve o que o banco mostra: o painel calcula a diferença.`}
      >
        <div className="liq-head">
          <span>Conta</span>
          <span>Total</span>
          <span>Custódia</span>
          <span>Teu</span>
        </div>
        <ul>
          {personalAccounts.map((a) => {
            const total = liquidityOf(state, a.id);
            const cust = custodyInAccount(state, a.id);
            const own = ownLiquidityOf(state, a.id);
            const over = cust > total + 0.001;
            /** Desativado só quando o teu é menor que a custódia nesta conta. */
            const openingLocked = own < cust;
            return (
              <li key={a.id} className={`liq-item ${over ? "rail-bad" : ""}`}>
                <div className="liq-row">
                  <span className="liq-name">
                    {a.name}
                    <span className="mt-0.5 block text-[0.75rem] font-normal text-ink/60">{accountMeta(a)}</span>
                    {over ? <span className="badge-atrasado ml-2 align-middle">Custódia a mais</span> : null}
                  </span>
                  <span className="liq-cell" data-label="Total">
                    <Money n={total} currency={accountCurrency(a)} />
                  </span>
                  <span className="liq-cell" data-label="Custódia">
                    <Money n={cust} tone="mute" currency={accountCurrency(a)} />
                  </span>
                  <span className="liq-cell" data-label="Teu">
                    <Money n={own} tone={own > 0 ? "plain" : "mute"} currency={accountCurrency(a)} />
                  </span>
                </div>
                <label className="mt-2 flex max-w-xs flex-col gap-1 sm:mt-1.5">
                  <span className="shrink-0 text-[0.8rem] font-medium text-ink/60">
                    Saldo no extracto ({currencyLabel(accountCurrency(a))})
                  </span>
                  <input
                    key={`${a.id}-extract-${total}`}
                    className="field num m-0 min-w-0 flex-1 py-1 text-right text-sm disabled:cursor-not-allowed disabled:opacity-40"
                    defaultValue={total}
                    disabled={openingLocked}
                    title={
                      openingLocked
                        ? "Bloqueado: o teu valor nesta conta é menor que a custódia."
                        : "Com movimentos, cria um ajuste auditado. Sem movimentos, define o opening."
                    }
                    onBlur={(e) => {
                      if (openingLocked) return;
                      const target = parseKzInput(e.target.value);
                      if (target == null) {
                        setExtractErr((prev) => ({
                          ...prev,
                          [a.id]: "Valor inválido.",
                        }));
                        return;
                      }
                      const r = reconcileAccountBalance(a.id, target);
                      if (!r.ok) {
                        setExtractErr((prev) => ({
                          ...prev,
                          [a.id]: r.reason,
                        }));
                        return;
                      }
                      setExtractErr((prev) => {
                        const next = { ...prev };
                        delete next[a.id];
                        return next;
                      });
                    }}
                  />
                </label>
                {extractErr[a.id] ? (
                  <p className="mt-1 text-[0.82rem] text-rust">{extractErr[a.id]}</p>
                ) : null}
                {over ? (
                  <p className="mt-1 text-[0.82rem] text-rust">
                    Custódia atribuída a esta conta &gt; saldo — diz onde está cada um em baixo.
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
        <AddAccountForm
          onAdd={(draft) => addAccount({ ...draft, entityId: "pessoal" })}
          onRemove={removeAccount}
          removable={personalAccounts.filter((a) => a.id.startsWith("acc_"))}
        />
        <TotalRow label="Teu (próprio)" mark="pine">
          <Money n={teuTotal} />
        </TotalRow>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink/70">
          <span>
            Custódia: <Money n={custodia} tone="mute" />
          </span>
          <span>
            Bruto nos bancos: <Money n={liq} tone="mute" />
          </span>
          {foreignTotals(state, personalAccounts).map((row) => (
            <span key={row.currency}>
              {row.currency}: <Money n={row.total} tone="mute" currency={row.currency} />
            </span>
          ))}
        </p>
      </Section>

      <div className="mt-8 max-w-sm">
        <label className="field-label">
          Conta de caixa (pagar / receber)
          <Select
            value={accountId}
            onChange={setAccountId}
            options={personalAccounts.filter(isBaseCurrency).map((a) => ({
              value: a.id,
              label: `${a.name} · teu ${ownLiquidityOf(state, a.id).toLocaleString("pt-PT")}`,
            }))}
          />
        </label>
        <p className="mt-2 text-xs leading-relaxed text-ink/70">
          Nesta conta: total <Money n={cashNaConta} tone="mute" currency={accountCurrency(state.accounts.find((a) => a.id === accountId))} /> · custódia{" "}
          <Money n={custodiaNaConta} tone="mute" /> · teu <Money n={teuNaConta} tone="mute" />.
          Dívida própria sai do «teu». Custódia devolve-se na conta onde está marcada.
        </p>
      </div>

      <div className="mt-14 grid gap-14 md:grid-cols-2 md:items-stretch md:gap-16">
        <div className="flex flex-col">
          <div className="section-head">
            <Mark tone="pine" />
            <h2 className="section-title">A receber</h2>
            <span className="sep-line ml-2 hidden flex-1 sm:block" />
          </div>
          <AddPartyForm side="receber" onAdd={(draft) => addParty(draft)} />
          <PagedList className="mt-4 space-y-0" label="Páginas a receber">
            {receber.map((p) => (
              <PartyRow
                key={p.id}
                party={p}
                value={partyOf(state, p.id)}
                canEditOpening={canEditPartyOpening(state, p.id)}
                onSetOpening={(n) => setParty(p.id, { opening: n, unknown: n === 0 ? p.unknown : false })}
                onAction={(amount) => collectParty({ partyId: p.id, accountId, amount })}
                actionLabel="Receber"
                onRemove={() => removeParty(p.id)}
              />
            ))}
          </PagedList>
          <TotalRow label="Total" mark="pine" className="mt-auto">
            <Money n={sumReceber} tone="in" />
          </TotalRow>
        </div>
        <div className="flex flex-col">
          <div className="section-head">
            <Mark tone="rust" />
            <h2 id="divida" className="section-title scroll-mt-8">Dívida própria</h2>
            <span className="sep-line ml-2 hidden flex-1 sm:block" />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink/70">
            O que <em>tu</em> deves. Sai do «teu» da conta seleccionada.
          </p>
          <AddPartyForm side="pagar" onAdd={(draft) => addParty(draft)} />
          <PagedList className="mt-4 space-y-0" label="Páginas da dívida">
            {dividaPropria.map((p) => (
              <PartyRow
                key={p.id}
                party={p}
                value={partyOf(state, p.id)}
                canEditOpening={canEditPartyOpening(state, p.id)}
                onSetOpening={(n) => setParty(p.id, { opening: n, unknown: n === 0 ? p.unknown : false })}
                onAction={(amount) => payParty({ partyId: p.id, accountId, amount })}
                actionLabel="Pagar"
                onRemove={() => removeParty(p.id)}
              />
            ))}
          </PagedList>
          <TotalRow label="Total dívida própria" mark="rust" className="mt-auto">
            <Money n={sumPagarOwn} tone="out" />
          </TotalRow>
        </div>
      </div>

      <Section
        id="custodia"
        title="Custódia (terceiros)"
        mark="soft"
        className="mt-14"
        hint="Marca em que conta está o dinheiro deles. «Devolver» sai dessa conta e o teu saldo próprio nessa conta não muda."
      >
        <AddPartyForm
          side="pagar"
          accounts={personalAccounts.filter(isBaseCurrency).map((a) => ({ id: a.id, name: a.name }))}
          onAdd={(draft) => addParty({ ...draft, ownership: "custody" })}
          forceCustody
        />
        <PagedList className="mt-4 space-y-0" label="Páginas da custódia">
          {custodiaParties.map((p) => {
            const held = p.heldInAccountId ?? accountId;
            return (
              <PartyRow
                key={p.id}
                party={p}
                value={partyOf(state, p.id)}
                canEditOpening={canEditPartyOpening(state, p.id)}
                onSetOpening={(n) => setParty(p.id, { opening: n, unknown: n === 0 ? p.unknown : false })}
                onAction={(amount) =>
                  payParty({
                    partyId: p.id,
                    accountId: held,
                    amount,
                  })
                }
                actionLabel="Devolver"
                actionHint={
                  p.heldInAccountId
                    ? `Sai de «${personalAccounts.find((a) => a.id === p.heldInAccountId)?.name ?? p.heldInAccountId}». O «teu» nessa conta mantém-se.`
                    : "Escolhe primeiro a conta onde está este dinheiro."
                }
                accounts={personalAccounts.filter(isBaseCurrency).map((a) => ({ id: a.id, name: a.name }))}
                onSetHeldAccount={(id) => setParty(p.id, { heldInAccountId: id || undefined })}
                onRemove={() => removeParty(p.id)}
              />
            );
          })}
        </PagedList>
        {custodiaParties.length === 0 ? (
          <p className="mt-4 text-sm text-ink/65">Sem custódia registada.</p>
        ) : null}
        <TotalRow label="Total custódia" mark="soft" className="mt-6">
          <Money n={custodia} tone="mute" />
        </TotalRow>
      </Section>

      {state.settledParties?.length ? (
        <Section title="Saldadas" mark="pine" className="mt-14" hint="Já não contam para nenhum total.">
          <PagedList className="space-y-0" label="Páginas das saldadas">
            {state.settledParties.map((x) => (
              <li
                key={x.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-ink/[0.07] py-3 text-sm"
              >
                <span className="min-w-0">
                  {x.party.name}
                  <span className="ml-2 text-[0.8rem] text-ink/65">
                    {x.party.ownership === "custody"
                      ? "custódia devolvida"
                      : x.party.side === "receber"
                        ? "recebido"
                        : "dívida paga"}{" "}
                    · {formatDatePt(x.at)}
                  </span>
                </span>
                <Money n={x.paid} tone="mute" />
              </li>
            ))}
          </PagedList>
        </Section>
      ) : null}
    </div>
  );
}

function AddPartyForm({
  side,
  onAdd,
  allowCustody = false,
  forceCustody = false,
  accounts = [],
}: {
  side: "receber" | "pagar";
  onAdd: (p: Omit<Party, "id">) => { ok: boolean; reason?: string };
  allowCustody?: boolean;
  forceCustody?: boolean;
  accounts?: { id: string; name: string }[];
}) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [ownership, setOwnership] = useState<OwnershipClass>(forceCustody ? "custody" : "own");
  const [heldInAccountId, setHeldInAccountId] = useState(accounts[0]?.id ?? "");
  const [err, setErr] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    const opening = parseKzInput(amount) ?? 0;
    const r = onAdd({
      entityId: "pessoal",
      name,
      side,
      opening,
      ownership: forceCustody ? "custody" : allowCustody ? ownership : "own",
      unknown: opening === 0,
      heldInAccountId: forceCustody && heldInAccountId ? heldInAccountId : undefined,
    });
    if (!r.ok) {
      setErr(r.reason ?? "Não foi possível adicionar.");
      return;
    }
    setName("");
    setAmount("");
    setOwnership(forceCustody ? "custody" : "own");
    setErr("");
  }

  return (
    <form onSubmit={submit} className="mt-5 space-y-3 border border-ink/10 bg-wash/40 p-3">
      <p className="text-[0.8rem] font-medium text-ink/65">
        {forceCustody
          ? "Nova custódia (terceiros)"
          : side === "receber"
            ? "Nova pessoa que te deve"
            : "Nova dívida própria"}
      </p>
      <label className="field-label m-0">
        Nome
        <input
          className="field m-0 text-sm font-normal normal-case tracking-normal text-ink"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={forceCustody ? "ex. Lenu" : side === "receber" ? "ex. João" : "ex. Tuni"}
          required
        />
      </label>
      <div className={`grid gap-3 ${allowCustody && !forceCustody ? "grid-cols-2" : forceCustody ? "grid-cols-2" : ""}`}>
        <label className="field-label m-0">
          Valor (Kz)
          <input
            className="field num m-0 text-sm"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
          />
        </label>
        {forceCustody && accounts.length ? (
          <label className="field-label m-0">
            Está em
            <Select
              value={heldInAccountId}
              onChange={setHeldInAccountId}
              options={accounts.map((a) => ({ value: a.id, label: a.name }))}
            />
          </label>
        ) : null}
        {allowCustody && !forceCustody ? (
          <label className="field-label m-0">
            Tipo
            <Select
              value={ownership}
              onChange={setOwnership}
              options={[
                { value: "own", label: "Dívida própria" },
                { value: "custody", label: "Custódia (terceiros)" },
              ]}
            />
          </label>
        ) : null}
      </div>
      {err ? <p className="text-xs text-rust">{err}</p> : null}
      <button type="submit" className="btn-ghost py-1.5 text-sm">
        Adicionar
      </button>
    </form>
  );
}

function PartyRow({
  party,
  value,
  canEditOpening,
  onSetOpening,
  onAction,
  actionLabel,
  actionHint,
  accounts,
  onSetHeldAccount,
  onRemove,
}: {
  party: Party;
  value: number;
  canEditOpening: boolean;
  onSetOpening: (n: number) => void;
  onAction: (amount: number) => { ok: boolean; reason?: string };
  actionLabel: string;
  actionHint?: string;
  accounts?: { id: string; name: string }[];
  onSetHeldAccount?: (accountId: string) => void;
  onRemove: () => { ok: boolean; reason?: string };
}) {
  const [payRaw, setPayRaw] = useState("");
  const [err, setErr] = useState("");

  function runPay() {
    const n = parseKzInput(payRaw) ?? Number.NaN;
    if (!n || n <= 0) {
      setErr("Valor inválido.");
      return;
    }
    if (party.ownership === "custody" && !party.heldInAccountId) {
      setErr("Indica em que conta está este dinheiro.");
      return;
    }
    const r = onAction(n);
    if (!r.ok) {
      setErr(r.reason ?? "Falhou.");
      return;
    }
    setPayRaw("");
    setErr("");
  }

  function runRemove() {
    const r = onRemove();
    if (!r.ok) setErr(r.reason ?? "Não removeu.");
    else setErr("");
  }

  const missingHeld =
    party.ownership === "custody" && value > 0.001 && !party.heldInAccountId;
  const pendingConfirm = Boolean(party.unknown && value === 0);

  return (
    <li
      className={`border-b border-ink/[0.07] py-3.5 sm:py-3 ${
        missingHeld ? "rail-bad" : pendingConfirm ? "rail-warn" : ""
      }`}
    >
      <div className="flex flex-col gap-1.5 sm:grid sm:grid-cols-[minmax(0,1fr)_8.5rem] sm:items-baseline sm:gap-x-4">
        <div className="min-w-0">
          <p className="truncate text-sm text-ink/80">
            {party.name}
            <span className="ml-2 text-[0.8rem] text-ink/65">
              {OWN_LABEL[party.ownership]}
            </span>
            {pendingConfirm ? <span className="badge-aviso ml-2 align-middle">Confirmar</span> : null}
            {missingHeld ? (
              <span className="badge-atrasado ml-2 align-middle">Sem conta</span>
            ) : null}
          </p>
        </div>
        <div className="sm:text-right">
          <Money n={value} />
          {value <= 0.001 && !party.unknown ? (
            <p className="mt-0.5 text-[0.8rem] text-pine">Quitado</p>
          ) : null}
          {canEditOpening ? (
            <input
              className="field num m-0 mt-1 w-full max-w-[8.5rem] py-1 text-right text-sm sm:max-w-none"
              defaultValue={party.opening || ""}
              placeholder="opening"
              onBlur={(e) => onSetOpening(parseKzInput(e.target.value) ?? 0)}
            />
          ) : null}
        </div>
      </div>
      {onSetHeldAccount && accounts?.length ? (
        <label className="mt-2 block max-w-xs field-label">
          Está em
          <Select
            value={party.heldInAccountId ?? ""}
            onChange={onSetHeldAccount}
            placeholder="Escolher conta…"
            options={[
              { value: "", label: "—" },
              ...accounts.map((a) => ({ value: a.id, label: a.name })),
            ]}
          />
        </label>
      ) : null}
      {value > 0 ? (
        <div className="mt-2">
          {actionHint ? <p className="mb-1.5 text-[0.82rem] text-ink/65">{actionHint}</p> : null}
          <div className="flex flex-wrap items-end gap-2">
            <input
              className="field num m-0 w-full max-w-[9rem] flex-1 py-2 text-base sm:w-28 sm:flex-none sm:py-1 sm:text-sm"
              inputMode="decimal"
              placeholder="Valor"
              value={payRaw}
              onChange={(e) => setPayRaw(e.target.value)}
            />
            <button
              type="button"
              className="btn-ghost !min-h-11 flex-1 sm:!min-h-0 sm:flex-none sm:py-1 sm:text-sm"
              onClick={runPay}
            >
              {actionLabel}
            </button>
            <button
              type="button"
              className="btn-ghost !min-h-11 flex-1 sm:!min-h-0 sm:flex-none sm:py-1 sm:text-sm"
              onClick={() => {
                setPayRaw(String(Math.round(value)));
                setErr("");
                if (party.ownership === "custody" && !party.heldInAccountId) {
                  setErr("Indica em que conta está este dinheiro.");
                  return;
                }
                const r = onAction(value);
                if (!r.ok) {
                  setErr(r.reason ?? "Falhou.");
                  return;
                }
                setPayRaw("");
                setErr("");
              }}
            >
              {actionLabel} saldo
            </button>
            <button
              type="button"
              className="min-h-11 px-2 text-xs text-ink/65 hover:text-rust sm:min-h-0"
              onClick={runRemove}
            >
              Remover
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2">
          <p className="mb-1.5 text-[0.82rem] text-ink/65">
            Saldo a zero. O histórico de movimentos mantém-se no Registo.
          </p>
          <button
            type="button"
            className="min-h-10 text-xs text-ink/70 hover:text-rust sm:min-h-0"
            onClick={runRemove}
          >
            Arquivar
          </button>
        </div>
      )}
      {err ? <p className="mt-1 text-xs text-rust">{err}</p> : null}
    </li>
  );
}

function foreignTotals(state: AppState, accounts: LiquidityAccount[]) {
  const map = new Map<string, number>();
  for (const a of accounts) {
    if (isBaseCurrency(a)) continue;
    const code = accountCurrency(a);
    map.set(code, (map.get(code) ?? 0) + liquidityOf(state, a.id));
  }
  return [...map.entries()].map(([currency, total]) => ({ currency, total }));
}

function AddAccountForm({
  onAdd,
  onRemove,
  removable,
}: {
  onAdd: (draft: {
    name: string;
    kind: AccountKind;
    currency: string;
    app?: string;
    opening: number;
  }) => { ok: true; id: string } | { ok: false; reason: string };
  onRemove: (id: string) => { ok: true } | { ok: false; reason: string };
  removable: LiquidityAccount[];
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AccountKind>("aplicativo");
  const [app, setApp] = useState("");
  const [currency, setCurrency] = useState("AOA");
  const [otherCurrency, setOtherCurrency] = useState("");
  const [opening, setOpening] = useState("");
  const [err, setErr] = useState("");
  const needsApp = kind === "aplicativo" || kind === "cartao";

  function reset() {
    setName("");
    setKind("aplicativo");
    setApp("");
    setCurrency("AOA");
    setOtherCurrency("");
    setOpening("");
    setErr("");
    setOpen(false);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const code = currency === "outra" ? otherCurrency : currency;
    const saldo = opening.trim() ? parseKzInput(opening) : 0;
    if (saldo == null) {
      setErr("Saldo inicial inválido.");
      return;
    }
    const result = onAdd({
      name,
      kind,
      currency: code,
      app: needsApp ? app : app || undefined,
      opening: saldo,
    });
    if (!result.ok) {
      setErr(result.reason);
      return;
    }
    reset();
  }

  return (
    <div className="mt-6">
      {!open ? (
        <button type="button" className="btn-solid" onClick={() => setOpen(true)}>
          Adicionar conta
        </button>
      ) : (
        <form className="panel max-w-xl space-y-3" onSubmit={submit}>
          <p className="font-display text-lg tracking-tight">Nova conta</p>
          <p className="text-sm text-ink/70">
            Banco, cartão ou aplicativo — VISA, Airtm, PayPal, PayPay — e a moeda em que o saldo está.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="field-label m-0">
              Nome
              <input className="field m-0" value={name} onChange={(e) => setName(e.target.value)} placeholder="Airtm" />
            </label>
            <label className="field-label m-0">
              Onde está
              <Select
                value={kind}
                onChange={(v) => setKind(v as AccountKind)}
                options={ACCOUNT_KINDS.map((k) => ({ value: k.id, label: k.label }))}
              />
            </label>
            <label className="field-label m-0">
              Aplicativo ou cartão
              <input
                className="field m-0"
                list="conta-apps"
                value={app}
                onChange={(e) => setApp(e.target.value)}
                placeholder={needsApp ? "Airtm, VISA, PayPay…" : "Opcional"}
              />
              <datalist id="conta-apps">
                {SUGGESTED_APPS.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </label>
            <label className="field-label m-0">
              Moeda
              <Select
                value={currency}
                onChange={setCurrency}
                options={[
                  ...SUGGESTED_CURRENCIES.map((c) => ({ value: c.id, label: c.label })),
                  { value: "outra", label: "Outra" },
                ]}
              />
            </label>
            {currency === "outra" ? (
              <label className="field-label m-0">
                Código da moeda
                <input
                  className="field m-0 uppercase"
                  value={otherCurrency}
                  onChange={(e) => setOtherCurrency(e.target.value)}
                  placeholder="GBP"
                  maxLength={3}
                />
              </label>
            ) : null}
            <label className="field-label m-0">
              Saldo inicial
              <input
                className="field num m-0"
                value={opening}
                onChange={(e) => setOpening(e.target.value)}
                inputMode="decimal"
                placeholder="0"
              />
            </label>
          </div>
          {err ? <p className="text-sm text-rust">{err}</p> : null}
          <div className="flex gap-2">
            <button type="submit" className="btn-solid">
              Guardar conta
            </button>
            <button type="button" className="btn-ghost" onClick={reset}>
              Cancelar
            </button>
          </div>
        </form>
      )}
      {removable.length > 0 ? (
        <ul className="mt-3 space-y-1">
          {removable.map((a) => (
            <li key={a.id} className="flex items-center gap-3 text-sm text-ink/75">
              <span>{a.name}</span>
              <button
                type="button"
                className="text-ink/60 hover:text-rust"
                onClick={() => {
                  const r = onRemove(a.id);
                  if (!r.ok) setErr(r.reason);
                }}
              >
                Remover
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
