/**
 * Auto · Execução (JARVIS de tarefas).
 * Factos do ledger de tarefas; hipóteses etiquetadas; zero writes.
 */
import { isoWeekday, WEEKDAY_LABEL, type Weekday } from "./routines";
import {
  DAY_BLOCK_LABEL,
  EVENT_BUNDLE,
  impactScore,
  impactTier,
  MAX_FOCUS_TODAY,
  WEEKDAY_AREA_FOCUS,
  type Task,
  type TaskDayBlock,
} from "./tasks";
import { routineTaskSpent } from "./routineDayTasks";
import { dueUrgency, todayYmd, weekRangeYmd } from "./tasksReview";
import type { EntityId } from "./types";

export type TasksJarvisTopic =
  | "briefing"
  | "primeiro"
  | "dia"
  | "tempo"
  | "semana"
  | "atraso"
  | "paradas"
  | "empresa"
  | "rotina"
  | "ph";

export type DayPlanPatch = {
  id: string;
  title: string;
  focusToday?: boolean;
  dayBlock?: TaskDayBlock;
};

export type DayPlan = {
  text: string;
  patches: DayPlanPatch[];
};

const ENTITY_SHORT: Record<string, string> = {
  pessoal: "Minhas",
  cw: "PDS",
  rove: "Plural",
  picasso: "Picasso's",
  ph: "PH",
};

const PLAN_Q = "Confirmas? Só então actualizo foco e blocos — os prazos originais ficam.";

