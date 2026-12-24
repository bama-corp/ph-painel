import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  CUSTOM_BUDGET_METHOD_ID,
  SPLIT_METHODS,
  splitMethodById,
} from "../domain/definicaoRules";
import {
  allocatablePersonal,
  budgetBucketGap,
  envelopeOf,
  envelopeSpentMes,
  envelopesTotal,
  monthlyEquivalent,
  personalOwnLiquidity,
  plannedIncomeTotal,
  rulesOk,
  splitSalary,
} from "../domain/engine";
import { entityShort, visibleCompanies } from "../domain/labels";
import { kz, monthLabel, parseKzInput, roundKz } from "../domain/money";
import { useProjects } from "../domain/projectsStore";
import { useStore } from "../domain/store";
import type {
  AppState,
  BudgetBucket,
  BudgetRules,
  CompanyEntityId,
  IncomeFrequency,
  IncomeOrigin,
  IncomeReceiptMode,
} from "../domain/types";
import { KzInput, Money } from "../ui/Money";
import { Mark, PageHeader, Section, TotalRow } from "../ui/Page";
import { PagedList } from "../ui/Pager";
import { Select, type SelectOption } from "../ui/Select";

const FREQ_OPTIONS: { value: IncomeFrequency; label: string }[] = [
  { value: "mensal", label: "Mensal" },
  { value: "semanal", label: "Semanal" },
  { value: "quinzenal", label: "Quinzenal" },
  { value: "trimestral", label: "Trimestral" },
  { value: "anual", label: "Anual" },
  { value: "unica", label: "Única" },
  { value: "variavel", label: "Variável" },
];

const ORIGIN_OPTIONS: { value: IncomeOrigin; label: string }[] = [
  { value: "pessoal", label: "Pessoal" },
  { value: "empresa", label: "Empresa" },
];

const RECEIPT_OPTIONS: { value: IncomeReceiptMode; label: string }[] = [
  { value: "fixo", label: "Fixo" },
  { value: "por_cliente", label: "Por cliente" },
];

const PAYMENT_OPTIONS = [
  { value: "Transferência", label: "Transferência" },
  { value: "Cash", label: "Cash" },
  { value: "Multibanco", label: "Multibanco" },
  { value: "Depósito", label: "Depósito" },
  { value: "Outro", label: "Outro" },
];


const RULE_KEYS = [
  ["obrigacoes", "Obrigações"],
  ["reserva", "Reserva"],
  ["investimento", "Investimento"],
  ["despesas", "Despesas"],
  ["lazer", "Lazer"],
] as const;

const BUCKET_HINTS: Record<BudgetBucket, string> = {
  obrigacoes: "ex. renda, condomínio, luz, água, internet, escola, seguros, dívida fixa",
  despesas: "ex. alimentação, transporte, farmácia, casa",
  lazer: "ex. saída, streaming, hobbies",
  reserva: "ex. meta emergência (parcela mensal)",
  investimento: "ex. aporte empresas, bolsa, formação",
};

type ErrZone = "sources" | "rules" | "lines" | "entry" | "bolsos" | "";

/** Cada % × renda, mesmo quando a soma ainda não é 100. */
function sliceByPct(amount: number, rules: BudgetRules) {
  return {
    obrigacoes: roundKz((amount * rules.obrigacoes) / 100),
    reserva: roundKz((amount * rules.reserva) / 100),
    investimento: roundKz((amount * rules.investimento) / 100),
    despesas: roundKz((amount * rules.despesas) / 100),
    lazer: roundKz((amount * rules.lazer) / 100),
  };
}

function rulesEqual(a: BudgetRules, b: BudgetRules) {
  return (
    a.obrigacoes === b.obrigacoes &&
    a.reserva === b.reserva &&
    a.investimento === b.investimento &&
    a.despesas === b.despesas &&
    a.lazer === b.lazer
  );
}

/** Percentagens escritas e ainda não guardadas: sobrevivem a mudar de página. */
const DRAFT_KEY = "ph-orcamento-rascunho-v1";

function readDraft(rules: BudgetRules): BudgetRules {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null") as BudgetRules | null;
    return d && RULE_KEYS.every(([k]) => typeof d[k] === "number") ? d : rules;
  } catch {
    return rules;
  }
}

function pickOpenBucket(state: AppState, rules: BudgetRules): BudgetBucket {
  for (const [bucket] of RULE_KEYS) {
    const g = budgetBucketGap(state, bucket, rules);
    if (g.hasLines && g.gap > 1) return bucket;
  }
  const empty = RULE_KEYS.find(([b]) => !budgetBucketGap(state, b, rules).hasLines);
  return empty?.[0] ?? "obrigacoes";
}

