/**
 * O que o painel tem para dizer — frases a partir do estado, por ordem de urgência.
 * Só lê; não altera nada. Uma fila por módulo, filtrada por página.
 */
import {
  companyMonthOutlook,
  custodyInAccount,
  cwByCategory,
  fluxoMes,
  liquidityByEntity,
  liquidityOf,
  ownerCurrent,
  partiesSum,
  plannedIncomeTotal,
  roveCounts,
  unallocated,
} from "./engine";
import { activeSkills, daysSincePractice, isStaleSkill, type ExperienceState } from "./experiencia";
import { entityMeta, visibleCompanies } from "./labels";
import { currentMonthIso, formatDatePt, inMonth, kz as formatKz, monthLabel, MONTHS_PT, todayIso } from "./money";
import { nextProjectAction, projectStats, tasksOfProject } from "./projectStats";
import type { Project } from "./projects";
import {
  clockToMin,
  isoWeekday,
  minToClock,
  routinePhase,
  routinesForWeekday,
  WEEKDAY_LABEL,
  type Routine,
} from "./routines";
import {
  eventAlertPhase,
  formatEventCountdown,
  minutesUntil,
  upcomingTimedEvents,
} from "./calendarEvents";
import { routineTaskSpent } from "./routineDayTasks";
import { isEventTask, rankByImpact, tasksPathFor, type Task } from "./tasks";
import { isOpenTask, tasksFocusToday, tasksInbox, tasksOverdue } from "./tasksReview";
import type { AppState, EntityId } from "./types";

/** live = a acontecer agora · bad = pede acção · warn = atenção · info = para saber · ok = em ordem */
export type BriefTone = "live" | "bad" | "warn" | "info" | "ok";

export type BriefItem = {
  id: string;
  tone: BriefTone;
  /** Frase grande, quando é o assunto principal. */
  headline: string;
  detail?: string;
  /** Versão curta, quando está na lista «Também à espera». */
  short: string;
  to: string;
  cta: string;
  /** Outras páginas onde este assunto também conta. */
  pages?: string[];
};

export type Brief = {
  lead: BriefItem | null;
  /** Usado quando não há nada na fila. */
  calm: { headline: string; detail?: string };
  also: BriefItem[];
  /** Quantos pedem acção ou atenção. */
  waiting: number;
};

/** Texto para o assistente do módulo (markdown leve). */
export function formatBriefMarkdown(brief: Brief): string {
  const parts: string[] = [];
  if (brief.lead) {
    parts.push(`## ${brief.lead.headline}`);
    if (brief.lead.detail) parts.push(brief.lead.detail);
  } else {
    parts.push(`## ${brief.calm.headline}`);
    if (brief.calm.detail) parts.push(brief.calm.detail);
  }
  if (brief.also.length > 0) {
    parts.push("### Também à espera");
    for (const i of brief.also.slice(0, 6)) {
      parts.push(`- **${i.short}** — ${i.headline}`);
    }
  }
  return parts.join("\n\n");
}

const RANK: Record<BriefTone, number> = { live: 0, bad: 1, warn: 2, info: 3, ok: 4 };

function sortByTone(items: BriefItem[]): BriefItem[] {
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => RANK[a.item.tone] - RANK[b.item.tone] || a.i - b.i)
    .map(({ item }) => item);
}