function fold(s: string) {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function ent(id: string) {
  return ENTITY_SHORT[id] ?? id;
}

function workTasks(tasks: Task[], today = todayYmd()) {
  return tasks.filter((t) => t.status !== "feita" && t.bundle !== EVENT_BUNDLE && !routineTaskSpent(t, today));
}

function daysAgo(iso: string, today: string): number {
  const day = (iso || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return 0;
  const a = new Date(`${day}T12:00:00`).getTime();
  const b = new Date(`${today}T12:00:00`).getTime();
  return Math.round((b - a) / 86400000);
}

export function capacityMin(hours: string): number {
  const rangeMin = hours.match(/(\d+)\s*[–-]\s*(\d+)\s*min/i);
  if (rangeMin) return Number(rangeMin[1]);
  const oneMin = hours.match(/(\d+)\s*min/i);
  if (oneMin && !/\dh/i.test(hours)) return Number(oneMin[1]);
  const rangeH = hours.match(/(\d+)\s*[–-]\s*(\d+)\s*h/i);
  if (rangeH) return Number(rangeH[1]) * 60;
  const hm = hours.match(/(\d+)\s*h\s*(\d+)/i);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  const oneH = hours.match(/(\d+(?:[.,]\d+)?)\s*h/i);
  if (oneH) return Math.round(Number(oneH[1]!.replace(",", ".")) * 60);
  return 120;
}

export function effortMin(t: Task): number {
  return t.timeboxMin > 0 ? t.timeboxMin : 30;
}

function whyTask(t: Task, today: string): string {
  const u = dueUrgency(t.due, today);
  const urg =
    u === "overdue"
      ? "prazo falhado"
      : u === "today"
        ? "prazo hoje"
        : u === "soon"
          ? "prazo ≤3 dias"
          : t.focusToday
            ? "já está em «Hoje»"
            : "sem urgência de calendário";
  const imp =
    t.quadrant === "fazer"
      ? "importante e urgente (Eisenhower: fazer)"
      : t.quadrant === "agendar"
        ? "importante, não urgente (agendar)"
        : t.quadrant === "delegar"
          ? "urgente para outro (delegar)"
          : t.quadrant === "eliminar"
            ? "baixa importância (eliminar)"
            : "importância ainda não classificada";
  const tier = impactTier(impactScore(t, today));
  const effort = t.timeboxMin > 0 ? `${t.timeboxMin} min` : "esforço não estimado (proxy 30 min)";
  return `Urgência: ${urg}. Importância: ${imp}. Impacto derivado: **${tier}**. Esforço: ${effort}.`;
}

function section(title: string, body: string) {
  return `## ${title}\n${body.trim()}`;
}

function wrap(parts: {
  situacao: string;
  evidencias: string;
  diagnostico: string;
  acoes: string;
  proximo: string;
  visual?: string;
  lacunas?: string[];
  askPlan?: boolean;
}): string {
  const lacunas = parts.lacunas ?? [
    "Sem prioridade/impacto explícitos — uso Eisenhower + prazo (urgência ≠ importância).",
    "Timebox 0 conta 30 min só como proxy de capacidade.",
  ];
  return [
    section("Situação", parts.situacao),
    parts.visual || "",
    section("Evidências", parts.evidencias),
    section("Diagnóstico", parts.diagnostico),
    section("Ações recomendadas", parts.acoes),
    section("Próximo passo", parts.proximo),
    section(
      "Lacunas",
      lacunas.map((g) => `· ${g}`).join("\n"),
    ),
    "— Factos das tarefas (**não** hipóteses, salvo etiquetadas). Nada se grava sem a tua confirmação.",
    parts.askPlan ? PLAN_Q : "",
  ]
    .filter((x) => x.trim().length > 0)
    .join("\n\n");
}

function bars(rows: { label: string; value: number }[]) {
  if (!rows.length) return "";
  return ["```bars", ...rows.map((r) => `${r.label}|${r.value}`), "```"].join("\n");
}

function table(rows: [string, string][]) {
  return [
    "| Métrica | Valor |",
    "| --- | ---: |",
    ...rows.map(([k, v]) => `| **${k}** | ${v} |`),
  ].join("\n");
}

export function isTasksJarvisQuery(text: string): boolean {
  const f = fold(text);
  return (
    /\b(briefing|jarvis|auto|como estou|situacao|situação geral)\b/.test(f) ||
    /\b(o que devo fazer primeiro|primeiro|prioridade(s)? da semana)\b/.test(f) ||
    /\b(organiza(r)? o (meu )?dia|distribui(r)? (as )?minhas tarefas|tenho tempo para mais)\b/.test(
      f,
    ) ||
    /\b(planeia(r)? a (minha )?semana|resolver esta semana|reorganiza(r)? (as )?atrasadas)\b/.test(
      f,
    ) ||
    /\b(mais atrasado|tarefas? paradas?|empresa tem mais|cumprir a (minha )?rotina)\b/.test(f) ||
    /\b(pendente na plural|prioridades da pds|tarefas pessoais e empresariais)\b/.test(f)
  );
}

export function scoreTasksJarvisTopic(text: string): { topic: TasksJarvisTopic; score: number } | null {
  const f = fold(text);
  const scores: Record<TasksJarvisTopic, number> = {
    briefing: 0,
    primeiro: 0,
    dia: 0,
    tempo: 0,
    semana: 0,
    atraso: 0,
    paradas: 0,
    empresa: 0,
    rotina: 0,
    ph: 0,
  };
  if (/\b(briefing|jarvis|como estou|saude|saúde da execucao|execucao)\b/.test(f)) scores.briefing += 12;
  if (/\b(primeiro|o que devo fazer)\b/.test(f)) scores.primeiro += 13;
  if (/\b(organiza|distribui).*(dia|hoje)|tarefas de hoje\b/.test(f)) scores.dia += 13;
  if (/\btenho tempo para mais\b/.test(f)) scores.tempo += 14;
  if (/\b(semana|atrasadas|reorganiza)\b/.test(f) && /\b(planeia|resolver|prioridades|reorganiza)\b/.test(f))
    scores.semana += 12;
  if (/\bmais atrasado\b/.test(f)) scores.atraso += 14;
  if (/\bparadas?\b/.test(f)) scores.paradas += 14;
  if (/\bempresa tem mais\b/.test(f)) scores.empresa += 14;
  if (/\bcumprir.*rotina|rotina\b/.test(f) && /\bcumpr/.test(f)) scores.rotina += 14;
  if (
    /\b(situacao geral|ph\b|pessoais e empresariais|pendente na plural|prioridades da pds)\b/.test(f)
  ) {
    scores.ph += 12;
  }
  if (/\bplural\b/.test(f) && /\bpendente\b/.test(f)) scores.ph += 4;
  const ranked = (Object.keys(scores) as TasksJarvisTopic[])
    .map((topic) => ({ topic, score: scores[topic] }))
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best || best.score < 8) return null;
  return best;
}

export function formatTasksBriefing(tasks: Task[], d = new Date()): string {
  const today = todayYmd(d);
  const wd = isoWeekday(d);
  const focus = WEEKDAY_AREA_FOCUS[wd];
  const open = workTasks(tasks);
  const overdue = open.filter((t) => t.due && t.due < today);
  const dueToday = open.filter((t) => t.due === today);
  const foco = open.filter((t) => t.focusToday);
  const inbox = tasks.filter((t) => t.status === "inbox" && t.bundle !== EVENT_BUNDLE);
  const ranked = [...open].sort((a, b) => impactScore(b, today) - impactScore(a, today));
  const top = ranked[0];
  const byEnt = countByEntity(open);

  return wrap({
    situacao: `Briefing de execução · **${WEEKDAY_LABEL[wd]}** · **${focus.label}** (${focus.hours}).\nPrioridade do dia: **${focus.primary}**. Abertas **${open.length}** · atrasadas **${overdue.length}** · foco **${foco.length}/${MAX_FOCUS_TODAY}**.`,
    visual: [
      table([
        ["Abertas", String(open.length)],
        ["Atrasadas", String(overdue.length)],
        ["Prazo hoje", String(dueToday.length)],
        ["Inbox", String(inbox.length)],
        ["Foco hoje", `${foco.length}/${MAX_FOCUS_TODAY}`],
      ]),
      "",
      bars(byEnt),
    ].join("\n"),
    evidencias: [
      byEnt.map((r) => `· ${r.label}: **${r.value}** abertas`).join("\n") || "· Sem trabalho aberto.",
      foco.length
        ? `· Foco: ${foco
            .slice(0, 3)
            .map((t) => t.title)
            .join("; ")}`
        : "· Nenhuma prioridade «Hoje».",
      overdue[0] ? `· Atraso mais antigo: «${overdue[0].title}» (${ent(overdue[0].entityId)})` : "· Sem atrasos de prazo.",
    ].join("\n"),
    diagnostico: top
      ? `Hipótese: a próxima alavanca é «**${top.title}**» (${ent(top.entityId)}). ${whyTask(top, today)} (confiança média — score derivado, sem prioridade explícita).`
      : "Hipótese: inbox e quadro vazios — captura, não execução (confiança alta).",
    acoes: [
      top ? `1. Fazer primeiro: **${top.title}** — ${ent(top.entityId)}.` : "1. Capturar o que está na cabeça para a inbox.",
      overdue.length ? `2. Tratar **${overdue.length}** atrasada(s) ou adiar com data.` : "2. Manter prazos limpos.",
      inbox.length ? `3. Esclarecer inbox (${inbox.length}) — senão o dia é ruído.` : "3. Inbox limpa — proteger o foco da rotina.",
    ].join("\n"),
    proximo: `Rotina de hoje é **${focus.label}**. Diz «organiza o meu dia» para uma proposta de blocos, ou «o que devo fazer primeiro» para o *porquê*.`,
    askPlan: open.length > 0,
  });
}

function countByEntity(open: Task[]): { label: string; value: number }[] {
  const ids: EntityId[] = ["pessoal", "cw", "rove", "picasso", "ph"];
  return ids
    .map((id) => ({
      label: ent(id),
      value: open.filter((t) => t.entityId === id).length,
    }))
    .filter((r) => r.value > 0);
}

export function formatFirstAction(tasks: Task[], d = new Date()): string {
  const today = todayYmd(d);
  const open = workTasks(tasks);
  const ranked = [...open].sort((a, b) => {
    const ua = dueUrgency(a.due, today) === "overdue" && a.quadrant === "eliminar" ? -1 : 0;
    const ub = dueUrgency(b.due, today) === "overdue" && b.quadrant === "eliminar" ? -1 : 0;
    if (ua !== ub) return ua - ub;
    return impactScore(b, today) - impactScore(a, today);
  });
  const top = ranked[0];
  if (!top) {
    return wrap({
      situacao: "Nada aberto para executar.",
      evidencias: "· 0 tarefas de trabalho (eventos excluídos).",
      diagnostico: "Não há fila — ou está tudo feito, ou ainda não capturaste.",
      acoes: "1. Captura na inbox.\n2. Não inventes trabalho para encher o dia.",
      proximo: "Quando houver tarefas, volta a perguntar.",
    });
  }
  const runnerUp = ranked[1];
  const topUrg = dueUrgency(top.due, today);
  const warn =
    topUrg === "overdue" && (top.quadrant === "delegar" || top.quadrant === "eliminar")
      ? "Atenção: isto é **urgente**, não necessariamente **importante**. Se o impacto for baixo, trata rápido ou elimina — não deixe ocupar o bloco da rotina."
      : "Urgência e importância estão alinhadas o suficiente para começar aqui.";

  return wrap({
    situacao: `Primeiro: **${top.title}** · ${ent(top.entityId)}.`,
    evidencias: [
      `· ${whyTask(top, today)}`,
      runnerUp ? `· A seguir (não agora): «${runnerUp.title}» · ${ent(runnerUp.entityId)}.` : "· Sem segunda na fila.",
    ].join("\n"),
    diagnostico: `${warn} (confiança média).`,
    acoes: [
      `1. Executar «${top.title}» neste bloco da rotina.`,
      `2. Só depois olhar a segunda.`,
      `3. Se não for isto, diz o título certo — eu não mudo o foco sozinho.`,
    ].join("\n"),
    proximo: "Marca feita quando acabares, ou «foca …» se quiseres outra no slot Hoje.",
  });
}

function areaMatchesDay(t: Task, wd: Weekday): boolean {
  const focus = WEEKDAY_AREA_FOCUS[wd];
  if (t.area) return (focus.areas as string[]).includes(t.area);
  if (t.entityId === "rove") return focus.areas.includes("negocios");
  if (t.entityId === "cw") return focus.areas.includes("negocios");
  if (t.entityId === "pessoal") return focus.areas.includes("academico");
  return focus.areas.includes("academico");
}

function assignBlock(index: number, n: number): TaskDayBlock {
  if (n <= 1) return "manha";
  const slot = index / n;
  if (slot < 0.34) return "manha";
  if (slot < 0.67) return "tarde";
  return "noite";
}

export function buildDailyPlan(tasks: Task[], d = new Date()): DayPlan {
  const today = todayYmd(d);
  const wd = isoWeekday(d);
  const focus = WEEKDAY_AREA_FOCUS[wd];
  const cap = capacityMin(focus.hours);
  const open = workTasks(tasks);
  const pool = open
    .filter(
      (t) =>
        t.focusToday ||
        t.due === today ||
        (t.due && t.due < today) ||
        areaMatchesDay(t, wd),
    )
    .sort((a, b) => {
      const ap = a.area === focus.primary ? 1 : 0;
      const bp = b.area === focus.primary ? 1 : 0;
      if (ap !== bp) return bp - ap;
      return impactScore(b, today) - impactScore(a, today);
    });

  const selected: Task[] = [];
  let used = 0;
  for (const t of pool) {
    const cost = effortMin(t);
    if (selected.length >= 8) break;
    if (used + cost > cap && selected.length >= 3) break;
    selected.push(t);
    used += cost;
  }

  const overflow = pool.filter((t) => !selected.includes(t)).slice(0, 5);
  const focusIds = new Set(selected.slice(0, MAX_FOCUS_TODAY).map((t) => t.id));

  const patches: DayPlanPatch[] = [];
  for (const t of open) {
    if (t.focusToday && !focusIds.has(t.id)) {
      patches.push({ id: t.id, title: t.title, focusToday: false });
    }
  }
  selected.forEach((t, i) => {
    const dayBlock = assignBlock(i, selected.length);
    const focusToday = focusIds.has(t.id);
    const needFocus = focusToday !== t.focusToday;
    const needBlock = t.dayBlock !== dayBlock;
    if (needFocus || needBlock) {
      patches.push({
        id: t.id,
        title: t.title,
        ...(needFocus ? { focusToday } : {}),
        ...(needBlock ? { dayBlock } : {}),
      });
    }
  });

  const lines = selected.map((t, i) => {
    const bl = assignBlock(i, selected.length);
    const block = bl === "manha" || bl === "tarde" || bl === "noite" ? DAY_BLOCK_LABEL[bl] : "—";
    const star = focusIds.has(t.id) ? " ★" : "";
    return `· **${block}** — ${t.title}${star} (${ent(t.entityId)} · ${effortMin(t)} min)`;
  });

  const text = wrap({
    situacao: `Plano de **${WEEKDAY_LABEL[wd]}** · rotina **${focus.label}** · capacidade **${focus.hours}** (~${cap} min).\nEncaixo **${selected.length}** tarefas · **${used}** min (proxy se o timebox for 0).`,
    evidencias: [
      lines.join("\n") || "· Nada alinhado com a rotina de hoje.",
      overflow.length
        ? `· Fica de fora (não cabe / outra área): ${overflow.map((t) => t.title).join("; ")}`
        : "· Sem overflow material.",
    ].join("\n"),
    diagnostico: `Cruzei área da rotina com prazo e Eisenhower. Urgente de baixo impacto **não** come o bloco inteiro. (confiança média.)`,
    acoes: [
      `1. Até ${MAX_FOCUS_TODAY} com ★ passam a «Hoje».`,
      `2. As outras do plano recebem bloco manhã/tarde/noite.`,
      `3. Não mudo prazos neste comando.`,
    ].join("\n"),
    proximo: patches.length
      ? "Confirma para gravar foco e blocos."
      : "O quadro já coincide com este plano — nada a gravar.",
    askPlan: patches.length > 0,
  });

  return { text, patches };
}

export function formatTimeLeft(tasks: Task[], d = new Date()): string {
  const today = todayYmd(d);
  const wd = isoWeekday(d);
  const focus = WEEKDAY_AREA_FOCUS[wd];
  const cap = capacityMin(focus.hours);
  const open = workTasks(tasks);
  const todayLoad = open.filter((t) => t.focusToday || t.due === today);
  const used = todayLoad.reduce((s, t) => s + effortMin(t), 0);
  const left = cap - used;
  return wrap({
    situacao: `Capacidade de hoje (**${focus.label}**): **${cap} min**. Já no radar: **${used} min**. Folga: **${left} min**.`,
    evidencias: [
      `· ${todayLoad.length} tarefa(s) em foco ou com prazo hoje.`,
      todayLoad
        .slice(0, 6)
        .map((t) => `· ${t.title} · ${effortMin(t)} min`)
        .join("\n") || "· Nada no radar.",
    ].join("\n"),
    diagnostico:
      left < 30
        ? "Não: o dia está cheio. Mais tarefas só empurram a rotina (confiança alta se os timeboxes estiverem certos)."
        : left < 90
          ? "Uma peça curta cabe; um bloco de 2h não."
          : "Há folga — desde que a tarefa seja da área de hoje.",
    acoes:
      left >= 30
        ? `1. Só aceitar trabalho da área **${focus.label}**.\n2. Timebox ≤ ${left} min.`
        : "1. Não acrescentes.\n2. Conclui ou corta uma do radar.",
    proximo: "Diz o título se quiseres que eu avalie uma concreta.",
  });
}

export function formatWeekGlance(tasks: Task[], d = new Date()): string {
  const today = todayYmd(d);
  const { start, end } = weekRangeYmd(d);
  const open = workTasks(tasks);
  const week = open.filter((t) => t.due && t.due >= start && t.due <= end);
  const overdue = open.filter((t) => t.due && t.due < start);
  const top = [...open].sort((a, b) => impactScore(b, today) - impactScore(a, today)).slice(0, 3);
  const load = week.reduce((s, t) => s + effortMin(t), 0);
  const byDay = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const ymd = shiftYmd(start, i);
    const n = open.filter((t) => t.due === ymd).length;
    const mins = open.filter((t) => t.due === ymd).reduce((s, t) => s + effortMin(t), 0);
    const cap = capacityMin(WEEKDAY_AREA_FOCUS[i as Weekday].hours);
    return { i: i as Weekday, ymd, n, mins, cap, over: mins > cap };
  });
  const hot = byDay.filter((x) => x.over);

  return wrap({
    situacao: `Semana **${start} → ${end}**. Concluir: **${week.length}** com prazo esta semana · **${overdue.length}** da semana passada ainda abertas.`,
    evidencias: [
      `· Carga estimada com prazo na semana: **${load} min**.`,
      top.length
        ? `· Top 3 impacto: ${top.map((t) => `${t.title} (${ent(t.entityId)})`).join("; ")}`
        : "· Sem abertas.",
      hot.length
        ? `· Dias acima da rotina: ${hot.map((x) => WEEKDAY_LABEL[x.i]).join(", ")}`
        : "· Nenhum dia com prazo acima da capacidade da rotina.",
    ].join("\n"),
    diagnostico: overdue.length
      ? `A semana já nasce com dívida da anterior (**${overdue.length}**). Reorganizar atrasadas é prioridade sobre capturar mais. (confiança alta.)`
      : "Sem dívida visível de prazos — o risco é timebox a 0 (carga subestimada).",
    acoes: [
      `1. As 3 prioridades: ${top.map((t) => t.title).join(" · ") || "—"}.`,
      overdue.length ? `2. «Reorganiza as atrasadas» — eu proponho dias, tu confirmas.` : "2. Proteger a rotina; não encher a inbox.",
      `3. Não altero prazos neste olhar — só no comando de reorganizar, com confirmação.`,
    ].join("\n"),
    proximo: "Diz «organiza o meu dia» para o bloco de hoje, ou «reorganiza as atrasadas» para patches de prazo.",
  });
}

