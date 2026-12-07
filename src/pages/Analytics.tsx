import { Link } from "react-router-dom";
import {
  buildExecutiveCards,
  companiesMonthMatrix,
  companiesRevenueSeries,
  monthCloseChecklist,
  personalFlowSeries,
  type ExecutiveCard,
  type KpiStatus,
} from "../domain/analytics";
import { ENTITY, entityShort, visibleCompanies } from "../domain/labels";
import { monthLabel } from "../domain/money";
import { useStore } from "../domain/store";
import { Money } from "../ui/Money";
import { Mark, PageHeader, Section, TotalRow } from "../ui/Page";

const SERIES_MONTHS = 6;

function maxOf(nums: number[]) {
  return Math.max(1, ...nums.map((n) => Math.abs(n)));
}

function statusMark(status: KpiStatus): "pine" | "copper" | "rust" {
  if (status === "ok") return "pine";
  if (status === "warn") return "copper";
  return "rust";
}

function statusLabel(status: KpiStatus) {
  if (status === "ok") return "Ok";
  if (status === "warn") return "Atenção";
  return "Acção";
}

function Bar({
  value,
  max,
  tone = "pine",
}: {
  value: number;
  max: number;
  tone?: "pine" | "rust" | "ink" | "soft";
}) {
  const pct = Math.min(100, (Math.abs(value) / max) * 100);
  const color =
    tone === "rust"
      ? "bg-rust/70"
      : tone === "ink"
        ? "bg-ink/55"
        : tone === "soft"
          ? "bg-ink/25"
          : "bg-pine/70";
  return (
    <div className="h-1.5 w-full overflow-hidden bg-ink/[0.06]">
      <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function ExecCard({ card }: { card: ExecutiveCard }) {
  return (
    <Link
      to={card.href}
      className="block border border-ink/10 p-4 transition-colors hover:border-ink/25"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="eyebrow flex items-center gap-2">
          <Mark tone={statusMark(card.status)} />
          {card.title}
        </p>
        <span
          className={`text-[0.65rem] uppercase tracking-[0.12em] ${
            card.status === "ok"
              ? "text-pine"
              : card.status === "warn"
                ? "text-copper"
                : "text-rust"
          }`}
        >
          {statusLabel(card.status)}
        </span>
      </div>
      <div className="mt-3">
        <Money n={card.value} />
      </div>
      {card.secondary !== undefined ? (
        <p className="mt-1 text-[0.7rem] text-ink/45">
          {card.secondaryLabel ?? "sec."}{" "}
          <Money n={card.secondary} tone="mute" />
        </p>
      ) : null}
      {card.delta !== undefined && card.delta !== null ? (
        <p className="mt-1 text-[0.7rem] text-ink/40">
          Δ <Money n={card.delta} tone={card.delta >= 0 ? "in" : "out"} />
        </p>
      ) : null}
      {card.note ? <p className="mt-1 text-[0.65rem] text-ink/35">{card.note}</p> : null}
      <p className="mt-3 text-[0.78rem] leading-snug text-ink/55">{card.decision}</p>
    </Link>
  );
}

export function Analytics() {
  const { state } = useStore();
  const companies = visibleCompanies(state);
  const cards = buildExecutiveCards(state);
  const close = monthCloseChecklist(state);
  const flow = personalFlowSeries(state, SERIES_MONTHS);
  const matrix = companiesMonthMatrix(state);
  const revenue = companiesRevenueSeries(state, SERIES_MONTHS);
  const closePending = close.filter((c) => !c.ok).length;

  const flowMax = maxOf(flow.flatMap((p) => [p.entradas, p.despesas]));
  const revMax = maxOf(revenue.map((p) => p.total));
  const matrixTot = {
    caixa: matrix.reduce((s, r) => s + r.caixa, 0),
    receita: matrix.reduce((s, r) => s + r.receita, 0),
    lucroRegistado: matrix.reduce((s, r) => s + r.lucroRegistado, 0),
  };

  return (
    <div className="page">
      <PageHeader title="Analytics" mark="pine">
        Painel executivo · {monthLabel(state.month)}. Leitura do ledger — não move dinheiro.{" "}
        <Link to="/eu" className="border-b border-ink/25 hover:border-ink">
          Eu
        </Link>
        {" · "}
        <Link to="/decisao" className="border-b border-ink/25 hover:border-ink">
          Decisão
        </Link>
      </PageHeader>

      <Section
        title="Executivo"
        mark="pine"
        hint="Até 12 cartões. Verde = ok · cobre = atenção · ferrugem = acção. Clica para ir à área."
        className="mt-12"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <ExecCard key={card.id} card={card} />
          ))}
        </div>
      </Section>

      <Section
        title="Fecho do mês"
        mark={closePending > 0 ? "rust" : "pine"}
        hint={
          closePending > 0
            ? `${closePending} item(ns) em aberto — fecha isto antes de confiar no lucro.`
            : "Checklist limpa para este mês."
        }
        className="mt-14"
      >
        <ul className="space-y-0">
          {close.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/[0.07] py-3 first:pt-0 last:border-0"
            >
              <div className="flex min-w-0 items-start gap-2">
                <Mark tone={item.ok ? "pine" : "rust"} />
                <div>
                  <p className="text-sm text-ink/80">{item.label}</p>
                  {item.detail ? (
                    <p className="mt-0.5 text-[0.7rem] text-ink/40">{item.detail}</p>
                  ) : null}
                </div>
              </div>
              <Link
                to={item.href}
                className="shrink-0 text-xs text-ink/45 hover:text-ink border-b border-ink/15 hover:border-ink"
              >
                {item.ok ? "Ver" : "Resolver"}
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="Fluxo pessoal"
        mark="pine"
        hint={`Últimos ${SERIES_MONTHS} meses — entradas vs despesas do ledger.`}
        className="mt-14"
      >
        <ul className="space-y-5">
          {flow.map((p) => (
            <li key={p.month} className="grid gap-2 sm:grid-cols-[7.5rem_1fr]">
              <p className="text-sm text-ink/55">{p.label}</p>
              <div className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-ink/45">
                  <span>
                    Entradas <Money n={p.entradas} tone="in" />
                  </span>
                  <span>
                    Despesas <Money n={p.despesas} tone="out" />
                  </span>
                  <span>
                    Saldo <Money n={p.saldo} tone={p.saldo >= 0 ? "in" : "out"} />
                  </span>
                </div>
                <Bar value={p.entradas} max={flowMax} tone="pine" />
                <Bar value={p.despesas} max={flowMax} tone="rust" />
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="Empresas · mês actual"
        mark="copper"
        hint="Caixa · receita/despesa · lucro registado vs esperado · C/C dono."
        className="mt-14"
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-ink/12 text-[0.65rem] uppercase tracking-[0.12em] text-ink/40">
                <th className="py-2 pr-3 font-medium">Empresa</th>
                <th className="py-2 pr-3 font-medium text-right">Caixa</th>
                <th className="py-2 pr-3 font-medium text-right">Receita</th>
                <th className="py-2 pr-3 font-medium text-right">Despesas</th>
                <th className="py-2 pr-3 font-medium text-right">Lucro reg.</th>
                <th className="py-2 pr-3 font-medium text-right">Lucro esp.</th>
                <th className="py-2 font-medium text-right">C/C</th>
              </tr>
            </thead>
            <tbody>
              {matrix.map((row) => (
                <tr key={row.entityId} className="border-b border-ink/[0.07]">
                  <td className="py-3 pr-3">
                    <Link
                      to={ENTITY[row.entityId]?.path ?? `/e/${row.entityId}`}
                      className="border-b border-ink/20 hover:border-ink"
                    >
                      {entityShort(row.entityId)}
                    </Link>
                    {row.porRegistar > 1 ? (
                      <p className="mt-0.5 text-[0.65rem] text-rust/80">
                        Por registar {row.porRegistar.toLocaleString("pt-PT")} Kz
                      </p>
                    ) : null}
                  </td>
                  <td className="py-3 pr-3 text-right">
                    <Money n={row.caixa} tone="mute" />
                  </td>
                  <td className="py-3 pr-3 text-right">
                    <Money n={row.receita} tone="in" />
                  </td>
                  <td className="py-3 pr-3 text-right">
                    <Money n={row.desp} tone="out" />
                  </td>
                  <td className="py-3 pr-3 text-right">
                    <Money n={row.lucroRegistado} tone={row.lucroRegistado >= 0 ? "in" : "out"} />
                  </td>
                  <td className="py-3 pr-3 text-right">
                    <Money n={row.lucroEsperado} tone={row.lucroEsperado >= 0 ? "plain" : "out"} />
                  </td>
                  <td className="py-3 text-right">
                    <Money n={row.ownerDue} tone="mute" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <TotalRow label="Total empresas (mês)" mark="copper" className="mt-6">
          <span className="flex flex-wrap justify-end gap-x-4 gap-y-1 text-sm">
            <span>
              caixa <Money n={matrixTot.caixa} />
            </span>
            <span>
              receita <Money n={matrixTot.receita} tone="in" />
            </span>
            <span>
              lucro reg. <Money n={matrixTot.lucroRegistado} />
            </span>
          </span>
        </TotalRow>
      </Section>

      <Section
        title="Receita empresas"
        mark="soft"
        hint={`Soma das receitas registadas · ${SERIES_MONTHS} meses.`}
        className="mt-14"
      >
        <ul className="space-y-5">
          {revenue.map((p) => (
            <li key={p.month} className="grid gap-2 sm:grid-cols-[7.5rem_1fr]">
              <p className="text-sm text-ink/55">{p.label}</p>
              <div>
                <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2 text-xs text-ink/45">
                  <span>
                    Total <Money n={p.total} />
                  </span>
                  <span className="flex flex-wrap gap-x-3">
                    {companies.map((id) =>
                      p.byEntity[id] > 0 ? (
                        <span key={id}>
                          {entityShort(id)} <Money n={p.byEntity[id]} tone="mute" />
                        </span>
                      ) : null,
                    )}
                  </span>
                </div>
                <Bar value={p.total} max={revMax} tone="ink" />
              </div>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