function toBrief(items: BriefItem[], calm: Brief["calm"]): Brief {
  const sorted = sortByTone(items);
  return {
    lead: sorted[0] ?? null,
    calm,
    also: sorted.slice(1),
    waiting: sorted.filter((i) => i.tone === "bad" || i.tone === "warn").length,
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Espaço fixo: numa manchete, «Kz» nunca fica sozinho na linha seguinte. */
const kz = (n: number, digits?: number) => formatKz(n, digits).replace(" Kz", "\u00a0Kz");
const pathOf = (to: string) => to.split("#")[0]!;

function daysBetween(fromYmd: string, toYmd: string): number {
  const at = (s: string) => {
    const [y, m, d] = s.slice(0, 10).split("-").map(Number);
    return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  };
  return Math.round((at(toYmd) - at(fromYmd)) / 86_400_000);
}

/* —— Finanças —— */

const STALE_LEDGER_DAYS = 4;

export function financeQueue(state: AppState, now = new Date()): BriefItem[] {
  const out: BriefItem[] = [];
  const companies = visibleCompanies(state);
  const shows = (id: EntityId) => companies.includes(id);
  const month = monthLabel(state.month);

  const livre = unallocated(state);
  if (livre > 1) {
    out.push({
      id: "alocar",
      tone: "bad",
      headline: `Tens ${kz(livre, 0)} sem função.`,
      detail: "É teu, mas não está em nenhum bolso. Até o distribuíres, não sabes quanto podes gastar.",
      short: `${kz(livre, 0)} teus sem bolso`,
      to: "/orcamento#distribuir",
      cta: "Distribuir",
      pages: ["/decisao"],
    });
  }

  for (const a of state.accounts.filter((x) => x.entityId === "pessoal")) {
    const cust = custodyInAccount(state, a.id);
    const saldo = liquidityOf(state, a.id);
    if (cust > saldo + 1) {
      out.push({
        id: `custodia-${a.id}`,
        tone: "bad",
        headline: `Faltam ${kz(cust - saldo, 0)} de terceiros na conta ${a.name}.`,
        detail: `Tem ${kz(saldo, 0)}, mas marcaste lá ${kz(cust, 0)} em custódia. Diz em que conta está o resto.`,
        short: `${a.name}: custódia maior do que o saldo`,
        to: "/contas#custodia",
        cta: "Corrigir",
      });
    }
  }

  const atraso = roveCounts(state).em_atraso;
  if (shows("rove") && atraso > 0) {
    out.push({
      id: "plural-atraso",
      tone: "bad",
      headline: `${plural(atraso, "cliente da Plural está", "clientes da Plural estão")} em atraso.`,
      detail: "Cobra ou suspende. Enquanto estiverem assim, a receita mensal não é real.",
      short: `Plural: ${plural(atraso, "cliente", "clientes")} em atraso`,
      to: "/plural#clientes",
      cta: "Ver clientes",
    });
  }

  const ultimo = state.movements.reduce((max, m) => (m.at.slice(0, 10) > max ? m.at.slice(0, 10) : max), "");
  const dias = ultimo ? daysBetween(ultimo, todayIso(now)) : 0;
  if (dias >= STALE_LEDGER_DAYS) {
    out.push({
      id: "registo-parado",
      tone: "warn",
      headline: `Não registas nada há ${dias} dias.`,
      detail: `O último movimento é de ${formatDatePt(ultimo)}. Os saldos podem já não bater com o banco.`,
      short: `Sem registos há ${dias} dias`,
      to: "/movimentos#registar",
      cta: "Registar",
    });
  }

  for (const id of companies) {
    const falta = companyMonthOutlook(state, id).porRegistar;
    if (falta <= 1) continue;
    const m = entityMeta(state, id);
    out.push({
      id: `custos-${id}`,
      tone: "warn",
      headline: `Falta registar ${kz(falta, 0)} de custos da ${m.short}.`,
      detail: `Estão planeados para ${month}, mas ainda não entraram no registo. O lucro registado ainda não os desconta.`,
      short: `${m.short}: ${kz(falta, 0)} de custos por registar`,
      to: `${m.path}#custos`,
      cta: "Ver custos",
      pages: ["/movimentos"],
    });
  }

  const porClassificar = cwByCategory(state).por_classificar;
  if (shows("cw") && porClassificar > 0) {
    out.push({
      id: "pds-classificar",
      tone: "warn",
      headline: `A PDS tem ${kz(porClassificar, 0)} de receita por classificar.`,
      detail: "Sem serviço atribuído, não sabes que parte do negócio está a render.",
      short: `PDS: ${kz(porClassificar, 0)} por classificar`,
      to: "/pds#receita",
      cta: "Classificar",
    });
  }

  const dono = ownerCurrent(state);
  if (shows("cw") && dono > 0) {
    out.push({
      id: "dono-pds",
      tone: "warn",
      headline: `Deves ${kz(dono, 0)} à PDS.`,
      detail: "Está na conta corrente. Devolver é reembolso, não é investimento.",
      short: `Deves ${kz(dono, 0)} à PDS`,
      to: "/pds",
      cta: "Abrir",
      pages: ["/decisao"],
    });
  }

  const divida = partiesSum(state, "pessoal", "pagar", "own");
  if (divida > 0) {
    out.push({
      id: "divida",
      tone: "warn",
      headline: `Tens ${kz(divida, 0)} de dívida própria.`,
      detail: "Sai do teu dinheiro, não da custódia.",
      short: `Dívida própria: ${kz(divida, 0)}`,
      to: "/contas#divida",
      cta: "Pagar",
      pages: ["/decisao"],
    });
  }

  const semBolso = state.movements.filter(
    (m) =>
      m.entityId === "pessoal" && m.kind === "despesa" && inMonth(m.at, state.month) && !m.envelopeId,
  ).length;
  if (semBolso > 0) {
    out.push({
      id: "despesa-sem-bolso",
      tone: "warn",
      headline: `${plural(semBolso, "despesa pessoal", "despesas pessoais")} de ${month} sem bolso.`,
      detail: "Não sei se saiu do lazer ou das despesas correntes.",
      short: `${plural(semBolso, "despesa", "despesas")} sem bolso`,
      to: "/movimentos",
      cta: "Ver",
    });
  }

  if (
    state.month === currentMonthIso(now) &&
    plannedIncomeTotal(state) > 0 &&
    fluxoMes(state).entradas === 0
  ) {
    out.push({
      id: "sem-entradas",
      tone: "info",
      headline: `Ainda não registaste entradas em ${month}.`,
      detail: `O plano conta com ${kz(plannedIncomeTotal(state), 0)}.`,
      short: `Sem entradas em ${month}`,
      to: "/movimentos#registar",
      cta: "Registar",
      pages: ["/orcamento"],
    });
  }

  const receber = partiesSum(state, "pessoal", "receber", "own");
  if (receber > 0) {
    out.push({
      id: "receber",
      tone: "info",
      headline: `Tens ${kz(receber, 0)} a receber.`,
      detail: "Ainda não conta como dinheiro teu nas contas.",
      short: `A receber: ${kz(receber, 0)}`,
      to: "/contas",
      cta: "Ver quem",
    });
  }

  return sortByTone(out);
}

/** Páginas de leitura geral — mostram a fila toda. */
const FINANCE_OVERVIEW = new Set(["/eu", "/analytics"]);
/** Páginas de consulta — não há nada a acontecer nelas. */
const FINANCE_QUIET = new Set(["/definicao", "/caderno", "/bancos"]);

export function financeBrief(state: AppState, pathname: string, now = new Date()): Brief | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (FINANCE_QUIET.has(path)) return null;
  const queue = financeQueue(state, now);
  const mine = FINANCE_OVERVIEW.has(path)
    ? queue
    : queue.filter((i) => pathOf(i.to) === path || i.pages?.includes(path));
  return toBrief(mine, financeCalm(state, path));
}

function financeCalm(state: AppState, path: string): Brief["calm"] {
  const company = visibleCompanies(state).find((id) => entityMeta(state, id).path === path);
  if (company) {
    return {
      headline: `${entityMeta(state, company).short} está em ordem.`,
      detail: `${kz(liquidityByEntity(state, company), 0)} em caixa e nada por resolver.`,
    };
  }
  if (path === "/orcamento") return { headline: "Todo o teu dinheiro tem função." };
  if (path === "/contas") return { headline: "As tuas contas batem certo." };
  if (path === "/movimentos") return { headline: "O registo está em dia." };
  return { headline: "Está tudo em ordem.", detail: "Nada nas finanças te pede acção." };
}

/** Sinal por separador: o pior tom entre os assuntos que lá se resolvem. */
export function financeSignals(state: AppState, now = new Date()): Record<string, "bad" | "warn"> {
  const out: Record<string, "bad" | "warn"> = {};
  for (const i of financeQueue(state, now)) {
    if (i.tone !== "bad" && i.tone !== "warn") continue;
    const p = pathOf(i.to);
    if (out[p] !== "bad") out[p] = i.tone;
  }
  return out;
}

/* —— Tarefas —— */

export function tasksBrief(
  tasks: Task[],
  routines: Routine[],
  entityId: EntityId,
  now = new Date(),
  state?: Pick<AppState, "companies">,
): Brief {
  const out: BriefItem[] = [];
  const base = tasksPathFor(entityId, state);
  const dia = `${base}#dia`;
  const ymd = todayIso(now);

  if (entityId === "pessoal") {
    const day = routinesForWeekday(routines, isoWeekday(now));
    const agora = day.filter((r) => routinePhase(r, now, ymd) === "agora").at(-1);
    if (agora) {
      const start = clockToMin(agora.startsAt) ?? 0;
      const end = start + Math.max(agora.timeboxMin || 0, 15);
      const left = end - (now.getHours() * 60 + now.getMinutes());
      out.push({
        id: "rotina-agora",
        tone: "live",
        headline: `Agora: ${agora.title}.`,
        detail: `Das ${minToClock(start)} às ${minToClock(end)}. Restam ${left} min.`,
        short: `Agora: ${agora.title}`,
        to: "/tarefas/rotina",
        cta: "Abrir rotina",
      });
    }
    const seguinte = day.find((r) => routinePhase(r, now, ymd) === "a-seguir");
    if (seguinte) {
      out.push({
        id: "rotina-seguinte",
        tone: "info",
        headline: `A seguir, às ${seguinte.startsAt}: ${seguinte.title}.`,
        short: `${seguinte.startsAt} · ${seguinte.title}`,
        to: "/tarefas/rotina",
        cta: "Rotina",
      });
    }

    const nextEv = upcomingTimedEvents(tasks.filter(isEventTask), now.getTime(), {
      days: 7,
      limit: 1,
    })[0];
    if (nextEv) {
      const phase = eventAlertPhase(nextEv.startMs, now.getTime());
      const mins = minutesUntil(nextEv.startMs, now.getTime());
      const when =
        phase === "now"
          ? "Agora"
          : phase === "lead"
            ? `Lembrete · ${formatEventCountdown(mins)}`
            : `${nextEv.time} · ${nextEv.task.due ? formatDatePt(nextEv.task.due) : ""}`;
      out.push({
        id: "evento-proximo",
        tone: phase === "now" || phase === "lead" ? "live" : "info",
        headline: `Evento: ${nextEv.task.title}.`,
        detail: [when, nextEv.place].filter(Boolean).join(" · "),
        short: `${nextEv.time} · ${nextEv.task.title}`,
        to: "/tarefas/calendario",
        cta: "Calendário",
      });
    }
  }

  const foco = tasksFocusToday(tasks, entityId).filter(isOpenTask)[0];
  const abertas = tasks.filter((t) => t.entityId === entityId && isOpenTask(t) && !routineTaskSpent(t, ymd));
  if (foco) {
    out.push({
      id: "foco",
      tone: "live",
      headline: `A tua prioridade de hoje: ${foco.title}.`,
      detail: foco.due ? `Prazo ${formatDatePt(foco.due)}.` : "Fecha esta antes de abrir outra.",
      short: `Prioridade: ${foco.title}`,
      to: dia,
      cta: "Ver o dia",
    });
  }

  const atrasadas = [...tasksOverdue(tasks, entityId, now)].sort((a, b) => a.due.localeCompare(b.due));
  if (atrasadas.length > 0) {
    const pior = atrasadas[0]!;
    out.push({
      id: "atrasadas",
      tone: "bad",
      headline: `Tens ${plural(atrasadas.length, "tarefa", "tarefas")} em atraso.`,
      detail: `A mais antiga é «${pior.title}», de ${formatDatePt(pior.due)}. Faz, ou muda o prazo.`,
      short: `${plural(atrasadas.length, "tarefa", "tarefas")} em atraso`,
      to: dia,
      cta: "Resolver",
    });
  }

  if (!foco && abertas.length > 0) {
    const sugestao = rankByImpact(abertas, ymd)[0]!;
    out.push({
      id: "sem-foco",
      tone: "warn",
      headline: "Ainda não escolheste a prioridade de hoje.",
      detail: `Pelo impacto, eu começava por «${sugestao.title}».`,
      short: "Sem prioridade escolhida para hoje",
      to: `${base}#lista`,
      cta: "Escolher",
    });
  }

  const inbox = tasksInbox(tasks, entityId).length;
  if (inbox > 0) {
    out.push({
      id: "inbox",
      tone: inbox >= 5 ? "warn" : "info",
      headline: `${plural(inbox, "tarefa por esclarecer", "tarefas por esclarecer")}.`,
      detail: "Estão na caixa de entrada, sem próximo passo definido.",
      short: `${inbox} na caixa de entrada`,
      to: `${base}#revisao`,
      cta: "Esclarecer",
    });
  }

  return toBrief(out, {
    headline: "Não tens nada em aberto.",
    detail: "Captura a próxima tarefa quando surgir.",
  });
}

/* —— Projectos —— */

export function projectsBrief(projects: Project[], tasks: Task[], entity: EntityId | "all" = "all"): Brief {
  const out: BriefItem[] = [];
  const activos = projects.filter((p) => p.status === "activo" && (entity === "all" || p.entityId === entity));

  for (const p of activos) {
    const s = projectStats(p, tasks);
    const next = nextProjectAction(tasksOfProject(tasks, p.id), p);
    const to = `/projectos/${p.id}`;
    if (s.projectOverdue || s.overdueTasks > 0) {
      out.push({
        id: `atraso-${p.id}`,
        tone: "bad",
        headline: `«${p.name}» está atrasado.`,
        detail: s.projectOverdue
          ? `O prazo era ${formatDatePt(p.due)} e vai em ${s.progressPct}%.`
          : `${plural(s.overdueTasks, "tarefa passou", "tarefas passaram")} do prazo.`,
        short: `${p.name}: atrasado`,
        to,
        cta: "Abrir",
      });
    } else if (!next) {
      out.push({
        id: `vazio-${p.id}`,
        tone: "warn",
        headline: `«${p.name}» está parado: não tem próxima acção.`,
        detail: s.total > 0 ? "As tarefas estão todas feitas. Fecha-o ou define o passo seguinte." : "Está activo, mas ainda sem tarefas.",
        short: `${p.name}: sem próxima acção`,
        to,
        cta: "Definir",
      });
    } else {
      out.push({
        id: `seguir-${p.id}`,
        tone: next.focusToday ? "live" : "info",
        headline: `A seguir em «${p.name}»: ${next.title}.`,
        detail: `O projecto vai em ${s.progressPct}%, com ${plural(s.open, "tarefa aberta", "tarefas abertas")}.`,
        short: `${p.name}: ${next.title}`,
        to,
        cta: "Continuar",
      });
    }
  }

  return toBrief(out, {
    headline: "Não tens projectos activos.",
    detail: entity === "all" ? "Cria um, ou reactiva um que esteja parado." : "Cria um aqui, ou vê os dos outros âmbitos.",
  });
}

/* —— Experiência —— */

export function experienceBrief(state: ExperienceState, now = new Date()): Brief {
  const today = todayIso(now);
  const list = activeSkills(state);
  const out: BriefItem[] = [];

  const paradas = list
    .filter((s) => isStaleSkill(s, undefined, today))
    .sort((a, b) => daysSincePractice(b, today) - daysSincePractice(a, today));
  for (const s of paradas) {
    const d = daysSincePractice(s, today);
    out.push({
      id: `parada-${s.id}`,
      tone: "warn",
      headline: `Não praticas ${s.name} há ${d} dias.`,
      detail: s.goal ? `O marco era: ${s.goal}` : "Regista uma prática curta, ou arquiva-a.",
      short: `${s.name}: parada há ${d} dias`,
      to: `/experiencia#skill-${s.id}`,
      cta: "Praticar",
    });
  }

  for (const s of list) {
    if (s.goal.trim() || s.level >= 5 || paradas.includes(s)) continue;
    out.push({
      id: `marco-${s.id}`,
      tone: "info",
      headline: `${s.name} ainda não tem marco.`,
      detail: "Sem marco, não há como saber quando subiste de nível.",
      short: `${s.name}: sem marco`,
      to: `/experiencia#skill-${s.id}`,
      cta: "Definir",
    });
  }

  if (list.length === 0) {
    return toBrief([], { headline: "Ainda não estás a acompanhar nenhuma skill." });
  }
  const hoje = list.filter((s) => s.lastPracticedAt?.slice(0, 10) === today).length;
  return toBrief(out, {
    headline: hoje > 0 ? `Já praticaste ${plural(hoje, "skill", "skills")} hoje.` : "As tuas skills estão em dia.",
    detail: `${plural(list.length, "activa", "activas")}, nenhuma parada.`,
  });
}

/* —— Início —— */

export function greeting(now = new Date(), name = ""): string {
  const h = now.getHours();
  const g = h < 5 || h >= 19 ? "Boa noite" : h < 12 ? "Bom dia" : "Boa tarde";
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first ? `${g}, ${first}.` : `${g}.`;
}

export function longDatePt(now = new Date()): string {
  return `${WEEKDAY_LABEL[isoWeekday(now)]}, ${now.getDate()} de ${MONTHS_PT[now.getMonth()]}`;
}

/** Entre módulos, o que está a acontecer agora ganha; depois o mais urgente. */
export function pickLead<K extends string>(
  briefs: Record<K, Brief>,
): { module: K; item: BriefItem } | null {
  let best: { module: K; item: BriefItem } | null = null;
  for (const module of Object.keys(briefs) as K[]) {
    const item = briefs[module].lead;
    if (!item) continue;
    if (!best || RANK[item.tone] < RANK[best.item.tone]) best = { module, item };
  }
  return best;
}
