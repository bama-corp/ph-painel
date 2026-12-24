import {
  cfoMetrics,
  companyMonthOutlook,
  fluxoMes,
  liquidityByEntity,
  plannedIncomeTotal,
  receitaMes,
  roveCounts,
  roveMrr,
  splitSalary,
  spendablePersonal,
} from "./engine";
import { entityShort } from "./labels";
import { monthLabel, roundKz } from "./money";
import type { AppState, EntityId } from "./types";
import { COMPANIES } from "./types";

export type KpiStatus = "ok" | "warn" | "bad";

export type ExecutiveCard = {
  id: string;
  title: string;
  value: number;
  /** Segunda métrica opcional (ex. atraso, por registar). */
  secondary?: number;
  secondaryLabel?: string;
  /** A segunda métrica é uma contagem (ex. clientes), não Kz. */
  secondaryIsCount?: boolean;
  /** Delta vs mês anterior (Kz), se calculável. */
  delta?: number | null;
  status: KpiStatus;
  href: string;
  /** Decisão que o cartão apoia. */
  decision: string;
  note?: string;
};

export type CloseItem = {
  id: string;
  label: string;
  ok: boolean;
  href: string;
  detail?: string;
};

/** Desloca `YYYY-MM` por `delta` meses. */
export function shiftMonth(ym: string, delta: number): string {
  const [y0, m0] = ym.split("-").map(Number);
  const d = new Date(y0, (m0 || 1) - 1 + delta, 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/** Janela de meses terminando em `endMonth` (mais antigo → mais recente). */
export function monthWindow(endMonth: string, count: number): string[] {
  const n = Math.max(1, count);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(shiftMonth(endMonth, -i));
  return out;
}

export type PersonalFlowPoint = {
  month: string;
  label: string;
  entradas: number;
  despesas: number;
  investimentos: number;
  dividasPagas: number;
  saldo: number;
};

/** Série do fluxo pessoal (ledger) para analytics. */
export function personalFlowSeries(
  state: AppState,
  months = 6,
  endMonth = state.month,
): PersonalFlowPoint[] {
  return monthWindow(endMonth, months).map((month) => {
    const f = fluxoMes(state, month);
    const saldo = roundKz(f.entradas - f.despesas - f.investimentos - f.dividasPagas);
    return {
      month,
      label: monthLabel(month),
      entradas: f.entradas,
      despesas: f.despesas,
      investimentos: f.investimentos,
      dividasPagas: f.dividasPagas,
      saldo,
    };
  });
}

export type CompanyMatrixRow = {
  entityId: Exclude<EntityId, "pessoal">;
  caixa: number;
  receita: number;
  desp: number;
  lucroRegistado: number;
  lucroEsperado: number;
  porRegistar: number;
  ownerDue: number;
  equity: number;
};

/** Matriz do mês: uma linha por empresa. */
export function companiesMonthMatrix(
  state: AppState,
  month = state.month,
): CompanyMatrixRow[] {
  return COMPANIES.map((entityId) => {
    const o = companyMonthOutlook(state, entityId, month);
    return {
      entityId,
      caixa: liquidityByEntity(state, entityId),
      receita: o.receita,
      desp: o.desp,
      lucroRegistado: o.lucroRegistado,
      lucroEsperado: o.lucroEsperado,
      porRegistar: o.porRegistar,
      ownerDue: o.ownerDue,
      equity: o.equity,
    };
  });
}

export type CompanyRevenuePoint = {
  month: string;
  label: string;
  byEntity: Record<Exclude<EntityId, "pessoal">, number>;
  total: number;
};

/** Receita registada por empresa ao longo dos meses. */
export function companiesRevenueSeries(
  state: AppState,
  months = 6,
  endMonth = state.month,
): CompanyRevenuePoint[] {
  return monthWindow(endMonth, months).map((month) => {
    const byEntity = Object.fromEntries(
      COMPANIES.map((id) => [id, receitaMes(state, id, month)]),
    ) as Record<Exclude<EntityId, "pessoal">, number>;
    const total = roundKz(COMPANIES.reduce((s, id) => s + byEntity[id], 0));
    return { month, label: monthLabel(month), byEntity, total };
  });
}

export function pluralAnalyticsSnapshot(state: AppState) {
  return {
    mrr: roveMrr(state),
    counts: roveCounts(state),
  };
}

function lucroStatus(lucroEsperado: number, porRegistar: number): KpiStatus {
  if (lucroEsperado < -0.001) return "bad";
  if (porRegistar > 1) return "warn";
  return "ok";
}

/**
 * Até 12 cartões executivos — status orientado a decisão (não vanity metrics).
 */
export function buildExecutiveCards(state: AppState, month = state.month): ExecutiveCard[] {
  const m = cfoMetrics(state);
  const prev = shiftMonth(month, -1);
  const planned = plannedIncomeTotal(state);
  const split = splitSalary(planned, state.rules);
  const tectoGasto = split.despesas + split.lazer;
  const gastavel = spendablePersonal(state);
  const fluxo = fluxoMes(state, month);
  const fluxoSaldo = roundKz(
    fluxo.entradas - fluxo.despesas - fluxo.investimentos - fluxo.dividasPagas,
  );

  const hrefByCompany: Record<(typeof COMPANIES)[number], string> = {
    cw: "/pds",
    rove: "/plural",
    picasso: "/picasso",
    ph: "/ph",
  };

  const companyCards: ExecutiveCard[] = COMPANIES.map((id) => {
    const o = companyMonthOutlook(state, id, month);
    const prevO = companyMonthOutlook(state, id, prev);
    return {
      id: `lucro-${id}`,
      title: `${entityShort(id)} · lucro esp.`,
      value: o.lucroEsperado,
      secondary: o.porRegistar > 1 ? o.porRegistar : undefined,
      secondaryLabel: o.porRegistar > 1 ? "por registar" : undefined,
      delta: roundKz(o.lucroEsperado - prevO.lucroEsperado),
      status: lucroStatus(o.lucroEsperado, o.porRegistar),
      href: hrefByCompany[id],
      decision:
        o.porRegistar > 1
          ? "Regista os custos planeados deste mês."
          : o.lucroEsperado < 0
            ? "Corta custo ou sobe receita."
            : "Mantém ou avalia retirada.",
      note: `Registado ${o.lucroRegistado.toLocaleString("pt-PT")} Kz`,
    };
  });

  const plural = pluralAnalyticsSnapshot(state);
  const mrrGap = roundKz(Math.abs(plural.mrr - (state.declared?.roveRevenue ?? 0)));
  const atraso = plural.counts.em_atraso ?? 0;
  let mrrStatus: KpiStatus = "ok";
  if (atraso >= 3 || mrrGap > 5_000) mrrStatus = "bad";
  else if (atraso >= 1 || mrrGap > 1_000) mrrStatus = "warn";

  const ownerMax = Math.max(...COMPANIES.map((id) => companyMonthOutlook(state, id, month).ownerDue), 0);
  let ccStatus: KpiStatus = "ok";
  if (ownerMax > 100_000) ccStatus = "bad";
  else if (ownerMax > 1) ccStatus = "warn";

  let alocStatus: KpiStatus = "ok";
  if (m.alocavel > 50_000) alocStatus = "bad";
  else if (m.alocavel > 1) alocStatus = "warn";

  let gastStatus: KpiStatus = "ok";
  if (tectoGasto > 0 && gastavel + 0.001 < tectoGasto * 0.25) gastStatus = "bad";
  else if (tectoGasto > 0 && gastavel + 0.001 < tectoGasto * 0.6) gastStatus = "warn";

  let ownStatus: KpiStatus = "ok";
  if (m.liquidezPropria < split.obrigacoes && split.obrigacoes > 0) ownStatus = "bad";
  else if (m.liquidezPropria < split.obrigacoes * 2 && split.obrigacoes > 0) ownStatus = "warn";

  let patStatus: KpiStatus = "ok";
  if (m.patrimonioLiquido < 0) patStatus = "bad";
  else if (m.dividaPropria > m.liquidezPropria * 0.5 && m.dividaPropria > 1) patStatus = "warn";

  const cards: ExecutiveCard[] = [
    {
      id: "proprio",
      title: "Liquidez própria",
      value: m.liquidezPropria,
      delta: fluxoSaldo,
      status: ownStatus,
      href: "/contas",
      decision: "Posso operar este mês sem tocar custódia?",
      note:
        m.custodia > 1
          ? `Custódia ${m.custodia.toLocaleString("pt-PT")} Kz fora · Δ fluxo mês`
          : "Δ = saldo fluxo do mês",
    },
    {
      id: "gastavel",
      title: "Gastável",
      value: gastavel,
      secondary: tectoGasto > 0 ? tectoGasto : undefined,
      secondaryLabel: tectoGasto > 0 ? "tecto desp+lazer" : undefined,
      status: gastStatus,
      href: "/decisao",
      decision: "Posso gastar hoje sem invadir reserva?",
    },
    {
      id: "alocavel",
      title: "Alocável",
      value: m.alocavel,
      status: alocStatus,
      href: "/orcamento",
      decision: m.alocavel > 1 ? "Meter ou distribuir esta entrada." : "Tudo com função.",
    },
    {
      id: "custodia",
      title: "Custódia",
      value: m.custodia,
      status: m.custodia > 1 ? "warn" : "ok",
      href: "/contas",
      decision: "Não é teu — não gastes.",
      note: m.custodia > 1 ? "Misturado nos bancos" : "Nada em custódia",
    },
    {
      id: "patrimonio",
      title: "Património líquido",
      value: m.patrimonioLiquido,
      status: patStatus,
      href: "/eu",
      decision: "Estou a enriquecer ou a endividar-me?",
    },
    {
      id: "caixa-empresas",
      title: "Caixa empresas",
      value: m.empresa,
      status: m.empresa < 1 ? "warn" : "ok",
      href: "/analytics",
      decision: "Buffer ops — adiar retirada se apertar.",
    },
    ...companyCards,
    {
      id: "mrr",
      title: "Plural MRR",
      value: plural.mrr,
      secondary: atraso > 0 ? atraso : undefined,
      secondaryLabel: atraso === 1 ? "cliente em atraso" : "clientes em atraso",
      secondaryIsCount: true,
      status: mrrStatus,
      href: "/plural",
      decision: atraso > 0 ? "Cobrar ou suspender no Plural." : "MRR estável — confirma sync.",
      note:
        mrrGap > 1
          ? `Gap vs declarado ${mrrGap.toLocaleString("pt-PT")} Kz`
          : undefined,
    },
    {
      id: "cc-dono",
      title: "C/C dono (máx.)",
      value: ownerMax,
      status: ccStatus,
      href: "/pds",
      decision: ownerMax > 1 ? "Reembolsar ou formalizar empréstimo." : "Sem dívida dono↔empresa.",
    },
  ];

  // Garantir ≤12: proprio, gastavel, alocavel, custodia, patrimonio, caixa-empresas,
  // 4 lucros empresa, mrr, cc = 12. companyCards is 4 → total 6+4+2=12.
  return cards.slice(0, 12);
}

/** Checklist de fecho do mês — gaps que bloqueiam leitura honesta. */
export function monthCloseChecklist(state: AppState, month = state.month): CloseItem[] {
  const m = cfoMetrics(state);
  const fluxo = fluxoMes(state, month);
  const planned = plannedIncomeTotal(state);
  const rendaGap = roundKz(Math.abs(fluxo.entradas - planned));
  const matrix = companiesMonthMatrix(state, month);
  const plural = pluralAnalyticsSnapshot(state);
  const mrrGap = roundKz(Math.abs(plural.mrr - (state.declared?.roveRevenue ?? 0)));
  const porRegistarTot = roundKz(matrix.reduce((s, r) => s + r.porRegistar, 0));
  const ownerMax = Math.max(...matrix.map((r) => r.ownerDue), 0);

  return [
    {
      id: "alocar",
      label: "Capital próprio sem bolso",
      ok: m.alocavel <= 1,
      href: "/orcamento",
      detail: m.alocavel > 1 ? `${m.alocavel.toLocaleString("pt-PT")} Kz alocável` : undefined,
    },
    {
      id: "renda",
      label: "Entradas ≈ fontes de renda",
      ok: planned <= 0 || rendaGap <= 1_000,
      href: "/orcamento",
      detail: rendaGap > 1_000 ? `Gap ${rendaGap.toLocaleString("pt-PT")} Kz` : undefined,
    },
    {
      id: "recorrentes",
      label: "Recorrentes registados (empresas)",
      ok: porRegistarTot <= 1,
      href: "/movimentos",
      detail:
        porRegistarTot > 1 ? `Por registar ${porRegistarTot.toLocaleString("pt-PT")} Kz` : undefined,
    },
    {
      id: "plural-mrr",
      label: "MRR Plural ≈ receita declarada",
      ok: mrrGap <= 1_000,
      href: "/plural",
      detail: mrrGap > 1_000 ? `Gap ${mrrGap.toLocaleString("pt-PT")} Kz` : undefined,
    },
    {
      id: "atraso",
      label: "Clientes Plural em atraso",
      ok: (plural.counts.em_atraso ?? 0) === 0,
      href: "/plural",
      detail:
        (plural.counts.em_atraso ?? 0) > 0
          ? `${plural.counts.em_atraso} em atraso`
          : undefined,
    },
    {
      id: "cc",
      label: "C/C dono sob controlo",
      ok: ownerMax <= 1,
      href: "/pds",
      detail: ownerMax > 1 ? `${ownerMax.toLocaleString("pt-PT")} Kz` : undefined,
    },
  ];
}
