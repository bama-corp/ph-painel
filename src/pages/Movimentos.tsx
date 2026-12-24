import { Fragment, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { KIND_LABEL, liquidityByEntity, liquidityOf } from "../domain/engine";
import { activeCompanyIds } from "../domain/companies";
import { entityMeta, entityShort } from "../domain/labels";
import {
  FLOW_GROUPS,
  filterMovements,
  type FlowGroup,
  type MovementPatch,
} from "../domain/ledgerEdit";
import { formatDatePt, monthLabel, parseKzInput, todayIso } from "../domain/money";
import { useProjects } from "../domain/projectsStore";
import { useStore } from "../domain/store";
import type { AppState, Endpoint, EntityId, Movement, MovementKind } from "../domain/types";
import { DateField } from "../ui/DateField";
import { Money } from "../ui/Money";
import { MoveForm } from "../ui/MoveForm";
import { Mark, PageHeader, Sep } from "../ui/Page";
import { Pager, usePager } from "../ui/Pager";
import { Select } from "../ui/Select";
import { useUndo } from "../ui/Undo";

/** Movimentos por página. */
const PAGE_SIZE = 10;

const IN_KINDS = new Set<MovementKind>([
  "receita",
  "reembolso",
  "distribuicao",
  "cobranca_party",
]);

const OUT_KINDS = new Set<MovementKind>([
  "despesa",
  "despesa_pessoal_pela_empresa",
  "prolabore",
  "investimento_proprietario",
  "emprestimo_proprietario",
  "pagamento_party",
]);

function sectionTitle(id: EntityId, state?: AppState) {
  if (id === "pessoal") return "Eu";
  return entityShort(id, state);
}

function endpointLabel(state: AppState, ep: Endpoint): string {
  if (ep.type === "world") return "mundo";
  if (ep.type === "unallocated") return "sem função";
  if (ep.type === "envelope") {
    return state.envelopes.find((e) => e.id === ep.id)?.name ?? ep.id;
  }
  if (ep.type === "party") {
    return (
      state.parties.find((p) => p.id === ep.id)?.name ??
      state.settledParties?.find((p) => p.id === ep.id)?.party.name ??
      ep.id
    );
  }
  const acc = state.accounts.find((a) => a.id === ep.id);
  return acc ? acc.name : ep.id;
}

function descritivo(state: AppState, m: Movement): string {
  const note = m.note?.trim();
  if (note) return note;
  const route = `${endpointLabel(state, m.from)} → ${endpointLabel(state, m.to)}`;
  return `${KIND_LABEL[m.kind]} · ${route}`;
}

function touchesAccount(m: Movement, accountId: string): boolean {
  return (
    (m.from.type === "liquidity" && m.from.id === accountId) ||
    (m.to.type === "liquidity" && m.to.id === accountId)
  );
}

/** Contas de liquidez tocadas neste movimento (para o modo «Todas»). */
function accountNamesTouched(state: AppState, m: Movement): string {
  const names: string[] = [];
  if (m.from.type === "liquidity") {
    const fromId = m.from.id;
    const a = state.accounts.find((x) => x.id === fromId);
    if (a) names.push(a.name);
  }
  if (m.to.type === "liquidity") {
    const toId = m.to.id;
    const a = state.accounts.find((x) => x.id === toId);
    if (a && !names.includes(a.name)) names.push(a.name);
  }
  return names.join(" · ");
}

function montanteTone(m: Movement, accountId?: string): "in" | "out" | "plain" {
  if (accountId) {
    const toHere = m.to.type === "liquidity" && m.to.id === accountId;
    const fromHere = m.from.type === "liquidity" && m.from.id === accountId;
    if (toHere && !fromHere) return "in";
    if (fromHere && !toHere) return "out";
    return "plain";
  }
  if (IN_KINDS.has(m.kind)) return "in";
  if (OUT_KINDS.has(m.kind)) return "out";
  if (m.kind === "transferencia" || m.kind === "interempresa" || m.kind === "alocacao") return "plain";
  if (m.kind === "ajuste") {
    if (m.to.type === "liquidity" && m.from.type === "world") return "in";
    if (m.from.type === "liquidity" && m.to.type === "world") return "out";
  }
  return "plain";
}

function saldoAposPorEntidade(state: AppState, entity: EntityId): Map<string, number> {
  const chrono = [...state.movements].reverse();
  const map = new Map<string, number>();
  for (let i = 0; i < chrono.length; i++) {
    const partial: AppState = { ...state, movements: chrono.slice(0, i + 1) };
    map.set(chrono[i]!.id, liquidityByEntity(partial, entity));
  }
  return map;
}

function saldoAposPorConta(state: AppState, accountId: string): Map<string, number> {
  const chrono = [...state.movements].reverse();
  const map = new Map<string, number>();
  for (let i = 0; i < chrono.length; i++) {
    const partial: AppState = { ...state, movements: chrono.slice(0, i + 1) };
    map.set(chrono[i]!.id, liquidityOf(partial, accountId));
  }
  return map;
}

function EditMovement({ m, onClose }: { m: Movement; onClose: () => void }) {
  const { state, editMovement } = useStore();
  const [at, setAt] = useState(m.at.slice(0, 10));
  const [amount, setAmount] = useState(String(m.amount).replace(".", ","));
  const [note, setNote] = useState(m.note ?? "");
  const [from, setFrom] = useState(m.from.type === "liquidity" ? m.from.id : "");
  const [to, setTo] = useState(m.to.type === "liquidity" ? m.to.id : "");
  const [envelopeId, setEnvelopeId] = useState(m.envelopeId ?? "");
  const [projectId, setProjectId] = useState(m.projectId ?? "");
  const hasEnvelope = m.kind === "despesa" && (Boolean(m.envelopeId) || m.entityId === "pessoal");
  const { projects } = useProjects();
  const projectOptions = projects
    .filter((p) => p.id === m.projectId || (p.status !== "fechado" && p.entityId === m.entityId))
    .map((p) => ({ value: p.id, label: p.name }));
  const canLink = (m.kind === "receita" || m.kind === "despesa") && projectOptions.length > 0;
  const [err, setErr] = useState("");

  /** Contas da mesma entidade: trocar de entidade seria outro tipo de movimento. */
  function accountOptions(id: string) {
    const entity = state.accounts.find((a) => a.id === id)?.entityId;
    return state.accounts
      .filter((a) => a.entityId === entity)
      .map((a) => ({ value: a.id, label: a.name }));
  }

  return (
    <form
      className="panel mt-3 text-left"
      onSubmit={(e) => {
        e.preventDefault();
        const n = parseKzInput(amount);
        if (n == null || n <= 0) {
          setErr("Valor inválido.");
          return;
        }
        const patch: MovementPatch = { at, amount: n, note: note.trim() || undefined };
        if (m.from.type === "liquidity") patch.from = { type: "liquidity", id: from };
        if (m.to.type === "liquidity") patch.to = { type: "liquidity", id: to };
        if (hasEnvelope) patch.envelopeId = envelopeId || undefined;
        if (canLink) patch.projectId = projectId || undefined;
        const r = editMovement(m.id, patch);
        if (r.ok) onClose();
        else setErr(r.reason);
      }}
    >
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="field-label">
          Data
          <DateField value={at} onChange={setAt} />
        </label>
        <label className="field-label">
          Montante (Kz)
          <input
            className="field num font-normal text-ink"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        {from ? (
          <label className="field-label">
            De
            <Select value={from} onChange={setFrom} options={accountOptions(from)} />
          </label>
        ) : null}
        {to ? (
          <label className="field-label">
            Para
            <Select value={to} onChange={setTo} options={accountOptions(to)} />
          </label>
        ) : null}
        {hasEnvelope ? (
          <label className="field-label">
            Bolso
            <Select
              value={envelopeId}
              onChange={setEnvelopeId}
              options={[
                ...(m.envelopeId ? [] : [{ value: "", label: "Sem bolso" }]),
                ...state.envelopes.map((x) => ({ value: x.id, label: x.name })),
              ]}
            />
          </label>
        ) : null}
        {canLink ? (
          <label className="field-label">
            Projecto
            <Select
              value={projectId}
              onChange={setProjectId}
              options={[{ value: "", label: "Nenhum" }, ...projectOptions]}
            />
          </label>
        ) : null}
        <label className="field-label sm:col-span-2 lg:col-span-3">
          Observação
          <input
            className="field font-normal text-ink"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      </div>
      {err ? <p className="mt-3 text-sm text-rust">{err}</p> : null}
      <div className="mt-4 flex gap-2">
        <button type="submit" className="btn-solid">
          Guardar
        </button>
        <button type="button" className="btn-ghost" onClick={onClose}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

export function Movimentos() {
  const { state, removeMovement } = useStore();
  const offerUndo = useUndo();
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const month = params.get("mes") ?? "";
  const rawGroup = params.get("tipo") ?? "";
  const group = (rawGroup in FLOW_GROUPS ? rawGroup : "") as FlowGroup | "";
  const filtering = Boolean(query || month || group);
  const [editId, setEditId] = useState<string | null>(null);

  function setFilter(key: "q" | "mes" | "tipo", value: string) {
    setParams(
      (cur) => {
        const next = new URLSearchParams(cur);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  }
  const [tab, setTab] = useState<EntityId>("pessoal");
  /** "" = todas as contas desta entidade */
  const [accountId, setAccountId] = useState("");
  const [err, setErr] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const sections: EntityId[] = useMemo(
    () => ["pessoal", ...activeCompanyIds(state)],
    [state],
  );

  const accountsOfTab = useMemo(
    () => state.accounts.filter((a) => a.entityId === tab),
    [state.accounts, tab],
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const id of sections) c[id] = 0;
    for (const m of state.movements) c[m.entityId] = (c[m.entityId] ?? 0) + 1;
    return c;
  }, [state.movements, sections]);

  const accountCounts = useMemo(() => {
    const ofEntity = state.movements.filter((m) => m.entityId === tab);
    const map: Record<string, number> = {};
    for (const a of accountsOfTab) {
      map[a.id] = ofEntity.filter((m) => touchesAccount(m, a.id)).length;
    }
    return map;
  }, [state.movements, tab, accountsOfTab]);

  const rows = useMemo(() => {
    const ofEntity = state.movements.filter((m) => m.entityId === tab);
    const ofAccount = accountId ? ofEntity.filter((m) => touchesAccount(m, accountId)) : ofEntity;
    return filterMovements(
      ofAccount,
      { query, month, group },
      (m) => `${descritivo(state, m)} ${KIND_LABEL[m.kind]} ${accountNamesTouched(state, m)}`,
    );
  }, [state, tab, accountId, query, month, group]);

  const months = useMemo(
    () => [...new Set(state.movements.map((m) => m.at.slice(0, 7)))].sort().reverse(),
    [state.movements],
  );

  const saldos = useMemo(() => {
    if (accountId) return saldoAposPorConta(state, accountId);
    return saldoAposPorEntidade(state, tab);
  }, [state, tab, accountId]);

  const pager = usePager(
    rows.map((m) => m.id),
    PAGE_SIZE,
    { resetKey: `${tab}|${accountId}|${query}|${month}|${group}` },
  );
  const shown = rows.slice(pager.start, pager.end);
  const today = todayIso();
  const todayRows = rows.filter((m) => m.at.slice(0, 10) === today);
  const todaySum = (tone: "in" | "out") =>
    todayRows
      .filter((m) => montanteTone(m, accountId || undefined) === tone)
      .reduce((s, m) => s + m.amount, 0);
  const meta = entityMeta(state, tab);
  const accountScope = accountId || undefined;
  const accountLabel =
    accountsOfTab.find((a) => a.id === accountId)?.name ?? (accountId ? accountId : "Todas");

  function selectTab(id: EntityId) {
    setTab(id);
    setAccountId("");
    setConfirmId(null);
    setErr("");
  }

  function selectAccount(id: string) {
    setAccountId(id);
    setConfirmId(null);
    setErr("");
  }

  function onDelete(id: string) {
    if (confirmId !== id) {
      setConfirmId(id);
      setErr("");
      return;
    }
    const r = removeMovement(id);
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    setConfirmId(null);
    setErr("");
    offerUndo("Movimento apagado", r.undo);
  }

  function rowActions(m: Movement) {
    const btn = "btn-ghost !min-h-10 !px-3 !py-1.5 text-xs sm:!min-h-9";
    return (
      <div className="mt-2 flex justify-end gap-2 sm:mt-0">
        {m.kind === "alocacao" ? null : (
          <button
            type="button"
            className={`${btn} text-ink/75`}
            aria-expanded={editId === m.id}
            onClick={() => {
              setConfirmId(null);
              setEditId(editId === m.id ? null : m.id);
            }}
          >
            Editar
          </button>
        )}
        <button
          type="button"
          className={`${btn} ${confirmId === m.id ? "border-rust/40 text-rust" : "text-ink/65"}`}
          onClick={() => onDelete(m.id)}
        >
          {confirmId === m.id ? "Confirmar" : "Apagar"}
        </button>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader title="Registo">
        Tudo o que entrou e saiu. Escolhe de quem e em que conta.
      </PageHeader>
      <div id="registar" className="mt-8 scroll-mt-8">
        <MoveForm defaultEntity={tab} />
      </div>

      <Sep />

      <div className="page-tabs" role="tablist" aria-label="Entidade">
        {sections.map((id) => {
          const on = tab === id;
          const n = counts[id] ?? 0;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => selectTab(id)}
              className={`page-tab ${
                on
                  ? "border-b-2 border-ink font-medium text-ink"
                  : "border-b-2 border-transparent text-ink/65 hover:text-ink/70"
              }`}
            >
              {sectionTitle(id, state)}
              {n > 0 ? <span className="ml-1.5 num text-ink/65">{n}</span> : null}
            </button>
          );
        })}
      </div>

      {accountsOfTab.length > 0 ? (
        <div className="page-tabs mt-4" role="tablist" aria-label="Conta">
          <button
            type="button"
            role="tab"
            aria-selected={accountId === ""}
            onClick={() => selectAccount("")}
            className={`page-tab ${
              accountId === ""
                ? "border-b-2 border-ink font-medium text-ink"
                : "border-b-2 border-transparent text-ink/65 hover:text-ink/70"
            }`}
          >
            Todas
            {(counts[tab] ?? 0) > 0 ? (
              <span className="ml-1.5 num text-ink/65">{counts[tab]}</span>
            ) : null}
          </button>
          {accountsOfTab.map((a) => {
            const on = accountId === a.id;
            const n = accountCounts[a.id] ?? 0;
            return (
              <button
                key={a.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => selectAccount(a.id)}
                className={`page-tab ${
                  on
                    ? "border-b-2 border-ink font-medium text-ink"
                    : "border-b-2 border-transparent text-ink/65 hover:text-ink/70"
                }`}
              >
                {a.name}
                {n > 0 ? <span className="ml-1.5 num text-ink/65">{n}</span> : null}
              </button>
            );
          })}
        </div>
      ) : null}

      <p className="mt-4 text-xs text-ink/65">
        {accountId
          ? `Saldo após = saldo de ${accountLabel}.`
          : tab === "pessoal"
            ? "Todas as contas pessoais · saldo após = liquidez própria agregada."
            : `Todas as contas · saldo após = caixa de ${meta.short}.`}
        {tab !== "pessoal" ? (
          <>
            {" "}
            <Link to={meta.path} className="border-b border-ink/20 hover:border-ink">
              Abrir {meta.short}
            </Link>
          </>
        ) : (
          <>
            {" "}
            <Link to="/contas" className="border-b border-ink/20 hover:border-ink">
              Contas
            </Link>
          </>
        )}
      </p>

      <div className="mt-6 grid gap-x-4 gap-y-3 sm:grid-cols-[minmax(0,1fr)_12rem_12rem]" role="search">
        <label className="field-label">
          Procurar
          <input
            type="search"
            className="field font-normal text-ink"
            value={query}
            onChange={(e) => setFilter("q", e.target.value)}
            placeholder="Nota, conta ou valor"
          />
        </label>
        <label className="field-label">
          Mês
          <Select
            value={month}
            onChange={(v) => setFilter("mes", v)}
            options={[
              { value: "", label: "Todos" },
              ...[...new Set([...(month ? [month] : []), ...months])].map((m) => ({
                value: m,
                label: monthLabel(m),
              })),
            ]}
          />
        </label>
        <label className="field-label">
          Tipo
          <Select
            value={group as string}
            onChange={(v) => setFilter("tipo", v)}
            options={[
              { value: "", label: "Todos" },
              ...Object.entries(FLOW_GROUPS).map(([value, g]) => ({ value, label: g.label })),
            ]}
          />
        </label>
      </div>
      {filtering ? (
        <p className="mt-3 text-sm text-ink/75" role="status">
          {rows.length} {rows.length === 1 ? "movimento" : "movimentos"} ·{" "}
          <Money n={rows.reduce((s, m) => s + m.amount, 0)} />{" "}
          <button
            type="button"
            className="ml-2 border-b border-ink/30 hover:border-ink"
            onClick={() => setParams({}, { replace: true })}
          >
            Limpar filtros
          </button>
        </p>
      ) : null}

      {err ? <p className="mt-4 text-sm text-rust">{err}</p> : null}

      {todayRows.length > 0 ? (
        <div className="border-y border-ink/12 mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 text-sm">
          <span>
            <span className="badge-hoje mr-2 align-middle">Hoje</span>
            {todayRows.length} movimento{todayRows.length === 1 ? "" : "s"}
          </span>
          <span>
            Entrou <Money n={todaySum("in")} tone="in" />
          </span>
          <span>
            Saiu <Money n={todaySum("out")} tone="out" />
          </span>
        </div>
      ) : null}

      <div className="mt-6">
        {rows.length === 0 ? (
          <p className="flex items-center gap-2.5 py-6 text-sm text-ink/70">
            <Mark tone="soft" />
            {filtering ? "Nada com estes filtros" : "Sem movimentos"}
            {accountId ? ` em ${accountLabel}` : ` em ${sectionTitle(tab, state)}`}.
          </p>
        ) : (
          <div ref={pager.topRef} className="scroll-mt-6">
            <ul className="sm:hidden">
              {shown.map((m) => {
                const tone = montanteTone(m, accountScope);
                const saldo = saldos.get(m.id);
                return (
                  <li
                    key={m.id}
                    className={`border-b border-ink/10 py-3 ${m.at.slice(0, 10) === today ? "-mx-2 bg-wash px-2" : ""}`}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="min-w-0 text-sm font-medium leading-snug">{descritivo(state, m)}</p>
                      <span className="shrink-0 whitespace-nowrap text-sm">
                        {tone === "in" ? "↑ " : tone === "out" ? "↓ " : ""}
                        <Money n={m.amount} tone={tone} />
                      </span>
                    </div>
                    <p className="mt-1 text-[0.8rem] text-ink/65">
                      {formatDatePt(m.at)} · {KIND_LABEL[m.kind]}
                      {saldo != null ? (
                        <>
                          {" "}
                          · ficou <Money n={saldo} tone="mute" />
                        </>
                      ) : null}
                    </p>
                    {rowActions(m)}
                    {editId === m.id ? <EditMovement m={m} onClose={() => setEditId(null)} /> : null}
                  </li>
                );
              })}
            </ul>
            <div className="table-scroll hidden sm:block">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead>
                  <tr className="border-b border-ink/15">
                    {["Descritivo", "Data valor", "Montante", "Saldo após", ""].map((h) => (
                      <th key={h || "act"} className="eyebrow py-3 pr-3 font-medium last:pr-0">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((m) => {
                    const tone = montanteTone(m, accountScope);
                    const saldo = saldos.get(m.id);
                    const contas = !accountId ? accountNamesTouched(state, m) : "";
                    const isToday = m.at.slice(0, 10) === today;
                    return (
                      <Fragment key={m.id}>
                      <tr
                        className={`border-b border-ink/[0.08] align-top ${isToday ? "bg-wash" : ""}`}
                      >
                        <td className="py-3 pr-3">
                          <p className="font-medium leading-snug text-ink">
                            {descritivo(state, m)}
                            {isToday ? (
                              <span className="badge-hoje ml-2 align-middle">Hoje</span>
                            ) : null}
                          </p>
                          <p className="mt-1 text-[0.8rem] text-ink/65">
                            {KIND_LABEL[m.kind]}
                            {m.otherEntityId ? ` → ${entityShort(m.otherEntityId)}` : ""}
                            {m.category ? ` · ${m.category}` : ""}
                            {contas ? ` · ${contas}` : ""}
                          </p>
                        </td>
                        <td className="num whitespace-nowrap py-3 pr-3 text-ink/70">
                          {formatDatePt(m.at)}
                        </td>
                        <td className="whitespace-nowrap py-3 pr-3">
                          <span className="mr-1 text-ink/65" aria-hidden>
                            {tone === "in" ? "↑" : tone === "out" ? "↓" : "·"}
                          </span>
                          <Money n={m.amount} tone={tone === "plain" ? "plain" : tone} />
                        </td>
                        <td className="whitespace-nowrap py-3 pr-3">
                          {saldo != null ? <Money n={saldo} tone="mute" /> : "—"}
                        </td>
                        <td className="py-3 text-right">
                          {rowActions(m)}
                        </td>
                      </tr>
                      {editId === m.id ? (
                        <tr className="border-b border-ink/[0.08]">
                          <td colSpan={5} className="pb-4">
                            <EditMovement m={m} onClose={() => setEditId(null)} />
                          </td>
                        </tr>
                      ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager
              page={pager.page}
              pages={pager.pages}
              total={rows.length}
              size={PAGE_SIZE}
              label="Páginas do registo"
              onPage={(n) => {
                setConfirmId(null);
                pager.go(n);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