function shiftYmd(start: string, days: number): string {
  const d = new Date(`${start}T12:00:00`);
  d.setDate(d.getDate() + days);
  return todayYmd(d);
}

export function formatMostBehind(tasks: Task[], d = new Date()): string {
  const today = todayYmd(d);
  const overdue = workTasks(tasks).filter((t) => t.due && t.due < today);
  const byEnt = countByEntity(overdue);
  const worst = [...byEnt].sort((a, b) => b.value - a.value)[0];
  const byArea = new Map<string, number>();
  for (const t of overdue) {
    const k = t.area || "(sem área)";
    byArea.set(k, (byArea.get(k) ?? 0) + 1);
  }
  const areaWorst = [...byArea.entries()].sort((a, b) => b[1] - a[1])[0];
  return wrap({
    situacao: overdue.length
      ? `Atraso concentrado em **${worst?.label ?? "—"}** (${worst?.value ?? 0} fora de prazo).`
      : "Sem tarefas fora de prazo.",
    evidencias: [
      overdue.length ? bars(byEnt) : "",
      areaWorst ? `· Área mais atrasada: **${areaWorst[0]}** (${areaWorst[1]}).` : "",
      ...overdue.slice(0, 6).map((t) => `· ${t.title} · ${ent(t.entityId)} · ${t.due}`),
    ]
      .filter(Boolean)
      .join("\n"),
    diagnostico: overdue.length
      ? "Isto é calendário, não importância. Uma fatia pode ser urgente e irrelevante — confirma antes de encher a segunda-feira. (confiança média.)"
      : "Ou não usas prazos, ou estás em dia.",
    acoes: overdue.length
      ? "1. Reorganizar atrasadas com data real.\n2. Eliminar as de Eisenhower «eliminar».\n3. Não misturar atraso pessoal com atraso da empresa na mesma lista de execução."
      : "1. Nada a recuperar.",
    proximo: overdue.length ? "Diz «reorganiza as atrasadas» quando quiseres uma proposta." : "Mantém.",
  });
}