export function Orcamento() {
  const {
    state,
    setRules,
    setBudgetMethod,
    allocate,
    deallocate,
    deallocateAll,
    distributeEntry,
    addIncomeSource,
    setIncomeSource,
    removeIncomeSource,
    addBudgetLine,
    setBudgetLine,
    removeBudgetLine,
  } = useStore();
  const companyOptions = useMemo(
    () =>
      visibleCompanies(state).map((id) => ({
        value: id,
        label: entityShort(id, state),
      })),
    [state],
  );
  const [draft, setDraft] = useState<BudgetRules>(() => readDraft(state.rules));
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [entryRaw, setEntryRaw] = useState("");
  const [err, setErr] = useState("");
  const [errZone, setErrZone] = useState<ErrZone>("");
  const [newName, setNewName] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newFrequency, setNewFrequency] = useState<IncomeFrequency>("mensal");
  const [newOrigin, setNewOrigin] = useState<IncomeOrigin>("pessoal");
  const [newCompanyId, setNewCompanyId] = useState<CompanyEntityId>("cw");
  const [newReceiptMode, setNewReceiptMode] = useState<IncomeReceiptMode>("fixo");
  const [newPaymentMethod, setNewPaymentMethod] = useState("Transferência");
  const [newClientId, setNewClientId] = useState("");
  const [newClientLabel, setNewClientLabel] = useState("");
  const [lineDrafts, setLineDrafts] = useState<
    Record<BudgetBucket, { name: string; amount: string; projectId: string }>
  >(() => emptyLineDrafts());
  const [openBucket, setOpenBucket] = useState<BudgetBucket>(() =>
    pickOpenBucket(state, state.rules),
  );
  const { projects } = useProjects();
  const projectOptions: SelectOption<string>[] = useMemo(
    () => [
      { value: "", label: "— Sem projecto", tone: "soft" },
      ...projects
        .filter((p) => p.status !== "fechado")
        .map((p) => ({
          value: p.id,
          label: p.name,
          tone: "copper" as const,
        })),
    ],
    [projects],
  );

  // Só larga o rascunho quando as regras guardadas mudam mesmo (outro método, outro aparelho).
  const savedRules = useRef(state.rules);
  useEffect(() => {
    if (rulesEqual(savedRules.current, state.rules)) return;
    savedRules.current = state.rules;
    setDraft(state.rules);
  }, [state.rules]);

  useEffect(() => {
    setOpenBucket(pickOpenBucket(state, state.rules));
    // não resetar ao editar linhas — só ao mudar método
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.budgetMethodId]);

  const ownLiq = personalOwnLiquidity(state);
  const nosBolsos = envelopesTotal(state);
  const u = allocatablePersonal(state);
  const planned = plannedIncomeTotal(state);
  const draftDirty = !rulesEqual(draft, state.rules);
  useEffect(() => {
    if (draftDirty) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else localStorage.removeItem(DRAFT_KEY);
  }, [draft, draftDirty]);
  /** Tecto e Kz seguem o que está escrito, mesmo antes da soma fechar em 100. */
  const ceilingRules = draft;
  const split = rulesOk(draft) ? splitSalary(planned, draft) : sliceByPct(planned, draft);
  const entryPreview = parseKzInput(entryRaw) ?? 0;
  const entrySplit = entryPreview > 0 && rulesOk(state.rules) ? splitSalary(entryPreview, state.rules) : null;
  const ok = rulesOk(draft);
  const sumPct =
    draft.obrigacoes + draft.reserva + draft.investimento + draft.despesas + draft.lazer;
  const sources = state.incomeSources ?? [];
  const methodId = state.budgetMethodId ?? CUSTOM_BUDGET_METHOD_ID;
  const methodLabel =
    methodId === CUSTOM_BUDGET_METHOD_ID
      ? "Personalizado"
      : (splitMethodById(methodId)?.name ?? methodId);

  const bucketSummaries = useMemo(
    () =>
      RULE_KEYS.map(([bucket, label]) => ({
        bucket,
        label,
        gap: budgetBucketGap(state, bucket, ceilingRules),
        lines: (state.budgetLines ?? []).filter((l) => l.bucket === bucket),
      })),
    [state, ceilingRules],
  );

  function showErr(zone: ErrZone, reason: string) {
    setErrZone(zone);
    setErr(reason);
  }

  function clearErr() {
    setErr("");
    setErrZone("");
  }

  function onDistributeEntry() {
    const n = parseKzInput(entryRaw);
    if (n == null || n <= 0) {
      showErr("entry", "Indica o valor da entrada. Ex.: 300.000 ou 300000.");
      return;
    }
    const r = distributeEntry(n);
    if (!r.ok) {
      showErr("entry", r.reason);
      return;
    }
    setEntryRaw("");
    clearErr();
  }

  function meterBolso(envelopeId: string) {
    const n = parseKzInput(amounts[envelopeId] ?? "");
    if (n == null || n <= 0) {
      showErr("bolsos", "Indica um valor positivo para meter no bolso. Ex.: 50.000.");
      return;
    }
    const r = allocate([{ envelopeId, amount: roundKz(n) }]);
    if (!r.ok) {
      showErr("bolsos", r.reason);
      return;
    }
    setAmounts((a) => ({ ...a, [envelopeId]: "" }));
    clearErr();
  }

  function tirarBolso(envelopeId: string) {
    const n = parseKzInput(amounts[envelopeId] ?? "");
    if (n == null || n <= 0) {
      showErr("bolsos", "Indica um valor positivo para tirar do bolso. Ex.: 50.000.");
      return;
    }
    const r = deallocate([{ envelopeId, amount: roundKz(n) }]);
    if (!r.ok) {
      showErr("bolsos", r.reason);
      return;
    }
    setAmounts((a) => ({ ...a, [envelopeId]: "" }));
    clearErr();
  }

  function tirarTudo() {
    const r = deallocateAll();
    if (!r.ok) {
      showErr("bolsos", r.reason);
      return;
    }
    clearErr();
  }

  function onAddSource() {
    const n = parseKzInput(newAmount) ?? Number.NaN;
    const clientId =
      newReceiptMode === "por_cliente"
        ? newOrigin === "empresa" && newCompanyId === "rove"
          ? newClientId || undefined
          : newClientLabel.trim() || undefined
        : undefined;
    const r = addIncomeSource({
      name: newName,
      amount: n,
      active: true,
      frequency: newFrequency,
      origin: newOrigin,
      companyId: newOrigin === "empresa" ? newCompanyId : undefined,
      receiptMode: newReceiptMode,
      paymentMethod: newReceiptMode === "fixo" ? newPaymentMethod : undefined,
      clientId,
    });
    if (!r.ok) {
      showErr("sources", r.reason);
      return;
    }
    setNewName("");
    setNewAmount("");
    setNewFrequency("mensal");
    setNewOrigin("pessoal");
    setNewCompanyId("cw");
    setNewReceiptMode("fixo");
    setNewPaymentMethod("Transferência");
    setNewClientId("");
    setNewClientLabel("");
    clearErr();
  }

  const roveClientOptions = useMemo(
    () =>
      (state.roveClients ?? []).map((c) => ({
        value: c.id,
        label: `${c.name} · ${kz(c.price)}`,
      })),
    [state.roveClients],
  );

  function onAddLine(bucket: BudgetBucket) {
    const d = lineDrafts[bucket];
    const n = parseKzInput(d.amount) ?? 0;
    const r = addBudgetLine({
      bucket,
      name: d.name,
      amount: n,
      active: true,
      ...(d.projectId ? { projectId: d.projectId } : {}),
    });
    if (!r.ok) {
      showErr("lines", r.reason);
      return;
    }
    setLineDrafts((prev) => ({ ...prev, [bucket]: { name: "", amount: "", projectId: "" } }));
    clearErr();
  }

  const splitByKey: Record<(typeof RULE_KEYS)[number][0], number> = {
    obrigacoes: split.obrigacoes,
    reserva: split.reserva,
    investimento: split.investimento,
    despesas: split.despesas,
    lazer: split.lazer,
  };

  return (
    <div className="page">
      <PageHeader title="Orçamento pessoal" mark="pine">
        Quanto entra, como se divide e em que bolso fica. As regras estão em{" "}
        <Link to="/definicao" className="border-b border-ink/25 hover:border-ink">
          Definição
        </Link>
        . Custódia e empresas não contam aqui.
      </PageHeader>

      <dl className="mt-6 grid gap-3 sm:grid-cols-3 sm:gap-4">
        <Status k="Liquidez própria" n={ownLiq} mark="pine" note="Exclui custódia (Lenu, Eduardo, …)." />
        <Status k="Nos bolsos" n={nosBolsos} mark="soft" />
        <Status
          k="Alocável"
          n={u}
          mark={u > 1 ? "rust" : "pine"}
          note={u > 1 ? "Próprio sem bolso — Meter ou distribuir uma entrada." : "Tudo com função."}
          live={u > 1}
        />
      </dl>

      {draftDirty ? (
        <div
          role="status"
          className="sticky top-2 z-20 mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-ink px-4 py-2 text-sm text-paper shadow-lg"
        >
          <span>
            Percentagens por guardar{ok ? "" : ` · somam ${sumPct}%, têm de somar 100%`}. As contas
            ainda usam as antigas.
          </span>
          <span className="flex gap-4">
            <button
              type="button"
              className="min-h-10 underline underline-offset-4"
              onClick={() => setDraft(state.rules)}
            >
              Descartar
            </button>
            <button
              type="button"
              className="min-h-10 font-semibold underline underline-offset-4 disabled:opacity-50"
              disabled={!ok}
              onClick={() => {
                setRules(draft);
                clearErr();
              }}
            >
              Guardar
            </button>
          </span>
        </div>
      ) : null}

      <Section
        title="Resumo por bolso"
        mark="pine"
        hint="O que já listaste em cada um, face ao tecto do mês. Toca num para ver as linhas."
      >
        <ul className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
          {bucketSummaries.map(({ bucket, label, gap }) => {
            const over = gap.hasLines && gap.gap > 1;
            return (
              <li key={bucket}>
                <button
                  type="button"
                  className="w-full py-2.5 text-left hover:bg-wash"
                  onClick={() => {
                    setOpenBucket(bucket);
                    document
                      .getElementById("linhas-bolsos")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                >
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-medium text-ink">
                      {label} <span className="num font-normal text-ink/70">{ceilingRules[bucket]}%</span>
                    </span>
                    <span className={`num text-sm ${over ? "font-semibold text-rust" : "text-ink/75"}`}>
                      {gap.hasLines ? `${kz(gap.planned, 0)} de ${kz(gap.ceiling, 0)}` : `tecto ${kz(gap.ceiling, 0)}`}
                    </span>
                  </span>
                  <span className="mt-1.5 block">
                    <CeilingBar planned={gap.planned} ceiling={gap.ceiling} hasLines={gap.hasLines} />
                  </span>
                  <span className={`block text-[0.82rem] ${over ? "text-rust" : "text-ink/70"}`}>
                    {!gap.hasLines
                      ? "Sem linhas"
                      : over
                        ? `Passa ${kz(gap.gap, 0)}`
                        : gap.gap < -1
                          ? `Sobram ${kz(-gap.gap, 0)}`
                          : "No tecto"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Section>

      {/* 1 — Fontes */}
      <Section
        title="Fontes de renda"
        mark="pine"
        hint="Planeamento (não move dinheiro). Tectos das % usam o equivalente mensal das activas — frequência única não entra."
      >
        <ul className="space-y-0">
          {sources.map((src) => {
            const freq = src.frequency ?? "mensal";
            const origin = src.origin ?? "pessoal";
            const receipt = src.receiptMode ?? "fixo";
            const eq = monthlyEquivalent(src);
            const companyId = (src.companyId ?? "cw") as CompanyEntityId;
            return (
              <li
                key={src.id}
                className="space-y-3 border-b border-ink/[0.07] py-4 first:pt-0 last:border-0"
              >
                <div className="flex flex-wrap items-end gap-3">
                  <label className="field-label min-w-[10rem] flex-1">
                    Nome
                    <input
                      className="field text-sm font-normal normal-case tracking-normal text-ink"
                      value={src.name}
                      onChange={(e) => setIncomeSource(src.id, { name: e.target.value })}
                    />
                  </label>
                  <label className="field-label form-amount">
                    Valor / ocorrência
                    <KzInput
                      className="field num text-sm font-normal normal-case tracking-normal text-ink"
                      value={src.amount}
                      onValue={(n) => setIncomeSource(src.id, { amount: n })}
                    />
                  </label>
                  <label className="field-label w-[8.5rem]">
                    Frequência
                    <Select
                      value={freq}
                      onChange={(v) => setIncomeSource(src.id, { frequency: v })}
                      options={FREQ_OPTIONS}
                    />
                  </label>
                  <label className="flex items-center gap-2 pb-2 text-sm text-ink/75">
                    <input
                      type="checkbox"
                      checked={src.active}
                      onChange={(e) => setIncomeSource(src.id, { active: e.target.checked })}
                    />
                    Activa
                  </label>
                  <button
                    type="button"
                    className="btn-ghost py-1.5 text-sm"
                    onClick={() => {
                      const r = removeIncomeSource(src.id);
                      if (!r.ok) showErr("sources", r.reason);
                      else clearErr();
                    }}
                  >
                    Remover
                  </button>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="field-label w-[8.5rem]">
                    Origem
                    <Select
                      value={origin}
                      onChange={(v) => setIncomeSource(src.id, { origin: v })}
                      options={ORIGIN_OPTIONS}
                    />
                  </label>
                  {origin === "empresa" ? (
                    <label className="field-label w-[8.5rem]">
                      Empresa
                      <Select
                        value={companyId}
                        onChange={(v) => setIncomeSource(src.id, { companyId: v })}
                        options={companyOptions}
                      />
                    </label>
                  ) : null}
                  <label className="field-label w-[9rem]">
                    Recebimento
                    <Select
                      value={receipt}
                      onChange={(v) => setIncomeSource(src.id, { receiptMode: v })}
                      options={RECEIPT_OPTIONS}
                    />
                  </label>
                  {receipt === "fixo" ? (
                    <label className="field-label w-[10rem]">
                      Forma
                      <Select
                        value={src.paymentMethod || "Transferência"}
                        onChange={(v) => setIncomeSource(src.id, { paymentMethod: v })}
                        options={PAYMENT_OPTIONS}
                      />
                    </label>
                  ) : origin === "empresa" && companyId === "rove" ? (
                    <label className="field-label min-w-[12rem] flex-1">
                      Cliente Plural
                      <Select
                        value={src.clientId ?? ""}
                        onChange={(v) => {
                          const client = state.roveClients.find((c) => c.id === v);
                          setIncomeSource(src.id, {
                            clientId: v || undefined,
                            ...(client ? { amount: client.price } : {}),
                          });
                        }}
                        options={[
                          { value: "", label: "Escolher…" },
                          ...roveClientOptions,
                        ]}
                      />
                    </label>
                  ) : (
                    <label className="field-label min-w-[10rem] flex-1">
                      Cliente
                      <input
                        className="field text-sm font-normal normal-case tracking-normal text-ink"
                        placeholder="Nome do cliente"
                        value={src.clientId ?? ""}
                        onChange={(e) =>
                          setIncomeSource(src.id, { clientId: e.target.value || undefined })
                        }
                      />
                    </label>
                  )}
                  {freq !== "mensal" && freq !== "variavel" ? (
                    <p className="pb-2 text-xs text-ink/70">
                      ≈ <Money n={eq} tone="mute" /> / mês
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-4 space-y-3 border border-ink/10 p-4">
          <p className="text-[0.82rem] text-ink/65">Nova fonte</p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="field-label min-w-[10rem] flex-1">
              Nome
              <input
                className="field text-sm font-normal normal-case tracking-normal text-ink"
                placeholder="ex. Freelance / Pró-labore PDS"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </label>
            <label className="field-label form-amount">
              Valor / ocorrência
              <input
                className="field num text-sm font-normal normal-case tracking-normal text-ink"
                inputMode="decimal"
                placeholder="0"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
              />
            </label>
            <label className="field-label w-[8.5rem]">
              Frequência
              <Select value={newFrequency} onChange={setNewFrequency} options={FREQ_OPTIONS} />
            </label>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="field-label w-[8.5rem]">
              Origem
              <Select value={newOrigin} onChange={setNewOrigin} options={ORIGIN_OPTIONS} />
            </label>
            {newOrigin === "empresa" ? (
              <label className="field-label w-[8.5rem]">
                Empresa
                <Select value={newCompanyId} onChange={setNewCompanyId} options={companyOptions} />
              </label>
            ) : null}
            <label className="field-label w-[9rem]">
              Recebimento
              <Select value={newReceiptMode} onChange={setNewReceiptMode} options={RECEIPT_OPTIONS} />
            </label>
            {newReceiptMode === "fixo" ? (
              <label className="field-label w-[10rem]">
                Forma
                <Select
                  value={newPaymentMethod}
                  onChange={setNewPaymentMethod}
                  options={PAYMENT_OPTIONS}
                />
              </label>
            ) : newOrigin === "empresa" && newCompanyId === "rove" ? (
              <label className="field-label min-w-[12rem] flex-1">
                Cliente Plural
                <Select
                  value={newClientId}
                  onChange={(v) => {
                    setNewClientId(v);
                    const client = state.roveClients.find((c) => c.id === v);
                    if (client) setNewAmount(String(client.price));
                  }}
                  options={[{ value: "", label: "Escolher…" }, ...roveClientOptions]}
                />
              </label>
            ) : (
              <label className="field-label min-w-[10rem] flex-1">
                Cliente
                <input
                  className="field text-sm font-normal normal-case tracking-normal text-ink"
                  placeholder="Nome do cliente"
                  value={newClientLabel}
                  onChange={(e) => setNewClientLabel(e.target.value)}
                />
              </label>
            )}
            <button type="button" className="btn-ghost" onClick={onAddSource}>
              Adicionar
            </button>
          </div>
        </div>

        <TotalRow label="Renda planeada · equiv. mensal (activas)" mark="pine" className="mt-6">
          <Money n={planned} />
        </TotalRow>
        <ZoneErr show={errZone === "sources"} msg={err} />
      </Section>

      {/* 2 — Percentagens */}
      <Section
        title="Percentagens dos bolsos"
        mark="pine"
        hint={
          <>
            Método: <strong className="font-medium text-ink/70">{methodLabel}</strong>
            {" · "}
            <Link to="/definicao" className="border-b border-ink/25 hover:border-ink">
              ver métodos
            </Link>
            . Soma 100%. Guarda antes de distribuir.
          </>
        }
      >
        <div className="mb-5 flex flex-wrap gap-2">
          {SPLIT_METHODS.map((m) => (
            <button
              key={m.id}
              type="button"
              className={
                methodId === m.id
                  ? "btn-ghost border-ink/25 bg-wash/80 text-ink"
                  : "btn-ghost text-ink/70"
              }
              onClick={() => {
                const r = setBudgetMethod(m.id);
                if (!r.ok) showErr("rules", r.reason);
                else clearErr();
              }}
            >
              {m.name}
            </button>
          ))}
        </div>
        <div className="grid gap-5 sm:grid-cols-5">
          {RULE_KEYS.map(([k, label]) => (
            <label key={k} className="field-label">
              {label}
              <input
                type="number"
                min={0}
                max={100}
                className="field num text-base text-ink"
                value={draft[k]}
                onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })}
              />
              <span className="mt-1.5 block font-normal normal-case tracking-normal">
                <Money n={splitByKey[k]} tone="mute" />
              </span>
            </label>
          ))}
        </div>
        <p className={`mt-4 text-sm ${ok ? "text-pine" : "text-rust"}`}>
          Soma {sumPct}%{ok ? " — fechado." : " — tem de ser 100%."}
          {draftDirty && ok ? (
            <span className="text-ink/70"> · rascunho — guarda para activar na distribuição</span>
          ) : null}
        </p>
        <button
          type="button"
          disabled={!ok || !draftDirty}
          onClick={() => {
            setRules(draft);
            clearErr();
          }}
          className="btn-ghost mt-5"
        >
          Guardar regras
        </button>
        <ZoneErr show={errZone === "rules"} msg={err} />
      </Section>

      {/* 3 — Inventário (acordeão) */}
      <Section
        id="linhas-bolsos"
        title="O que entra em cada %"
        mark="pine"
        hint={
          draftDirty && ok
            ? "Tecto usa o rascunho das %. Guarda as regras para fixar. Uma categoria aberta de cada vez."
            : "Inventário do tecto — não move dinheiro. Uma categoria aberta de cada vez."
        }
      >
        <div className="divide-y divide-ink/10 border-y border-ink/10">
          {bucketSummaries.map(({ bucket, label, gap, lines }) => {
            const open = openBucket === bucket;
            const draftLine = lineDrafts[bucket];
            return (
              <div
                key={bucket}
                className={
                  gap.hasLines && gap.gap > 1
                    ? "rail-bad"
                    : open
                      ? "bg-wash px-3"
                      : ""
                }
              >
                <button
                  type="button"
                  className="flex w-full items-center gap-3 py-4 text-left"
                  aria-expanded={open}
                  onClick={() => setOpenBucket(bucket)}
                >
                  <span className="num w-4 shrink-0 text-xs text-ink/65">{open ? "−" : "+"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="text-sm font-medium text-ink">{label}</span>
                    <span className="ml-2 text-xs text-ink/65">
                      {ceilingRules[bucket]}% · tecto {kz(gap.ceiling)}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 text-xs ${
                      !gap.hasLines ? "text-ink/65" : gap.gap > 1 ? "text-rust" : "text-pine"
                    }`}
                  >
                    {gap.hasLines
                      ? gap.gap > 1
                        ? `+${kz(gap.gap)}`
                        : gap.gap < -1
                          ? `−${kz(-gap.gap)}`
                          : "ok"
                      : "vazio"}
                  </span>
                </button>

                <CeilingBar planned={gap.planned} ceiling={gap.ceiling} hasLines={gap.hasLines} />

                {open ? (
                  <div className="pb-5 pl-7">
                    <p className="mb-3 text-xs text-ink/65">{BUCKET_HINTS[bucket]}</p>
                    <PagedList className="space-y-0" label="Páginas das linhas">
                      {lines.map((line) => (
                        <li
                          key={line.id}
                          className="flex flex-wrap items-end gap-3 border-b border-ink/[0.07] py-3 first:pt-0 last:border-0"
                        >
                          <label className="field-label min-w-[10rem] flex-1">
                            Nome
                            <input
                              className="field text-sm font-normal normal-case tracking-normal text-ink"
                              value={line.name}
                              onChange={(e) => setBudgetLine(line.id, { name: e.target.value })}
                            />
                          </label>
                          <label className="field-label form-amount">
                            Valor (Kz)
                            <KzInput
                              className="field num text-sm font-normal normal-case tracking-normal text-ink"
                              value={line.amount}
                              onValue={(n) => setBudgetLine(line.id, { amount: n })}
                            />
                          </label>
                          <label className="field-label min-w-[8rem]">
                            Projecto
                            <Select
                              value={line.projectId ?? ""}
                              onChange={(projectId) =>
                                setBudgetLine(line.id, {
                                  projectId: projectId || undefined,
                                })
                              }
                              options={projectOptions}
                              aria-label="Projecto da linha"
                            />
                          </label>
                          <label className="flex items-center gap-2 pb-2 text-sm text-ink/75">
                            <input
                              type="checkbox"
                              checked={line.active}
                              onChange={(e) => setBudgetLine(line.id, { active: e.target.checked })}
                            />
                            Activa
                          </label>
                          {line.projectId ? (
                            <Link
                              to={`/projectos/${line.projectId}`}
                              className="pb-2 text-xs text-ink/65 hover:text-ink"
                            >
                              Abrir
                            </Link>
                          ) : null}
                          <button
                            type="button"
                            className="btn-ghost py-1.5 text-sm"
                            onClick={() => {
                              const r = removeBudgetLine(line.id);
                              if (!r.ok) showErr("lines", r.reason);
                              else clearErr();
                            }}
                          >
                            Remover
                          </button>
                        </li>
                      ))}
                    </PagedList>

                    <div className="mt-3 flex flex-wrap items-end gap-3">
                      <label className="field-label min-w-[10rem] flex-1">
                        Nova linha
                        <input
                          className="field text-sm font-normal normal-case tracking-normal text-ink"
                          placeholder={bucket === "obrigacoes" ? "ex. Renda" : "ex. …"}
                          value={draftLine.name}
                          onChange={(e) =>
                            setLineDrafts((prev) => ({
                              ...prev,
                              [bucket]: { ...prev[bucket], name: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="field-label form-amount">
                        Valor (Kz)
                        <input
                          className="field num text-sm font-normal normal-case tracking-normal text-ink"
                          inputMode="decimal"
                          placeholder="0"
                          value={draftLine.amount}
                          onChange={(e) =>
                            setLineDrafts((prev) => ({
                              ...prev,
                              [bucket]: { ...prev[bucket], amount: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="field-label min-w-[8rem]">
                        Projecto
                        <Select
                          value={draftLine.projectId}
                          onChange={(projectId) =>
                            setLineDrafts((prev) => ({
                              ...prev,
                              [bucket]: { ...prev[bucket], projectId },
                            }))
                          }
                          options={projectOptions}
                          aria-label="Projecto da nova linha"
                        />
                      </label>
                      <button type="button" className="btn-ghost" onClick={() => onAddLine(bucket)}>
                        Adicionar
                      </button>
                    </div>
                    <ZoneErr show={errZone === "lines"} msg={err} />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        {/* clique na linha do header já abre; permitir trocar categoria */}
        <div className="mt-3 flex flex-wrap gap-2">
          {RULE_KEYS.map(([bucket, label]) => (
            <button
              key={bucket}
              type="button"
              className={
                openBucket === bucket
                  ? "btn-ghost border-ink/20 bg-wash/60 py-1 text-xs text-ink"
                  : "btn-ghost py-1 text-xs text-ink/70"
              }
              onClick={() => setOpenBucket(bucket)}
            >
              {label}
            </button>
          ))}
        </div>
      </Section>

      {/* 4 — Distribuir */}
      <Section
        id="distribuir"
        title="Distribuir esta entrada"
        mark="pine"
        hint="Usa as regras já guardadas (não o rascunho). Não distribui o stock inteiro."
      >
        {draftDirty ? (
          <p className="rail-bad mb-4 py-1 text-sm text-rust">
            Há % em rascunho — guarda as regras acima, senão a distribuição usa o método antigo.
          </p>
        ) : null}
        <p className="mb-4 text-sm text-ink/70">
          Alocável agora:{" "}
          <span className="num text-ink">
            <Money n={u} tone={u > 1 ? "out" : "in"} />
          </span>
        </p>
        <label className="field-label max-w-xs">
          Valor da entrada (Kz)
          <input
            className="field num text-base text-ink"
            inputMode="decimal"
            placeholder="ex. 300000"
            value={entryRaw}
            onChange={(e) => setEntryRaw(e.target.value)}
          />
        </label>
        {entrySplit ? (
          <div className="mt-4">
            {RULE_KEYS.map(([k, label]) => (
              <Line key={k} k={label} n={entrySplit[k]} />
            ))}
          </div>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={!rulesOk(state.rules) || u <= 0}
            onClick={() => {
              setEntryRaw(String(Math.round(u)));
              const r = distributeEntry(u);
              if (!r.ok) {
                showErr("entry", r.reason);
                return;
              }
              setEntryRaw("");
              clearErr();
            }}
            className="btn-solid"
          >
            Distribuir o que falta
          </button>
          <button
            type="button"
            disabled={!rulesOk(state.rules) || entryPreview <= 0 || u <= 0}
            onClick={onDistributeEntry}
            className="btn-ghost"
          >
            Distribuir esta entrada
          </button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink/65">
          «O que falta» usa o alocável actual ({kz(u)}). O campo manual serve para valores parciais.
          Obrigações + despesas → operacional. Projectos só por Meter manual.
        </p>
        <ZoneErr show={errZone === "entry"} msg={err} />
      </Section>

      {/* 5 — Bolsos */}
      <Section
        title="Bolsos agora"
        mark="pine"
        hint={
          <>
            {monthLabel(state.month)} · alocável:{" "}
            <Money n={u} tone={u > 1 ? "out" : "in"} />
          </>
        }
      >
        <PagedList className="space-y-0" label="Páginas dos bolsos">
          {state.envelopes.map((e) => {
            const saldo = envelopeOf(state, e.id);
            const gasto = envelopeSpentMes(state, e.id);
            return (
              <li
                key={e.id}
                className="flex flex-wrap items-end gap-4 border-b border-ink/[0.07] py-5 first:pt-0 last:border-0"
              >
                <div className="min-w-[10rem] flex-1">
                  <p className="font-display text-base font-semibold tracking-tight text-ink">
                    {e.name}
                  </p>
                  <p className="mt-0.5 text-xs text-ink/70">{e.purpose}</p>
                  <p className="mt-2 text-sm text-ink/70">
                    Saldo <Money n={saldo} />
                    {gasto > 0 ? (
                      <>
                        {" "}
                        · gasto mês <Money n={gasto} tone="out" />
                      </>
                    ) : null}
                  </p>
                </div>
                <label className="field-label form-amount">
                  Valor (Kz)
                  <input
                    className="field num text-sm font-normal normal-case tracking-normal text-ink"
                    inputMode="decimal"
                    value={amounts[e.id] ?? ""}
                    onChange={(ev) => setAmounts((a) => ({ ...a, [e.id]: ev.target.value }))}
                  />
                </label>
                <button type="button" className="btn-ghost" onClick={() => meterBolso(e.id)}>
                  Meter
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={saldo <= 0}
                  onClick={() => tirarBolso(e.id)}
                >
                  Tirar
                </button>
              </li>
            );
          })}
        </PagedList>

        <TotalRow label="Total bolsos" mark="pine">
          <Money n={nosBolsos} />
        </TotalRow>
        {nosBolsos > 0 ? (
          <button type="button" className="btn-ghost mt-4" onClick={tirarTudo}>
            Tirar tudo
          </button>
        ) : null}
        <ZoneErr show={errZone === "bolsos"} msg={err} />
      </Section>
    </div>
  );
}

function emptyLineDrafts(): Record<
  BudgetBucket,
  { name: string; amount: string; projectId: string }
> {
  return {
    obrigacoes: { name: "", amount: "", projectId: "" },
    reserva: { name: "", amount: "", projectId: "" },
    investimento: { name: "", amount: "", projectId: "" },
    despesas: { name: "", amount: "", projectId: "" },
    lazer: { name: "", amount: "", projectId: "" },
  };
}

function ZoneErr({ show, msg }: { show: boolean; msg: string }) {
  if (!show || !msg) return null;
  return <p className="mt-3 text-sm text-rust">{msg}</p>;
}

/** Barra linhas vs tecto — overflow em rust. */
function CeilingBar({
  planned,
  ceiling,
  hasLines,
}: {
  planned: number;
  ceiling: number;
  hasLines: boolean;
}) {
  if (!hasLines || ceiling <= 0) {
    return <div className="mb-1 h-1 w-full bg-ink/[0.06]" aria-hidden />;
  }
  const pct = Math.min(100, (planned / ceiling) * 100);
  const over = planned > ceiling + 1;
  return (
    <div className="mb-1 h-1 w-full bg-ink/[0.06]" title={`${kz(planned)} / ${kz(ceiling)}`} aria-hidden>
      <div
        className={`h-full transition-[width] duration-300 ${over ? "bg-rust/70" : "bg-pine/55"}`}
        style={{ width: `${over ? 100 : pct}%` }}
      />
    </div>
  );
}

function Status({
  k,
  n,
  mark,
  note,
  live,
}: {
  k: string;
  n: number;
  mark: "pine" | "soft" | "rust";
  note?: string;
  live?: boolean;
}) {
  return (
    <div className={live ? "stat-card stat-card-bad" : "stat-card"}>
      <dt className="eyebrow flex items-center gap-2">
        <Mark tone={mark} />
        {k}
      </dt>
      <dd className="mt-2">
        <Money n={n} medium />
      </dd>
      {note ? <p className="mt-1.5 text-xs leading-relaxed text-ink/70">{note}</p> : null}
    </div>
  );
}

function Line({ k, n }: { k: string; n: number }) {
  return (
    <div className="ledger-row">
      <span className="text-ink/65">{k}</span>
      <Money n={n} />
    </div>
  );
}
