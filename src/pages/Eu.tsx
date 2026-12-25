import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  custodyInAccount,
  fluxoMes,
  liquidityByEntity,
  liquidityOf,
  lucroMes,
  ownLiquidityOf,
  ownerCurrent,
  patrimonioPessoal,
  receitaMes,
  unallocated,
} from "../domain/engine";
import { ENTITY, entityMeta, visibleCompanies, type EntityTone } from "../domain/labels";
import { monthLabel } from "../domain/money";
import { useStore } from "../domain/store";
import { Money } from "../ui/Money";
import { Mark, Section, Sep, TotalRow, type MarkTone } from "../ui/Page";

export function Eu() {
  const { state } = useStore();
  const companies = visibleCompanies(state);
  const p = patrimonioPessoal(state);
  const byEntity: Record<string, number> = Object.fromEntries(
    ["pessoal", ...companies].map((id) => [id, liquidityByEntity(state, id)]),
  );
  const empresas = companies.reduce((s, id) => s + (byEntity[id] ?? 0), 0);
  const u = unallocated(state);
  const fluxo = fluxoMes(state);
  const banks = state.accounts.filter((a) => a.entityId === "pessoal");
  const owner = ownerCurrent(state);
  const fluxoSaldo =
    fluxo.entradas - fluxo.despesas - fluxo.investimentos - fluxo.dividasPagas;
  const posicao = p.proprio + p.receber - p.dividasOwn;
  const fluxoVazio = [
    fluxo.entradas,
    fluxo.despesas,
    fluxo.transferencias,
    fluxo.investimentos,
    fluxo.dividasPagas,
    fluxo.interempresa,
    fluxo.reservado,
  ].every((n) => Math.abs(n) < 0.001);

  return (
    <div className="page">
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      >
        <h1 className="flex items-center gap-3 font-display text-[1.5rem] font-semibold leading-tight tracking-tight sm:text-[1.85rem]">
          <Mark tone="pine" />
          De quem é este dinheiro?
        </h1>

        <div className="mt-6 grid gap-10 lg:grid-cols-[1.35fr_0.9fr] lg:gap-16">
          <div>
            <div className="border border-ink/12 border-t-4 border-t-pine bg-wash px-4 py-5 sm:px-6 sm:py-6">
              <p className="eyebrow flex items-center gap-2">
                <Mark tone="pine" /> Dinheiro pessoal
              </p>
              <div className="mt-4">
                <Money n={p.proprio} large />
              </div>
              {p.custodia > 0.001 ? (
                <p className="mt-3 text-[0.82rem] leading-relaxed text-ink/75">
                  Bruto nos bancos {p.dinheiro.toLocaleString("pt-PT")} Kz · custódia{" "}
                  {p.custodia.toLocaleString("pt-PT")} Kz (não é teu)
                </p>
              ) : null}
              {u > 1 ? (
                <p className="mt-4 text-sm leading-relaxed text-ink">
                  <span className="num font-semibold text-rust">{u.toLocaleString("pt-PT")} Kz</span> ainda sem bolso.
                </p>
              ) : (
                <p className="mt-4 text-sm leading-relaxed text-ink/75">
                  Tudo com bolso — o que podes gastar está em{" "}
                  <Link to="/decisao" className="border-b border-ink/30 hover:border-ink">
                    Decisão
                  </Link>
                  .
                </p>
              )}
            </div>
          </div>

          <div className="lg:border-l lg:border-ink/12 lg:pl-12">
            <p className="eyebrow flex items-center gap-2">
              <Mark tone="soft" /> Das empresas — não gastes
            </p>
            <div className="mt-5 space-y-0">
              {companies.map((id) => {
                const e = entityMeta(state, id);
                return (
                  <div
                    key={id}
                    className="flex items-baseline justify-between gap-4 border-b border-ink/[0.08] py-3"
                  >
                    <span className="flex items-center gap-2 font-display text-lg tracking-tight">
                      <Mark tone={e.tone} /> {e.short}
                    </span>
                    <span className="num text-lg font-semibold text-ink/80">
                      {(byEntity[id] ?? 0).toLocaleString("pt-PT")} Kz
                    </span>
                  </div>
                );
              })}
              {companies.length === 0 ? (
                <p className="py-3 text-sm text-ink/70">
                  Nenhuma empresa visível — usa Gerir nas tabs.
                </p>
              ) : (
                <TotalRow label="Total empresas" mark="soft">
                  <Money n={empresas} />
                </TotalRow>
              )}
            </div>
          </div>
        </div>
      </motion.section>

      <Sep />

      {/* Pessoal — faixa completa; empresas — 4 colunas iguais (não 5 esmagadas). */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.18, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="space-y-14"
      >
        <Col meta={ENTITY.pessoal}>
          <div className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {banks.map((a) => {
              const teu = ownLiquidityOf(state, a.id);
              const cust = custodyInAccount(state, a.id);
              return (
                <div key={a.id}>
                  <Row label={a.name} n={teu} currency={a.currency} />
                  {cust > 0 ? (
                    <p className="mt-0.5 text-[0.8rem] text-ink/65">
                      + {cust.toLocaleString("pt-PT")} Kz custódia (não é teu)
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
          <div className="mt-2 grid gap-x-10 gap-y-1 border-t-2 border-ink pt-4 sm:grid-cols-2 lg:grid-cols-3">
            <TotalCell label="Teu (próprio)" mark="pine" n={p.proprio} />
            <TotalCell label="Custódia" mark="soft" n={p.custodia} />
            <TotalCell label="Bruto nos bancos" mark="soft" n={p.dinheiro} />
            <TotalCell label="A receber" mark="pine" n={p.receber} tone="in" />
            <TotalCell
              label="Dívida própria"
              mark="rust"
              n={p.dividasOwn}
              tone="out"
            />
            <TotalCell
              label="Posição"
              mark="pine"
              n={posicao}
              tone={posicao >= 0 ? "in" : "out"}
            />
          </div>
        </Col>

        <div>
          <div className="section-head mb-8 !border-ink/20">
            <Mark tone="soft" />
            <h2 className="section-title">Empresas</h2>
            <span className="sep-line ml-2 hidden flex-1 sm:block" />
          </div>
          <div
            className={`grid gap-10 sm:grid-cols-2 xl:gap-12 ${
              companies.length >= 4 ? "xl:grid-cols-4" : companies.length === 3 ? "xl:grid-cols-3" : "xl:grid-cols-2"
            }`}
          >
            {companies.map((id) => {
              const e = entityMeta(state, id);
              const contas = state.accounts.filter((a) => a.entityId === id);
              return (
                <Col key={id} meta={e}>
                  {contas.map((a) => (
                    <Row
                      key={a.id}
                      label={shortAccountName(a.name, e.short)}
                      n={liquidityOf(state, a.id)}
                    />
                  ))}
                  <TotalRow label="Total" mark={e.tone}>
                    <Money n={byEntity[id] ?? 0} />
                  </TotalRow>
                  {id === "cw" && owner > 0 && (
                    <Row label="C/C Emanuel" n={owner} tone="in" />
                  )}
                  {id === "rove" && (
                    <Row label="Receita (decl.)" n={state.declared.roveRevenue} />
                  )}
                  {id === "rove" && (
                    <Row label="Lucro (decl.)" n={state.declared.roveProfit} />
                  )}
                  <Row label="Receita mês" n={receitaMes(state, id)} />
                  <Row label="Lucro mês" n={lucroMes(state, id)} />
                </Col>
              );
            })}
          </div>
        </div>
      </motion.div>

      <Sep />

      <Section
        title="Património líquido"
        mark="ink"
        hint="Dinheiro + bens + participações nas empresas + a receber − dívidas. A caixa das empresas não entra como «teu para gastar» — entra como participação."
        className="mt-0"
      >
        <div>
          <Row label="Dinheiro" n={p.dinheiro} />
          <Row label="Bens pessoais" n={p.bens} />
          <Row label="Participações nas empresas" n={p.participacoes} />
          <Row label="A receber" n={p.receber} tone="in" />
          <Row label="Dívidas" n={p.dividas} tone="out" />
          <TotalRow label="Total">
            <Money n={p.liquido} medium />
          </TotalRow>
        </div>
      </Section>

      <Sep />

      <Section
        title={`Fluxo ${monthLabel(state.month)}`}
        mark="pine"
        hint="Movimentos reais do mês — não o salário declarado. Transferências ≠ despesas."
        className="mt-0"
      >
        {fluxoVazio ? (
          <p className="text-sm text-ink/75">
            Ainda sem movimentos pessoais em {monthLabel(state.month)}.{" "}
            <Link to="/movimentos" className="border-b border-ink/30 text-ink hover:border-ink">
              Registar
            </Link>
          </p>
        ) : (
          <div>
            <Row to={`/movimentos?mes=${state.month}&tipo=entradas`} label="Entradas reais" n={fluxo.entradas} tone="in" />
            <Row to={`/movimentos?mes=${state.month}&tipo=despesas`} label="Despesas" n={fluxo.despesas} tone="out" />
            <Row to={`/movimentos?mes=${state.month}&tipo=transferencias`} label="Transferências" n={fluxo.transferencias} />
            <Row to={`/movimentos?mes=${state.month}&tipo=investimentos`} label="Investimentos" n={fluxo.investimentos} />
            <Row to={`/movimentos?mes=${state.month}&tipo=dividas`} label="Dívidas pagas" n={fluxo.dividasPagas} />
            <Row label="Interempresa" n={fluxo.interempresa} />
            <Row label="Reservado (aloc.)" n={fluxo.reservado} />
            <TotalRow label="Saldo do mês" mark="pine">
              <Money n={fluxoSaldo} tone={fluxoSaldo >= 0 ? "in" : "out"} medium />
            </TotalRow>
          </div>
        )}
      </Section>

      <Sep />
    </div>
  );
}

function Col({
  meta,
  children,
}: {
  meta: { short: string; path: string; tone: EntityTone; rail: string };
  children: ReactNode;
}) {
  return (
    <div className="entity-rail min-w-0" style={{ ["--rail" as string]: meta.rail }}>
      <div className="section-head !border-ink/20 !pb-2">
        <Mark tone={meta.tone} />
        <h2 className="min-w-0 truncate font-display text-lg font-semibold tracking-tight">
          {meta.short}
        </h2>
        <Link
          to={meta.path}
          className="ml-auto shrink-0 text-[0.8rem] text-ink/65 hover:text-ink"
        >
          abrir
        </Link>
      </div>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function Row({
  label,
  n,
  tone,
  to,
  currency,
}: {
  /** Abre o que explica este número. */
  to?: string;
  label: string;
  n: number;
  tone?: "in" | "out";
  currency?: string;
}) {
  return (
    <div className="ledger-row min-w-0">
      {to ? (
        <Link to={to} className="min-w-0 truncate border-b border-ink/25 text-ink hover:border-ink">
          {label}
        </Link>
      ) : (
        <span className="min-w-0 truncate text-ink/75">{label}</span>
      )}
      <span className="shrink-0 whitespace-nowrap">
        <Money n={n} tone={tone} currency={currency} />
      </span>
    </div>
  );
}

function TotalCell({
  label,
  n,
  mark,
  tone,
}: {
  label: string;
  n: number;
  mark: MarkTone;
  tone?: "in" | "out";
}) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-3 py-1">
      <span className="flex min-w-0 items-center gap-2 font-display text-sm font-semibold tracking-tight">
        <Mark tone={mark} />
        <span className="truncate">{label}</span>
      </span>
      <span className="shrink-0 whitespace-nowrap">
        <Money n={n} tone={tone} />
      </span>
    </div>
  );
}

/** Evita "Caixa PDS" sob o título PDS. */
function shortAccountName(name: string, entityShort: string) {
  const stripped = name
    .replace(new RegExp(`\\s*[—-]\\s*${entityShort}$`, "i"), "")
    .replace(new RegExp(`^Caixa\\s+${entityShort}$`, "i"), "Caixa")
    .replace(new RegExp(`\\s+${entityShort}$`, "i"), "")
    .trim();
  return stripped || name;
}