export function formatStalled(tasks: Task[], d = new Date()): string {
  const today = todayYmd(d);
  const stalled = workTasks(tasks).filter((t) => {
    const age = daysAgo(t.updatedAt || t.at, today);
    const stuckStatus = t.status === "planejar" || t.status === "executar";
    return age >= 7 && (!t.due || t.due < today || stuckStatus || !t.due);
  });
  return wrap({
    situacao: stalled.length
      ? `**${stalled.length}** abertas paradas (≥7 dias sem toque, ou no meio do fluxo).`
      : "Nada parado com o critério de 7 dias.",
    evidencias: stalled
      .slice(0, 8)
      .map((t) => `· ${t.title} · ${ent(t.entityId)} · ${t.status} · ${daysAgo(t.updatedAt || t.at, today)} d`)
      .join("\n") || "· —",
    diagnostico: "Parada ≠ atraso de prazo. Pode ser bloqueio, âmbito errado ou tarefa-zombi. (confiança média.)",
    acoes: stalled.length
      ? "1. Concluir, matar ou partir em subtarefa.\n2. Se estiver em Executar há demasiado tempo, o WIP está a mentir."
      : "1. Nada.",
    proximo: "Diz o título para concluir ou dividir.",
  });
}

export function formatCompanyLoad(tasks: Task[]): string {
  const open = workTasks(tasks).filter((t) => t.entityId !== "pessoal");
  const rows = countByEntity(open);
  const worst = [...rows].sort((a, b) => b.value - a.value)[0];
  return wrap({
    situacao: worst
      ? `Mais pendentes de empresa: **${worst.label}** (${worst.value}).`
      : "Nenhuma tarefa empresarial aberta.",
    visual: bars(rows),
    evidencias: rows.map((r) => `· ${r.label}: **${r.value}**`).join("\n") || "· —",
    diagnostico: "Contagem ≠ gravidade. Uma PH crítica pode pesar mais que 12 inbox da Plural. (confiança baixa sem prioridade explícita.)",
    acoes: worst
      ? `1. Abrir ${worst.label} e esclarecer inbox.\n2. Não passar trabalho empresarial para «Minhas».`
      : "1. Nada a balancear.",
    proximo: "«O que está pendente na Plural?» ou «prioridades da PDS».",
  });
}

