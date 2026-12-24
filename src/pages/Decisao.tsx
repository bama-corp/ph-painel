import { buildAlerts, buildDecisions, plannedIncomeTotal, splitSalary } from "../domain/engine";
import { kz } from "../domain/money";
import { useStore } from "../domain/store";
import { Link } from "react-router-dom";
import { AlertList } from "../ui/AlertList";
import { Mark, PageHeader, Section, Sep } from "../ui/Page";

/** Onde se resolve cada decisão. */
const DECISION_LINK: Record<string, { to: string; label: string }> = {
  ok: { to: "/eu", label: "Ver resumo" },
  alocar: { to: "/orcamento", label: "Alocar agora" },
  "reembolso-pds": { to: "/pds", label: "Abrir PDS" },
  "divida-propria": { to: "/contas", label: "Abrir Contas" },
  custodia: { to: "/contas", label: "Ver custódia" },
  gastar: { to: "/orcamento", label: "Ver bolsos" },
  investir: { to: "/orcamento", label: "Ver bolsos" },
  "renda-gap": { to: "/movimentos", label: "Registar entrada" },
  "linhas-obrigacoes": { to: "/orcamento", label: "Listar obrigações" },
};

function decisionLink(id: string, month: string) {
  if (id === "acima") {
    return { to: `/movimentos?mes=${month}&tipo=despesas`, label: "Ver despesas" };
  }
  return id.startsWith("tecto-")
    ? { to: "/orcamento", label: "Ajustar tecto" }
    : DECISION_LINK[id];
}

export function Decisao() {
  const { state } = useStore();
  // «Alocar» já é a manchete do briefing.
  const decisions = buildDecisions(state).filter((d) => d.id !== "alocar");
  // O alocável já é a primeira decisão da fila.
  const alerts = buildAlerts(state).filter((a) => a.id !== "unalloc");
  const planned = plannedIncomeTotal(state);
  const split = splitSalary(planned, state.rules);
  const sourceNames = (state.incomeSources ?? [])
    .filter((s) => s.active)
    .map((s) => {
      const bits = [s.name];
      if (s.frequency && s.frequency !== "mensal") bits.push(s.frequency);
      if (s.origin === "empresa") bits.push(s.companyId ?? "empresa");
      return bits.join(" · ");
    })
    .join(", ");

  return (
    <div className="page">
      <PageHeader title="O que faço com o dinheiro?">
        As perguntas que importam hoje, respondidas com as tuas contas, dívidas e regras.
      </PageHeader>

      <ol className="mt-10 space-y-0">
        {decisions.map((d) => {
          const link = decisionLink(d.id, state.month);
          return (
            <li
              key={d.id}
              className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 border-b border-ink/10 py-6"
            >
              <div className="min-w-0 flex-1">
                <p className="eyebrow flex flex-wrap items-center gap-2">
                  <Mark tone="soft" />
                  {d.question}
                  {d.tone === "bad" ? <span className="badge-atrasado">Acção</span> : null}
                  {d.tone === "warn" ? <span className="badge-aviso">Atenção</span> : null}
                </p>
                <p className="mt-2 font-display text-[1.2rem] font-semibold leading-tight tracking-tight sm:text-[1.35rem]">
                  {d.answer}
                </p>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink/75">{d.detail}</p>
              </div>
              {link ? (
                <Link
                  to={link.to}
                  className="shrink-0 border-b border-ink/30 pb-px text-sm font-medium hover:border-ink sm:mt-6"
                >
                  {link.label}
                </Link>
              ) : null}
            </li>
          );
        })}
      </ol>

      <Sep />

      <Section title="O sistema está a ver" className="mt-0">
        <AlertList alerts={alerts} />
      </Section>

      <Sep />

      <Section
        title="Como se parte a renda"
        mark="soft"
        className="mt-0"
        hint={
          <>
            {kz(planned, 0)} planeados{sourceNames ? ` · ${sourceNames}` : ""}.{" "}
            <Link to="/orcamento" className="border-b border-ink/30 hover:border-ink">
              Fontes e regras
            </Link>
          </>
        }
      >
        <dl className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5">
          {(
            [
              ["Obrigações", split.obrigacoes],
              ["Reserva", split.reserva],
              ["Investimento", split.investimento],
              ["Despesas", split.despesas],
              ["Lazer", split.lazer],
            ] as const
          ).map(([label, n]) => (
            <div key={label}>
              <dt className="eyebrow">{label}</dt>
              <dd className="num mt-1.5 text-lg font-semibold">{kz(n, 0)}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  );
}
