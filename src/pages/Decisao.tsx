import { buildAlerts, buildDecisions, plannedIncomeTotal, splitSalary } from "../domain/engine";
import { kz } from "../domain/money";
import { useStore } from "../domain/store";
import { Link } from "react-router-dom";
import { Mark, PageHeader, Section, Sep } from "../ui/Page";

export function Decisao() {
  const { state } = useStore();
  const decisions = buildDecisions(state);
  const alerts = buildAlerts(state);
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
        Camada 4. Fila pelo teu estado — só o que importa agora, com regras + contas + dívidas.
      </PageHeader>

      <p className="mt-10 flex gap-3 border border-ink/12 bg-wash/50 p-4 text-sm leading-relaxed text-ink/55">
        <Mark tone="copper" />
        <span>
          Com as tuas fontes activas
          {sourceNames ? ` (${sourceNames})` : ""} — soma {kz(planned, 0)} — as regras partem assim:
          obrigações {kz(split.obrigacoes)} · reserva {kz(split.reserva)} · investimento{" "}
          {kz(split.investimento)} · despesas {kz(split.despesas)} · lazer {kz(split.lazer)}.{" "}
          <Link to="/orcamento" className="border-b border-ink/25 hover:border-ink">
            Fontes e regras
          </Link>
        </span>
      </p>

      <ol className="mt-14 space-y-0">
        {decisions.map((d, i) => (
          <li key={d.id} className="border-b border-ink/10 py-8 first:pt-0">
            <p className="eyebrow flex items-center gap-2">
              <Mark tone="soft" />
              {String(i + 1).padStart(2, "0")} · {d.question}
            </p>
            <p className="mt-2 font-display text-[1.65rem] font-semibold leading-tight tracking-tight sm:text-[1.85rem]">
              {d.answer}
            </p>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink/60">{d.detail}</p>
          </li>
        ))}
      </ol>

      <Sep />

      <Section title="O sistema está a ver" className="mt-0">
        <ul className="space-y-0">
          {alerts.map((a) => (
            <li
              key={a.id}
              className="flex gap-3 border-b border-ink/[0.07] py-3.5 text-sm leading-relaxed text-ink/70 last:border-0"
            >
              <Mark tone={a.tone === "bad" ? "ink" : a.tone === "warn" ? "copper" : "soft"} />
              <span className="min-w-0 flex-1">
                {a.href ? (
                  <Link to={a.href} className="hover:text-ink">
                    {a.text}
                  </Link>
                ) : (
                  a.text
                )}
              </span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