export function formatRoutineCheck(tasks: Task[], d = new Date()): string {
  const wd = isoWeekday(d);
  const today = todayYmd(d);
  const focus = WEEKDAY_AREA_FOCUS[wd];
  const open = workTasks(tasks);
  const aligned = open.filter((t) => (t.focusToday || t.due === today) && areaMatchesDay(t, wd));
  const off = open.filter((t) => (t.focusToday || t.due === today) && !areaMatchesDay(t, wd));
  const doneToday = tasks.filter((t) => {
    if (t.status !== "feita" || t.bundle === EVENT_BUNDLE) return false;
    return (t.updatedAt || "").slice(0, 10) === today;
  });
  const alignedDone = doneToday.filter((t) => areaMatchesDay(t, wd));
  return wrap({
    situacao: `${WEEKDAY_LABEL[wd]} é **${focus.label}** (${focus.hours}). Feitas hoje nessa área: **${alignedDone.length}**. No radar alinhado: **${aligned.length}**. Fora da rotina: **${off.length}**.`,
    evidencias: [
      aligned.slice(0, 5).map((t) => `· ok · ${t.title}`).join("\n") || "· Nada alinhado no radar.",
      off.slice(0, 5).map((t) => `· fora · ${t.title} · ${ent(t.entityId)}`).join("\n"),
    ]
      .filter(Boolean)
      .join("\n"),
    diagnostico:
      off.length > aligned.length
        ? "Hoje estás a executar o calendário, não a rotina. (confiança média.)"
        : alignedDone.length || aligned.length
          ? "A rotina está a ser usada como filtro — bom."
          : "Ainda não há evidência de cumprimento — o dia pode não ter começado.",
    acoes: [
      off.length ? `1. Tirar do «Hoje» o que não é ${focus.label}.` : "1. Manter o filtro.",
      `2. «Organiza o meu dia» para realinhar.`,
    ].join("\n"),
    proximo: "Confirma um plano se quiseres que eu mexa no foco.",
    askPlan: off.length > 0,
  });
}

