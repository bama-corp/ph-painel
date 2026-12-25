import { useMemo, useState, type FormEvent } from "react";
import { CW_CATS, KIND_LABEL, liquidityOf } from "../domain/engine";
import { entitySelectOptions, entityShort } from "../domain/labels";
import { accountCurrency, currencyLabel, isBaseCurrency } from "../domain/accounts";
import { formatMoney, kz, parseKzInput, todayIso } from "../domain/money";
import { useProjects } from "../domain/projectsStore";
import { useStore } from "../domain/store";
import type { CostNature, CwCategory, EntityId, MovementKind } from "../domain/types";
import { DateField } from "./DateField";
import { Select } from "./Select";

const KIND_OPTIONS = Object.entries(KIND_LABEL)
  .filter(
    ([value]) =>
      !["alocacao", "ajuste", "pagamento_party", "cobranca_party"].includes(value),
  )
  .map(([value, label]) => ({
    value: value as MovementKind,
    label,
  }));

const COST_NATURE_OPTIONS: { value: CostNature; label: string }[] = [
  { value: "fixo", label: "Fixo" },
  { value: "variavel", label: "Variável" },
  { value: "investimento", label: "Investimento" },
  { value: "retirada", label: "Retirada" },
];

const OWNER: MovementKind[] = [
  "investimento_proprietario",
  "emprestimo_proprietario",
  "prolabore",
  "distribuicao",
  "reembolso",
  "despesa_pessoal_pela_empresa",
];

