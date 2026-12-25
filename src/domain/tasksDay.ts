import { formatDatePt } from "./money";
import { routineTaskSpent } from "./routineDayTasks";
import { WEEKDAY_LABEL, isoWeekday } from "./routines";
import { rankByImpact, type Task } from "./tasks";

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Dias de `from` a `to` (negativo = já passou). `null` se alguma data não for válida. */
export function daysBetween(from: string, to: string): number | null {
  if (!YMD.test(from) || !YMD.test(to)) return null;
  const n = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  return Number.isNaN(n) ? null : n;
}

export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Prazo como se diz em voz alta: «há 12 dias», «ontem», «hoje», «amanhã», «sexta», «3 jan 2027». */
export function relativeDue(due: string, today: string): string {
  const n = daysBetween(today, due);
  if (n === null) return "";
  if (n < -1) return `há ${-n} dias`;
  if (n === -1) return "ontem";
  if (n === 0) return "hoje";
  if (n === 1) return "amanhã";
  if (n < 7) return WEEKDAY_LABEL[isoWeekday(new Date(`${due}T12:00:00`))].toLowerCase();
  return formatDatePt(due);
}

/** A prioridade do dia. Se por algum motivo houver mais do que uma, fica a de maior impacto. */
export function dayPriority(tasks: Task[], today: string): Task | null {
  return rankByImpact(
    tasks.filter((t) => t.focusToday && t.status !== "feita" && !routineTaskSpent(t, today)),
    today,
  )[0] ?? null;
}

export type DayGroups = {
  overdue: Task[];
  today: Task[];
  /** Com prazo nos próximos 7 dias. */
  next: Task[];
  /** Na caixa de entrada, sem prazo próximo que as ponha noutro grupo. */
  inbox: Task[];
  /** Já esclarecidas, sem prazo ou com prazo mais longe: só na Lista. */
  later: Task[];
};

/** Cada tarefa aberta fica num só grupo. A prioridade tem o seu próprio lugar, fora deles. */
export function dayGroups(tasks: Task[], today: string, priorityId?: string): DayGroups {
  const out: DayGroups = { overdue: [], today: [], next: [], inbox: [], later: [] };
  for (const t of tasks) {
    if (t.status === "feita" || t.id === priorityId || routineTaskSpent(t, today)) continue;
    const n = daysBetween(today, t.due);
    if (n !== null && n < 0) out.overdue.push(t);
    else if (n === 0 || t.focusToday) out.today.push(t);
    else if (n !== null && n <= 7) out.next.push(t);
    else if (t.status === "inbox") out.inbox.push(t);
    else out.later.push(t);
  }
  const byDue = (a: Task, b: Task) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title, "pt");
  out.overdue.sort(byDue);
  out.next.sort(byDue);
  out.today = rankByImpact(out.today, today);
  return out;
}