export function formatPhRollup(tasks: Task[], d = new Date()): string {
  const today = todayYmd(d);
  const open = workTasks(tasks);
  const overdue = open.filter((t) => t.due && t.due < today);
  const rows = countByEntity(open);
  const top = [...open].sort((a, b) => impactScore(b, today) - impactScore(a, today)).slice(0, 5);
  return wrap({
    situacao: `PH consolidada (leitura). **${open.length}** abertas no grupo · **${overdue.length}** atrasadas. Pessoal e empresas **não** se misturam na execução — só neste olhar.`,
    visual: bars(rows),
    evidencias: [
      rows.map((r) => `· ${r.label}: **${r.value}**`).join("\n") || "· Vazio.",
      top.length
        ? `· Top impacto: ${top.map((t) => `${t.title} [${ent(t.entityId)}]`).join("; ")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
    diagnostico: "Isto é mapa, não lista de trabalho. Escolhe uma entidade para executar. (confiança alta.)",
    acoes: [
      "1. Trabalhar um âmbito de cada vez.",
      overdue.length ? `2. Atrasos: ${overdue.length} no grupo — ver «em que estou mais atrasado».` : "2. Sem atraso de prazo no grupo.",
      "3. Nada se grava neste comando.",
    ].join("\n"),
    proximo: "Plural / PDS / Minhas — uma frase, um dono.",
    lacunas: [
      "Picasso's e PH empresa entram na barra se tiverem tarefas — não fundem com Pessoal.",
      "Sem prioridade explícita, o top 5 é Eisenhower + prazo.",
    ],
  });
}

export function answerTasksJarvis(
  text: string,
  tasks: Task[],
  d = new Date(),
): { topic: TasksJarvisTopic; text: string; plan?: DayPlan } | null {
  const hit = scoreTasksJarvisTopic(text);
  if (!hit && !isTasksJarvisQuery(text)) return null;
  const topic = hit?.topic ?? "briefing";
  if (topic === "dia") {
    const plan = buildDailyPlan(tasks, d);
    return { topic, text: plan.text, plan };
  }
  if (topic === "primeiro") return { topic, text: formatFirstAction(tasks, d) };
  if (topic === "tempo") return { topic, text: formatTimeLeft(tasks, d) };
  if (topic === "semana") return { topic, text: formatWeekGlance(tasks, d) };
  if (topic === "atraso") return { topic, text: formatMostBehind(tasks, d) };
  if (topic === "paradas") return { topic, text: formatStalled(tasks, d) };
  if (topic === "empresa") return { topic, text: formatCompanyLoad(tasks) };
  if (topic === "rotina") return { topic, text: formatRoutineCheck(tasks, d) };
  if (topic === "ph") return { topic, text: formatPhRollup(tasks, d) };
  return { topic: "briefing", text: formatTasksBriefing(tasks, d) };
}