export function MoveForm({ defaultEntity }: { defaultEntity?: EntityId }) {
  const { state, addMovement } = useStore();
  const entityOptions = useMemo(
    () => entitySelectOptions("full", { state }),
    [state],
  );
  const [open, setOpen] = useState(false);
  const [entityId, setEntityId] = useState<EntityId>(defaultEntity ?? "pessoal");
  const [kind, setKind] = useState<MovementKind>("despesa");
  const [amount, setAmount] = useState("");
  const [at, setAt] = useState(todayIso);
  const [fromId, setFromId] = useState(state.accounts.find((a) => a.entityId === entityId)?.id ?? "");
  const [toId, setToId] = useState("");
  const [category, setCategory] = useState<CwCategory>("por_classificar");
  const [costNature, setCostNature] = useState<CostNature>("variavel");
  const [envelopeId, setEnvelopeId] = useState("operacional");
  const [method, setMethod] = useState("numerario");
  const [responsible, setResponsible] = useState("");
  const [note, setNote] = useState("");
  const [projectId, setProjectId] = useState("");
  const { projects } = useProjects();
  const [err, setErr] = useState("");
  const [amountMode, setAmountMode] = useState<"valor" | "ficou">("valor");
  const [ficouRaw, setFicouRaw] = useState("");

  const accounts = state.accounts.filter((a) => a.entityId === entityId);
  const otherAccounts = state.accounts.filter((a) => a.entityId !== entityId);

  /** Conta de referência do extracto: entrada (receita) ou saída (resto). */
  const ficouInflow = kind === "receita";
  const ficouAccountId = ficouInflow
    ? toId || fromId || accounts[0]?.id || ""
    : fromId;
  const liveBalance = ficouAccountId ? liquidityOf(state, ficouAccountId) : 0;
  const kindLabel = KIND_LABEL[kind] ?? kind;
  const ficouAccountHint = ficouInflow ? "conta de entrada" : "conta de saída";

  const ficouPreview = useMemo(() => {
    if (amountMode !== "ficou") return null;
    if (!ficouAccountId) return { ok: false as const, reason: "Escolhe a conta." };
    const ficou = parseKzInput(ficouRaw);
    if (ficou == null) return { ok: false as const, reason: "Indica o que ficou na conta." };
    const delta = Math.round((liveBalance - ficou) * 100) / 100;
    if (delta === 0) {
      return { ok: false as const, reason: "Saldo igual ao extracto — nada a registar." };
    }
    if (ficouInflow) {
      if (delta > 0) {
        return {
          ok: false as const,
          reason: `Saldo desceu (${kz(liveBalance)} → ${kz(ficou)}). Para saídas usa outro tipo ou o modo Valor.`,
        };
      }
      return { ok: true as const, amount: -delta, ficou };
    }
    if (delta < 0) {
      return {
        ok: false as const,
        reason: `Saldo subiu (${kz(liveBalance)} → ${kz(ficou)}). Para entradas usa receita ou o modo Valor.`,
      };
    }
    return { ok: true as const, amount: delta, ficou };
  }, [amountMode, ficouInflow, ficouAccountId, ficouRaw, liveBalance]);

  /** Impacto nas contas: sai / entra e saldo depois. */
  const impact = useMemo(() => {
    const n =
      amountMode === "ficou"
        ? ficouPreview?.ok
          ? ficouPreview.amount
          : null
        : parseKzInput(amount);

    type Leg = {
      id: string;
      name: string;
      before: number;
      after: number;
      delta: number;
      role: "sai" | "entra";
    };

    if (n == null || n <= 0) return { amount: null as number | null, legs: [] as Leg[] };

    const legs: Leg[] = [];
    const push = (id: string, role: "sai" | "entra") => {
      if (!id || legs.some((l) => l.id === id)) return;
      const acc = state.accounts.find((a) => a.id === id);
      if (!acc) return;
      const before = liquidityOf(state, id);
      const after = role === "sai" ? before - n : before + n;
      legs.push({
        id,
        name:
          acc.entityId === entityId
            ? acc.name
            : `${entityShort(acc.entityId, state)} · ${acc.name}`,
        before,
        after,
        delta: role === "sai" ? -n : n,
        role,
      });
    };

    if (kind === "receita") {
      push(toId || fromId || accounts[0]?.id || "", "entra");
    } else if (kind === "despesa") {
      push(fromId, "sai");
    } else {
      push(fromId, "sai");
      if (toId) push(toId, "entra");
    }

    return { amount: n, legs };
  }, [
    amountMode,
    ficouPreview,
    amount,
    kind,
    fromId,
    toId,
    accounts,
    state,
    entityId,
  ]);

  const fromOptions = [
    { value: "", label: "—" },
    ...accounts.map((a) => ({ value: a.id, label: `${a.name} · ${currencyLabel(accountCurrency(a))}` })),
    ...(kind === "interempresa" || kind === "investimento_proprietario" || kind === "reembolso"
      ? otherAccounts.map((a) => ({
          value: a.id,
          label: `${entityShort(a.entityId)} · ${a.name}`,
        }))
      : []),
  ];

  const toOptions = [
    { value: "", label: "mundo / vazio" },
    ...accounts.map((a) => ({ value: a.id, label: `${a.name} · ${currencyLabel(accountCurrency(a))}` })),
    ...(kind === "transferencia"
      ? []
      : otherAccounts.map((a) => ({
          value: a.id,
          label: `${entityShort(a.entityId)} · ${a.name}`,
        }))),
  ];

  const projectOptions = [
    { value: "", label: "Nenhum" },
    ...projects
      .filter((p) => p.status !== "fechado" && p.entityId === entityId)
      .map((p) => ({ value: p.id, label: p.name })),
  ];
  const canLink = (kind === "receita" || kind === "despesa") && projectOptions.length > 1;
  const linkedProject =
    canLink && projectOptions.some((o) => o.value === projectId) ? projectId : "";

  const cwCategoryOptions = CW_CATS.map((c) => ({ value: c.id, label: c.label }));
  const envelopeOptions = state.envelopes.map((env) => ({ value: env.id, label: env.name }));

  function submit(e: FormEvent) {
    e.preventDefault();
    let n = parseKzInput(amount) ?? Number.NaN;
    if (amountMode === "ficou") {
      if (!ficouPreview?.ok) {
        setErr(ficouPreview?.reason ?? "Indica o que ficou na conta.");
        return;
      }
      n = ficouPreview.amount;
    }
    if (!n || n <= 0) {
      setErr("Valor inválido.");
      return;
    }
    const fromAcc = state.accounts.find((a) => a.id === fromId);
    const toAcc = state.accounts.find((a) => a.id === toId);

    let r: ReturnType<typeof addMovement> | null = null;

    if (kind === "receita") {
      const dest = toId || fromId || accounts[0]?.id;
      if (!dest) return setErr("Conta de destino em falta.");
      r = addMovement({
        at,
        kind,
        amount: n,
        from: { type: "world" },
        to: { type: "liquidity", id: dest },
        entityId,
        category: entityId === "cw" ? category : undefined,
        method,
        responsible,
        note,
        projectId: linkedProject || undefined,
      });
    } else if (kind === "despesa") {
      if (!fromId) return setErr("Escolhe a conta de saída.");
      if (entityId === "pessoal" && isBaseCurrency(fromAcc) && !envelopeId) {
        return setErr("Toda a despesa pessoal precisa de um bolso.");
      }
      r = addMovement({
        at,
        kind,
        amount: n,
        from: { type: "liquidity", id: fromId },
        to: { type: "world" },
        entityId,
        costNature: entityId === "cw" ? costNature : undefined,
        method,
        responsible,
        note,
        envelopeId: entityId === "pessoal" && isBaseCurrency(fromAcc) ? envelopeId : undefined,
        category: entityId === "cw" ? category : undefined,
        projectId: linkedProject || undefined,
      });
    } else if (
      kind === "interempresa" ||
      kind === "investimento_proprietario" ||
      kind === "reembolso" ||
      kind === "emprestimo_proprietario"
    ) {
      if (!fromId || !toId) return setErr("Origem e destino obrigatórios.");
      if (fromAcc?.entityId === toAcc?.entityId && kind === "interempresa") {
        return setErr("Interempresarial tem de cruzar duas entidades diferentes.");
      }
      r = addMovement({
        at,
        kind,
        amount: n,
        from: { type: "liquidity", id: fromId },
        to: { type: "liquidity", id: toId },
        entityId,
        otherEntityId: toAcc?.entityId,
        method,
        responsible,
        note,
        envelopeId: kind === "investimento_proprietario" ? "investimento" : undefined,
        costNature: OWNER.includes(kind) ? "retirada" : undefined,
      });
    } else if (OWNER.includes(kind)) {
      if (!fromId || !toId) return setErr("Origem e destino de liquidez obrigatórios.");
      r = addMovement({
        at,
        kind,
        amount: n,
        from: { type: "liquidity", id: fromId },
        to: { type: "liquidity", id: toId },
        entityId,
        otherEntityId: toAcc?.entityId,
        method,
        responsible,
        note,
        costNature: "retirada",
      });
    } else if (kind === "transferencia") {
      if (!fromId || !toId) return setErr("Duas contas da mesma entidade.");
      r = addMovement({
        at,
        kind,
        amount: n,
        from: { type: "liquidity", id: fromId },
        to: { type: "liquidity", id: toId },
        entityId,
        method,
        note,
      });
    } else {
      return setErr("Tipo não suportado neste formulário.");
    }

    if (!r.ok) return setErr(r.reason);
    done();
  }

  function done() {
    setErr("");
    setAmount("");
    setFicouRaw("");
    setAmountMode("valor");
    setNote("");
    setProjectId("");
    setOpen(false);
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-solid">
        Novo movimento
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="panel max-w-xl">
      <p className="font-display text-xl tracking-tight">Registo</p>
      <p className="mt-1.5 text-sm leading-relaxed text-ink/75">
        Camada 1 — o que aconteceu. Sem isto as outras camadas mentem.
      </p>
      <div className="mt-5 grid grid-cols-1 gap-x-4 gap-y-4 text-sm sm:grid-cols-2">
        <label className="field-label sm:col-span-1">
          Entidade
          <Select
            value={entityId}
            onChange={(v) => {
              setEntityId(v);
              setFromId(state.accounts.find((a) => a.entityId === v)?.id ?? "");
            }}
            options={entityOptions}
          />
        </label>
        <label className="field-label">
          Tipo
          <Select
            value={kind}
            onChange={(v) => {
              setKind(v);
              setErr("");
            }}
            options={KIND_OPTIONS}
          />
        </label>
        <label className="field-label">
          Data
          <DateField value={at} onChange={setAt} />
        </label>

        <div className="col-span-full space-y-3 sm:col-span-2">
          <div
            className="move-amount-seg"
            role="tablist"
            aria-label="Como indicar o montante"
          >
            <button
              type="button"
              role="tab"
              aria-selected={amountMode === "valor"}
              className={`move-amount-seg__btn ${amountMode === "valor" ? "is-active" : ""}`}
              onClick={() => setAmountMode("valor")}
            >
              Valor
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={amountMode === "ficou"}
              className={`move-amount-seg__btn ${amountMode === "ficou" ? "is-active" : ""}`}
              onClick={() => setAmountMode("ficou")}
            >
              Ficou na conta
            </button>
          </div>

          {amountMode === "ficou" ? (
            <div className="move-ficou">
              <div className="move-ficou__rail">
                <div className="move-ficou__cell">
                  <span className="move-ficou__kicker">No painel</span>
                  <p className="move-ficou__figure num">
                    {ficouAccountId ? kz(liveBalance) : "—"}
                  </p>
                  <p className="move-ficou__hint">
                    {ficouAccountId ? ficouAccountHint : "escolhe a conta abaixo"}
                  </p>
                </div>
                <span className="move-ficou__arrow" aria-hidden>
                  →
                </span>
                <label className="move-ficou__cell move-ficou__cell--input">
                  <span className="move-ficou__kicker">No extracto</span>
                  <input
                    className="move-ficou__input num"
                    value={ficouRaw}
                    onChange={(e) => setFicouRaw(e.target.value)}
                    inputMode="decimal"
                    placeholder="0,00"
                    required
                    aria-label="O que ficou na conta"
                  />
                  <span className="move-ficou__hint">saldo depois do movimento</span>
                </label>
              </div>
              {ficouPreview && !ficouPreview.ok && ficouRaw.trim() ? (
                <p className="move-ficou__result is-err">{ficouPreview.reason}</p>
              ) : !ficouPreview?.ok ? (
                <p className="move-ficou__result is-muted">
                  Escreve o saldo do extracto — o painel calcula o {kindLabel.toLowerCase()}.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="move-ficou move-ficou--valor">
              <label className="move-ficou__cell move-ficou__cell--input block max-w-[16rem]">
                <span className="move-ficou__kicker">
                  Montante ({currencyLabel(accountCurrency(state.accounts.find((a) => a.id === (fromId || toId))))})
                </span>
                <input
                  className="move-ficou__input num"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  inputMode="decimal"
                  placeholder="0,00"
                  required
                  aria-label="Valor do movimento"
                />
                <span className="move-ficou__hint">{kindLabel}</span>
              </label>
            </div>
          )}

          {impact.amount != null && impact.amount > 0 ? (
            <div className="move-impact" aria-live="polite">
              <div className="move-impact__head">
                <span className="move-impact__kind">{kindLabel}</span>
                <span className="move-impact__amount num">{kz(impact.amount)}</span>
              </div>
              <ul className="move-impact__legs">
                {impact.legs.map((leg) => (
                  <li key={leg.id} className="move-impact__leg">
                    <div className="move-impact__leg-top">
                      <span
                        className={`move-impact__badge ${
                          leg.role === "entra" ? "is-in" : "is-out"
                        }`}
                      >
                        {leg.role === "entra" ? "Entra" : "Sai"}
                      </span>
                      <span className="move-impact__acc">{leg.name}</span>
                      <span
                        className={`move-impact__delta num ${
                          leg.role === "entra" ? "is-in" : "is-out"
                        }`}
                      >
                        {leg.role === "entra" ? "+" : "−"}
                        {formatMoney(impact.amount!, accountCurrency(state.accounts.find((a) => a.id === leg.id)))}
                      </span>
                    </div>
                    <p className="move-impact__path num">
                      {formatMoney(leg.before, accountCurrency(state.accounts.find((a) => a.id === leg.id)))}
                      <span className="move-impact__path-arrow">→</span>
                      {formatMoney(leg.after, accountCurrency(state.accounts.find((a) => a.id === leg.id)))}
                    </p>
                  </li>
                ))}
              </ul>
              {impact.legs.length === 0 ? (
                <p className="move-impact__empty">Escolhe De / Para para ver o efeito nas contas.</p>
              ) : null}
            </div>
          ) : null}
        </div>

        <label className="field-label">
          De
          <Select value={fromId} onChange={setFromId} options={fromOptions} />
        </label>
        <label className="field-label">
          Para
          <Select
            value={toId}
            onChange={(v) => {
              setToId(v);
              if (ficouInflow && amountMode === "ficou" && v) setFromId(v);
            }}
            options={toOptions}
          />
        </label>
        {entityId === "cw" && kind === "receita" && (
          <label className="field-label">
            Serviço
            <Select value={category} onChange={setCategory} options={cwCategoryOptions} />
          </label>
        )}
        {entityId === "cw" && kind === "despesa" && (
          <label className="field-label">
            Natureza
            <Select value={costNature} onChange={setCostNature} options={COST_NATURE_OPTIONS} />
          </label>
        )}
        {entityId === "pessoal" && kind === "despesa" && isBaseCurrency(state.accounts.find((a) => a.id === fromId)) && (
          <label className="field-label col-span-full sm:col-span-2">
            Bolso
            <Select value={envelopeId} onChange={setEnvelopeId} options={envelopeOptions} />
          </label>
        )}
        {canLink ? (
          <label className="field-label col-span-full sm:col-span-2">
            Projecto
            <Select value={linkedProject} onChange={setProjectId} options={projectOptions} />
          </label>
        ) : null}
        <label className="field-label">
          Método
          <input
            className="field text-base font-normal normal-case tracking-normal text-ink sm:text-sm"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
          />
        </label>
        <label className="field-label">
          Responsável
          <input
            className="field text-base font-normal normal-case tracking-normal text-ink sm:text-sm"
            value={responsible}
            onChange={(e) => setResponsible(e.target.value)}
          />
        </label>
        <label className="field-label col-span-full sm:col-span-2">
          Observação
          <input
            className="field text-base font-normal normal-case tracking-normal text-ink sm:text-sm"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      </div>
      {OWNER.includes(kind) && (
        <p className="mt-4 text-xs leading-relaxed text-ink/70">
          Empréstimo ≠ pró-labore ≠ distribuição ≠ reembolso ≠ despesa pessoal pela empresa. Escolhe o
          tipo certo.
        </p>
      )}
      {err && <p className="mt-3 text-sm text-rust">{err}</p>}
      <div className="mt-5 flex gap-3">
        <button type="submit" className="btn-solid">
          Guardar
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-ink/70 hover:text-ink">
          Cancelar
        </button>
      </div>
    </form>
  );
}
