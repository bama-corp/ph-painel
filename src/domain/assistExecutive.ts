/**
 * Assistente Financeiro Executivo (estilo JARVIS corporativo).
 * Só usa o ledger PH + Plural espelhado. Lacunas (folha, estoque, tributos…) são explícitas.
 */
import {
  buildExecutiveCards,
  companiesMonthMatrix,
  monthCloseChecklist,
  shiftMonth,
} from "./analytics";
import {
  buildAlerts,
  cfoMetrics,
  companyMonthOutlook,
  fluxoMes,
  partiesSum,
  partyOf,
  plannedIncomeTotal,
  splitSalary,
} from "./engine";
import { entityShort } from "./labels";
import { monthLabel, roundKz } from "./money";
import type { AppState } from "./types";
import { COMPANIES } from "./types";

function fold(s: string) {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function fmt(n: number) {
  return n.toLocaleString("pt-PT", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

const PLAN_Q =
  "Deseja que eu transforme as ações recomendadas em um plano com responsáveis, prazos e indicadores de acompanhamento?";

const GAPS_BASE = [
  "Sem folha de pagamento, estoque ou calendário de tributos no PH.",
  "Sem previsão bancária formal 30/60/90 — só proxy a partir de liquidez + plano + vencimentos Plural.",
  "Aging de recebíveis limitados a parties a receber + clientes Plural (nextPayment).",
];

export type ExecTopic =
  | "briefing"
  | "caixa"
  | "margem"
  | "inadimplencia"
  | "orcamento"
  | "simulacao"
  | "pagar_semana"
  | "alertas_exec";

/** Deteta se a pergunta pede análise executiva (não só um número). */
export function isExecutiveQuery(text: string): boolean {
  const f = fold(text);
  return (
    /\b(briefing|diretoria|executivo|jarvis|saude\s+financeira|como\s+estou)\b/.test(f) ||
    /\b(caixa|runway|30\s*\/?\s*60\s*\/?\s*90|proximos?\s+\d+\s*dias)\b/.test(f) ||
    /\b(margem|porque\s+(a\s+)?margem|lucro\s+caiu|queda\s+(de\s+)?lucro)\b/.test(f) ||
    /\b(inadimpl\w*|atraso|aging|risco\s+de\s+cobranca|quais\s+clientes)\b/.test(f) ||
    /\b(or[cç]ado|realizado|fora\s+do\s+or[cç]amento|estouro)\b/.test(f) ||
    /\b(simula|reduzir\s+\d+\s*%|impacto\s+de\s+reduzir)\b/.test(f) ||
    /\b(contas?\s+a\s+pagar|priorizar\s+(esta\s+)?semana|o\s+que\s+pagar)\b/.test(f) ||
    /\b(cria(r)?\s+alertas?|monitorar\s+risco)\b/.test(f)
  );
}

export function scoreExecutiveTopic(text: string): { topic: ExecTopic; score: number } | null {
  const f = fold(text);
  const scores: Record<ExecTopic, number> = {
    briefing: 0,
    caixa: 0,
    margem: 0,
    inadimplencia: 0,
    orcamento: 0,
    simulacao: 0,
    pagar_semana: 0,
    alertas_exec: 0,
  };
  if (/\b(briefing|diretoria|executivo|resumo\s+executivo|saude\s+financeira|como\s+estou|situacao)\b/.test(f))
    scores.briefing += 12;
  if (/\b(caixa|runway|30|60|90|liquidez\s+futura|proximos?\s+dias)\b/.test(f)) scores.caixa += 11;
  if (/\b(margem|lucro\s+caiu|queda|porque.*lucro|variacao\s+de\s+lucro)\b/.test(f)) scores.margem += 11;
  if (/\b(inadimpl\w*|atraso|aging|risco\s+de\s+cobranca|clientes?\s+risco)\b/.test(f))
    scores.inadimplencia += 11;
  if (/\b(or[cç]ado|realizado|fora\s+do\s+or[cç]amento|estouro|gap\s+de\s+renda)\b/.test(f))
    scores.orcamento += 10;
  if (/\b(simula|reduzir\s+\d+|impacto\s+de)\b/.test(f)) scores.simulacao += 12;
  if (/\b(contas?\s+a\s+pagar|priorizar|o\s+que\s+pagar|esta\s+semana)\b/.test(f))
    scores.pagar_semana += 10;
  if (/\b(cria(r)?\s+alertas?|monitorar|risco\s+de\s+caixa)\b/.test(f)) scores.alertas_exec += 10;

  const ranked = (Object.keys(scores) as ExecTopic[])
    .map((topic) => ({ topic, score: scores[topic] }))
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best || best.score < 8) return null;
  return best;
}

function section(title: string, body: string) {
  return `## ${title}\n${body.trim()}`;
}

/** Tabela markdown + bloco ```bars para o AssistRichText. */
export function metricTable(rows: [string, string][]) {
  const lines = [
    "| Métrica | Valor |",
    "| --- | ---: |",
    ...rows.map(([k, v]) => `| **${k}** | ${v} |`),
  ];
  return lines.join("\n");
}

export function metricBars(rows: { label: string; value: number }[]) {
  const body = rows.map((r) => `${r.label}|${roundKz(r.value)}`).join("\n");
  return ["```bars", body, "```"].join("\n");
}

function wrapAnalysis(parts: {
  situacao: string;
  evidencias: string;
  causas: string;
  impacto: string;
  risco: string;
  acoes: string;
  proximos: string;
  gaps?: string[];
  visual?: string;
}): string {
  const gaps = parts.gaps?.length ? parts.gaps : GAPS_BASE.slice(0, 2);
  const chunks = [
    section("Situação", parts.situacao),
    parts.visual || "",
    section("Evidências", parts.evidencias),
    section("Causas prováveis", parts.causas),
    section("Impacto financeiro", parts.impacto),
    section("Risco ou oportunidade", parts.risco),
    section("Ações recomendadas (priorizadas)", parts.acoes),
    section("Próximos passos e acompanhamento", parts.proximos),
    section(
      "Lacunas de dados",
      gaps.map((g) => `· ${g}`).join("\n"),
    ),
    "— Factos do ledger (**não** hipóteses). Confirma sempre antes de pagar, cobrar ou lançar.",
    PLAN_Q,
  ].filter((x) => x.trim().length > 0);
  return chunks.join("\n\n");
}

function confidenceLabel(c: "alta" | "média" | "baixa") {
  return `confiança ${c}`;
}

export function formatExecutiveBriefing(state: AppState): string {
  const mes = monthLabel(state.month);
  const m = cfoMetrics(state);
  const cards = buildExecutiveCards(state);
  const bad = cards.filter((c) => c.status === "bad");
  const warn = cards.filter((c) => c.status === "warn");
  const close = monthCloseChecklist(state).filter((c) => !c.ok);
  const alerts = buildAlerts(state).filter((a) => a.tone === "bad" || a.tone === "warn");

  return wrapAnalysis({
    situacao: `Briefing executivo · **${mes}** (asOf ${state.asOf}).\nSaúde: **${bad.length}** cartões em acção · **${warn.length}** em atenção · fecho com **${close.length}** item(ns) aberto(s).`,
    visual: [
      metricTable([
        ["Liquidez própria", `${fmt(m.liquidezPropria)} Kz`],
        ["Gastável", `${fmt(m.gastavel)} Kz`],
        ["Alocável", `${fmt(m.alocavel)} Kz`],
        ["Património líquido", `${fmt(m.patrimonioLiquido)} Kz`],
        ["Custódia", `${fmt(m.custodia)} Kz`],
        ["Caixa empresas", `${fmt(m.empresa)} Kz`],
      ]),
      "",
      metricBars([
        { label: "Liquidez própria", value: m.liquidezPropria },
        { label: "Gastável", value: m.gastavel },
        { label: "Alocável", value: m.alocavel },
        { label: "Custódia", value: m.custodia },
        { label: "Empresas", value: m.empresa },
      ]),
    ].join("\n"),
    evidencias: [
      `· Liquidez própria: **${fmt(m.liquidezPropria)} Kz** (contas pessoais − custódia)`,
      `· Gastável: **${fmt(m.gastavel)} Kz** · Alocável: **${fmt(m.alocavel)} Kz**`,
      `· Património líquido: **${fmt(m.patrimonioLiquido)} Kz** · Custódia: **${fmt(m.custodia)} Kz**`,
      `· Caixa empresas: **${fmt(m.empresa)} Kz**`,
      bad.length
        ? `· Acção: ${bad.map((c) => c.title).join("; ")}`
        : "· Sem cartões vermelhos no executivo",
      alerts.length ? `· Alertas motor: **${alerts.length}**` : "· Sem alertas bad/warn",
    ].join("\n"),
    causas:
      close.length > 0
        ? `Hipótese: fecho incompleto distorce lucro — ${close.map((c) => c.label).join("; ")} (${confidenceLabel("média")}).`
        : m.alocavel > 1
          ? `Hipótese: capital próprio sem função (**alocável > 0**) reduz clareza de gasto (${confidenceLabel("alta")}).`
          : `Hipótese: posição estável no mês corrente (${confidenceLabel("média")} — sem série longa de património).`,
    impacto: `Caixa operacional pessoal ≈ **${fmt(m.liquidezPropria)} Kz**; gastável limitado a **${fmt(m.gastavel)} Kz**. Empresas são buffer separado (**${fmt(m.empresa)} Kz**) — **não** misturar.`,
    risco:
      bad.length > 0
        ? `Risco: decisões com **${bad.length}** KPI(s) em vermelho — priorizar fecho e Plural.`
        : `Oportunidade: checklist limpa → reunião de fecho / retirada formal se lucro esperado positivo.`,
    acoes: [
      bad.length ? `1. Resolver cartões em acção (Analytics) — dono — já.` : `1. Manter disciplina de bolsos — dono.`,
      close.length ? `2. Fechar: ${close[0]?.label} → ${close[0]?.href}` : `2. Rever Analytics / Decisão esta semana.`,
      `3. Não pagar/cobrar/lançar sem confirmação no Assistente ou Registo.`,
    ].join("\n"),
    proximos: `Acompanhar: **Analytics** · Fecho do mês · Plural sync. Próximo checkpoint: fim de **${mes}**.`,
    gaps: GAPS_BASE,
  });
}

/** Proxy 30/60/90 — transparente sobre limitações. */
export function formatCashRunway(state: AppState): string {
  const mes = monthLabel(state.month);
  const m = cfoMetrics(state);
  const planned = plannedIncomeTotal(state);
  const split = splitSalary(planned, state.rules);
  const burnMensal = roundKz(split.obrigacoes + split.despesas + split.lazer);
  const divida = partiesSum(state, "pessoal", "pagar", "own");
  const receber = partiesSum(state, "pessoal", "receber", "own");
  const proprio = m.liquidezPropria;

  const d30 = roundKz(proprio + planned / 3 - burnMensal - Math.min(divida, burnMensal * 0.25));
  const d60 = roundKz(proprio + (planned * 2) / 3 - burnMensal * 2);
  const d90 = roundKz(proprio + planned - burnMensal * 3);

  return wrapAnalysis({
    situacao: `Caixa pessoal (proxy 30/60/90) · ${mes}.\nPonto de partida: liquidez própria ${fmt(proprio)} Kz.`,
    evidencias: [
      `· Próprio: ${fmt(proprio)} Kz (fonte: personalOwnLiquidity · asOf ${state.asOf})`,
      `· Renda planeada/mês: ${fmt(planned)} Kz (fontes activas / equiv. mensal)`,
      `· Burn plano (obrigações+desp+lazer): ${fmt(burnMensal)} Kz/mês`,
      `· Dívida própria: ${fmt(divida)} Kz · A receber: ${fmt(receber)} Kz`,
      `· Proxy 30d: ${fmt(d30)} Kz · 60d: ${fmt(d60)} Kz · 90d: ${fmt(d90)} Kz`,
      `· Caixa empresas (não somada ao proxy): ${fmt(m.empresa)} Kz`,
    ].join("\n"),
    causas: `Premissa do modelo: entra ~renda planeada e sai ~burn das %. Cobranças e pagamentos reais podem desviar (${confidenceLabel("baixa")} a ${confidenceLabel("média")}).`,
    impacto:
      d30 < 0
        ? `Em ~30 dias o proxy fica negativo (${fmt(d30)} Kz) — risco de caixa pessoal.`
        : `Buffer 30d positivo (${fmt(d30)} Kz) no modelo; 90d ${fmt(d90)} Kz.`,
    risco:
      d60 < burnMensal
        ? `Risco: runway curto se a renda planeada falhar — não gastar reserva/investimento.`
        : `Oportunidade: margem para reforçar reserva se o realizado acompanhar o plano.`,
    acoes: [
      `1. Confirmar entradas reais do mês no Registo (vs fontes) — dono — esta semana.`,
      divida > 1 ? `2. Priorizar dívida própria ${fmt(divida)} Kz em Contas — dono.` : `2. Manter dívidas a zero.`,
      receber > 1 ? `3. Cobrar a receber ${fmt(receber)} Kz (só após confirmares) — dono.` : `3. Sem a receber material.`,
      `4. Empresas: retirar só com kind correcto (pró-labore/distribuição) — nunca misturar.`,
    ].join("\n"),
    proximos: `Rever proxy no fecho de ${mes}. Actualizar fontes se o realizado divergir > 1 000 Kz.`,
    gaps: [
      ...GAPS_BASE,
      "Proxy não é extracto bancário futuro — é cenário a partir do plano.",
    ],
  });
}

export function formatMarginAnalysis(state: AppState): string {
  const mes = monthLabel(state.month);
  const prev = shiftMonth(state.month, -1);
  const rows = COMPANIES.map((id) => {
    const cur = companyMonthOutlook(state, id, state.month);
    const ant = companyMonthOutlook(state, id, prev);
    return {
      id,
      name: entityShort(id),
      cur,
      ant,
      delta: roundKz(cur.lucroEsperado - ant.lucroEsperado),
    };
  });
  const worst = [...rows].sort((a, b) => a.delta - b.delta)[0]!;
  const evid = rows
    .map(
      (r) =>
        `· ${r.name}: lucro esp. ${fmt(r.cur.lucroEsperado)} Kz (ant. ${fmt(r.ant.lucroEsperado)}) · Δ ${fmt(r.delta)} · receita ${fmt(r.cur.receita)} · por registar ${fmt(r.cur.porRegistar)}`,
    )
    .join("\n");

  return wrapAnalysis({
    situacao: `Variação de lucro esperado · ${mes} vs ${monthLabel(prev)}.`,
    evidencias: evid,
    causas:
      worst.cur.porRegistar > 1
        ? `Hipótese dominante em ${worst.name}: custos planeados ainda não registados (porRegistar ${fmt(worst.cur.porRegistar)} Kz) — lucro registado pode enganar (${confidenceLabel("alta")}).`
        : worst.delta < 0
          ? `Hipótese: ${worst.name} com Δ ${fmt(worst.delta)} Kz — queda de receita e/ou subida de desp (${confidenceLabel("média")}).`
          : `Hipótese: sem queda material de lucro esperado no conjunto (${confidenceLabel("média")}).`,
    impacto: `Pior Δ: ${worst.name} (${fmt(worst.delta)} Kz). Impacto em capacidade de retirada / buffer.`,
    risco:
      worst.cur.lucroEsperado < 0
        ? `Risco: ${worst.name} com lucro esperado negativo.`
        : `Oportunidade: onde Δ > 0, avaliar formalizar pró-labore/distribuição com confirmação.`,
    acoes: [
      `1. Em ${worst.name}: se porRegistar > 0, registar recorrentes do mês — dono — antes de decidir retirada.`,
      `2. Comparar receita registada vs operação (Plural/PDS) — dono.`,
      `3. Não cancelar serviços nem pagar com base só neste Δ — confirmar no Registo.`,
    ].join("\n"),
    proximos: `Matriz empresas em /analytics · outlook por empresa. Checkpoint: fecho ${mes}.`,
  });
}

export function formatInadimplencia(state: AppState): string {
  const mes = monthLabel(state.month);
  const liveAtraso = state.roveClients
    .map((c) => {
      if (!c.nextPayment) return { c, days: 9999, late: c.status === "em_atraso" };
      const due = new Date(c.nextPayment + "T12:00:00").getTime();
      const now = new Date(state.asOf + "T12:00:00").getTime();
      const days = Math.round((due - now) / 86400000);
      return { c, days, late: days < 0 };
    })
    .filter((x) => x.late)
    .sort((a, b) => a.days - b.days || b.c.price - a.c.price);

  const receber = state.parties
    .filter((p) => p.entityId === "pessoal" && p.side === "receber" && p.ownership === "own")
    .map((p) => ({ name: p.name, due: partyOf(state, p.id) }))
    .filter((p) => p.due > 1)
    .sort((a, b) => b.due - a.due);

  const riscoKz = roundKz(
    liveAtraso.reduce((s, x) => s + x.c.price, 0) + receber.reduce((s, p) => s + p.due, 0),
  );

  const evidClientes =
    liveAtraso.length === 0
      ? "· Sem clientes Plural com nextPayment vencido (asOf)."
      : liveAtraso
          .slice(0, 8)
          .map(
            (x) =>
              `· ${x.c.name}: ${fmt(x.c.price)} Kz · venceu ${x.c.nextPayment} (${Math.abs(x.days)}d) · ${x.c.product}`,
          )
          .join("\n");

  const evidReceber =
    receber.length === 0
      ? "· Sem a receber pessoal material."
      : receber
          .slice(0, 6)
          .map((p) => `· ${p.name}: ${fmt(p.due)} Kz (party a receber)`)
          .join("\n");

  return wrapAnalysis({
    situacao: `Risco de cobrança · ${mes} (asOf ${state.asOf}). Exposição estimada ${fmt(riscoKz)} Kz.`,
    evidencias: `${evidClientes}\n${evidReceber}\n· Fonte: roveClients + parties (não há aging 30/60/90 formal).`,
    causas: `Hipótese: atraso operacional Plural e/ou crédito pessoal sem data de cobrança (${confidenceLabel("média")}).`,
    impacto: `Caixa Plural/pessoal adiada ≈ ${fmt(riscoKz)} Kz se nada for cobrado.`,
    risco:
      liveAtraso.length >= 3
        ? `Risco alto de concentração de atrasos (${liveAtraso.length} clientes).`
        : liveAtraso.length > 0 || receber.length > 0
          ? `Risco moderado — priorizar top exposições.`
          : `Oportunidade: carteira limpa; focar retenção.`,
    acoes: [
      liveAtraso[0]
        ? `1. Rever ${liveAtraso[0].c.name} no Plural (cobrar/suspender) — confirmar antes de actuar — dono.`
        : `1. Manter monitorização semanal de vencimentos — dono.`,
      receber[0]
        ? `2. Cobrar ${receber[0].name} (${fmt(receber[0].due)} Kz) via Contas — só após confirmares.`
        : `2. Sem cobrança pessoal urgente.`,
      `3. Não lançar receita no PH até pagamento real (cliente ≠ caixa).`,
    ].join("\n"),
    proximos: `/plural · Contas a receber. Rever semanalmente atrasos.`,
    gaps: [
      "Sem scoring de crédito nem histórico de incumprimento além do status actual.",
      ...GAPS_BASE.slice(0, 2),
    ],
  });
}

export function formatBudgetVsActual(state: AppState): string {
  const mes = monthLabel(state.month);
  const fluxo = fluxoMes(state);
  const planned = plannedIncomeTotal(state);
  const gapRenda = roundKz(fluxo.entradas - planned);
  const matrix = companiesMonthMatrix(state);
  const evidEmp = matrix
    .map(
      (r) =>
        `· ${entityShort(r.entityId)}: desp ${fmt(r.desp)} vs planeado implícito (porRegistar ${fmt(r.porRegistar)}) · lucro esp. ${fmt(r.lucroEsperado)}`,
    )
    .join("\n");

  return wrapAnalysis({
    situacao: `Orçado vs realizado · ${mes}.`,
    evidencias: [
      `· Renda planeada (fontes): ${fmt(planned)} Kz`,
      `· Entradas reais pessoais: ${fmt(fluxo.entradas)} Kz · gap ${fmt(gapRenda)} Kz`,
      `· Despesas pessoais: ${fmt(fluxo.despesas)} Kz · dívidas pagas ${fmt(fluxo.dividasPagas)} Kz`,
      evidEmp,
    ].join("\n"),
    causas:
      Math.abs(gapRenda) > 1_000
        ? `Hipótese: fontes desactualizadas ou receita pessoal por registar (${confidenceLabel("alta")}).`
        : `Hipótese: renda alinhada; pressão pode estar em porRegistar das empresas (${confidenceLabel("média")}).`,
    impacto: `Desvio de renda ${fmt(gapRenda)} Kz afecta tectos das % e Meter.`,
    risco:
      matrix.some((r) => r.porRegistar > 1)
        ? `Risco: lucro registado optimista enquanto houver porRegistar.`
        : `Oportunidade: base limpa para fecho.`,
    acoes: [
      Math.abs(gapRenda) > 1_000
        ? `1. Actualizar fontes ou registar receita em falta — Orçamento/Registo — dono.`
        : `1. Manter fontes; confirmar mês seguinte.`,
      `2. Registar recorrentes com porRegistar > 0 — páginas empresa — dono.`,
      `3. Qualquer corte de despesa: simular antes; confirmar lançamento.`,
    ].join("\n"),
    proximos: `Fecho checklist em /analytics. Gap renda meta < 1 000 Kz.`,
  });
}

export function formatCostCutSimulation(state: AppState, pct = 10): string {
  const mes = monthLabel(state.month);
  const p = Math.min(50, Math.max(1, pct)) / 100;
  const rows = COMPANIES.map((id) => {
    const o = companyMonthOutlook(state, id);
    const cut = roundKz(o.desp * p);
    const lucroSim = roundKz(o.lucroEsperado + cut);
    return { name: entityShort(id), o, cut, lucroSim };
  });
  const totalCut = roundKz(rows.reduce((s, r) => s + r.cut, 0));
  const fluxo = fluxoMes(state);
  const cutPessoal = roundKz(fluxo.despesas * p);

  return wrapAnalysis({
    situacao: `Simulação: reduzir ${pct}% das despesas registadas do mês · ${mes}.\nIsto é cenário — não aplica lançamentos.`,
    evidencias: [
      `· Corte potencial pessoal: ${fmt(cutPessoal)} Kz (sobre despesas ${fmt(fluxo.despesas)})`,
      ...rows.map(
        (r) =>
          `· ${r.name}: desp ${fmt(r.o.desp)} → corte ${fmt(r.cut)} · lucro esp. ${fmt(r.o.lucroEsperado)} → ${fmt(r.lucroSim)}`,
      ),
      `· Corte total empresas (soma): ${fmt(totalCut)} Kz`,
    ].join("\n"),
    causas: `Premissa: corte linear nas despesas já registadas; não distingue fixo/variável com rigor em todas as entidades (${confidenceLabel("baixa")}).`,
    impacto: `Melhoria teórica de lucro esperado ≈ ${fmt(totalCut + cutPessoal)} Kz se o corte for real e sustentável.`,
    risco: `Risco: cortar custo variável que sustenta receita (Plural/PDS). Oportunidade: se for desperdício puro.`,
    acoes: [
      `1. Identificar 2–3 linhas de despesa candidatas no Registo — dono — esta semana.`,
      `2. Validar se são variáveis sem impacto em MRR/receita — dono.`,
      `3. Só depois propor lançamento/ajuste — o Assistente pede confirmação.`,
    ].join("\n"),
    proximos: `Se quiseres, pede «plano com responsáveis» para o corte. Nada é gravado automaticamente.`,
    gaps: [
      "Simulação não lê natureza de cada linha em Picasso/PH com a mesma profundidade do PDS.",
      ...GAPS_BASE.slice(0, 1),
    ],
  });
}

export function formatPayPriorityWeek(state: AppState): string {
  const mes = monthLabel(state.month);
  const m = cfoMetrics(state);
  const dividas = state.parties
    .filter((p) => p.entityId === "pessoal" && p.side === "pagar" && p.ownership === "own")
    .map((p) => ({ name: p.name, due: partyOf(state, p.id) }))
    .filter((p) => p.due > 1)
    .sort((a, b) => b.due - a.due);
  const custody = state.parties
    .filter((p) => p.ownership === "custody")
    .map((p) => ({ name: p.name, due: partyOf(state, p.id) }))
    .filter((p) => p.due > 1);

  return wrapAnalysis({
    situacao: `Prioridade de saídas · semana corrente · ${mes}.`,
    evidencias: [
      `· Gastável: ${fmt(m.gastavel)} Kz · Próprio: ${fmt(m.liquidezPropria)} Kz`,
      dividas.length
        ? dividas.map((d) => `· Dívida própria: ${d.name} ${fmt(d.due)} Kz`).join("\n")
        : "· Sem dívida própria material",
      custody.length
        ? `· Custódia (devolver): ${custody.map((c) => `${c.name} ${fmt(c.due)}`).join("; ")}`
        : "· Sem custódia material",
    ].join("\n"),
    causas: `Priorização por impacto em liquidez própria (sem datas de factura no ledger).`,
    impacto: `Dívidas ${fmt(dividas.reduce((s, d) => s + d.due, 0))} Kz vs gastável ${fmt(m.gastavel)} Kz.`,
    risco:
      dividas[0] && dividas[0].due > m.gastavel
        ? `Risco: ${dividas[0].name} excede gastável.`
        : `Capacidade de abater dívida depende do bolso operacional.`,
    acoes: [
      dividas[0]
        ? `1. Propor pagamento a ${dividas[0].name} — confirmas antes de gravar.`
        : `1. Sem fila urgente de dívidas.`,
      `2. Custódia só na conta marcada.`,
      `3. Não lançar pagamentos sem confirmação.`,
    ].join("\n"),
    proximos: `Contas · Assistente com frase «Paguei …».`,
  });
}

export function formatExecAlerts(state: AppState): string {
  const cards = buildExecutiveCards(state).filter((c) => c.status !== "ok");
  const close = monthCloseChecklist(state).filter((c) => !c.ok);
  const alerts = buildAlerts(state);

  const evid = [
    ...cards.map(
      (c) =>
        `· [${c.status}] ${c.title}: ${fmt(c.value)} Kz — ${c.decision} (${c.href})`,
    ),
    ...close.map((c) => `· [fecho] ${c.label}${c.detail ? ` (${c.detail})` : ""} → ${c.href}`),
    ...alerts.slice(0, 5).map((a) => `· [motor ${a.tone}] ${a.text}`),
  ].join("\n");

  return wrapAnalysis({
    situacao: `Monitorização de riscos · ${monthLabel(state.month)}.`,
    evidencias: evid || "· Sem alertas activos.",
    causas: `Combinação de KPIs executivos, fecho e alertas do motor (${confidenceLabel("alta")} nos factos; causas são hipóteses).`,
    impacto: `${cards.filter((c) => c.status === "bad").length} KPI(s) em vermelho; ${close.length} gap(s) de fecho.`,
    risco: cards.some((c) => c.status === "bad")
      ? `Priorizar caixa / Plural / fecho antes de novas despesas.`
      : `Manter rotina semanal; sem emergência aparente.`,
    acoes: [
      cards.find((c) => c.status === "bad")
        ? `1. ${cards.find((c) => c.status === "bad")!.decision} — ${cards.find((c) => c.status === "bad")!.href}`
        : `1. Rever cartões amarelos em /analytics.`,
      close[0] ? `2. Fecho: ${close[0].label}.` : `2. Fecho limpo — manter.`,
      `3. Qualquer cobrança/pagamento: confirmar na UI.`,
    ].join("\n"),
    proximos: `Analytics diário rápido · fecho no fim do mês.`,
  });
}

export function answerExecutiveQuestion(text: string, state: AppState): string | null {
  const t = text.trim();
  if (!t) return null;
  const ranked = scoreExecutiveTopic(t);
  if (!ranked && !isExecutiveQuery(t)) return null;
  const topic = ranked?.topic ?? "briefing";

  switch (topic) {
    case "briefing":
      return formatExecutiveBriefing(state);
    case "caixa":
      return formatCashRunway(state);
    case "margem":
      return formatMarginAnalysis(state);
    case "inadimplencia":
      return formatInadimplencia(state);
    case "orcamento":
      return formatBudgetVsActual(state);
    case "simulacao": {
      const m = fold(t).match(/reduzir\s+(\d+)\s*%/);
      const pct = m ? Number(m[1]) : 10;
      return formatCostCutSimulation(state, pct);
    }
    case "pagar_semana":
      return formatPayPriorityWeek(state);
    case "alertas_exec":
      return formatExecAlerts(state);
    default:
      return formatExecutiveBriefing(state);
  }
}
