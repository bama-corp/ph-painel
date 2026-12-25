import type { Routine, Weekday } from "./routines";

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export type RoutineTaskRef = {
  routineId?: string;
  due?: string;
  at?: string;
  status?: string;
};

function dateOf(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
}

function ymdOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addRoutineDays(ymd: string, n: number): string {
  const d = dateOf(ymd);
  d.setDate(d.getDate() + n);
  return ymdOf(d);
}

export function routineDaysBetween(from: string, to: string): number | null {
  if (!YMD.test(from) || !YMD.test(to)) return null;
  return Math.round((dateOf(to).getTime() - dateOf(from).getTime()) / 86_400_000);
}

/** 0 = segunda … 6 = domingo, no calendário local. */
export function routineWeekday(ymd: string): Weekday {
  return ((dateOf(ymd).getDay() + 6) % 7) as Weekday;
}

export function routineTaskDay(t: RoutineTaskRef): string {
  if (t.due && YMD.test(t.due)) return t.due;
  if (t.at && YMD.test(t.at)) return t.at;
  return "";
}

/** Tarefa nascida da rotina e já fora do dia em que valia. */
export function routineTaskSpent(t: RoutineTaskRef, today: string): boolean {
  if (!String(t.routineId ?? "").trim()) return false;
  const day = routineTaskDay(t);
  return Boolean(day) && day < today;
}

export function withoutSpentRoutineTasks<T extends RoutineTaskRef>(tasks: T[], today: string): T[] {
  return tasks.filter((t) => !routineTaskSpent(t, today));
}

/** Último dia desta rotina que já fechou. Hoje, se for o dia, ainda conta. */
export function lastClosedRoutineDay(weekday: Weekday, today: string): string {
  let d = today;
  for (let i = 0; i < 7; i++) {
    if (routineWeekday(d) === weekday) return d === today ? addRoutineDays(d, -7) : d;
    d = addRoutineDays(d, -1);
  }
  return addRoutineDays(today, -7);
}

/**
 * Quantos dias desde a última vez, só quando a última ocorrência já fechou sem ter sido feita.
 * O dia de hoje ainda não conta como falha.
 */
export function routineIdleDays(
  r: Pick<Routine, "weekday" | "doneYmd" | "lastSpawnYmd">,
  today: string,
): number | null {
  const last = lastClosedRoutineDay(r.weekday, today);
  if (r.doneYmd && r.doneYmd >= last) return null;
  const from = r.doneYmd || (r.lastSpawnYmd && r.lastSpawnYmd < today ? r.lastSpawnYmd : "");
  if (!from) return null;
  const n = routineDaysBetween(from, today);
  return n !== null && n > 0 ? n : null;
}

export function routineIdleLabel(
  r: Pick<Routine, "weekday" | "doneYmd" | "lastSpawnYmd">,
  today: string,
): string {
  const n = routineIdleDays(r, today);
  if (n === null) return "";
  return n === 1 ? "não se faz há 1 dia" : `não se faz há ${n} dias`;
}

/** A última conclusão vista nas tarefas, para o histórico não perder o que já foi feito. */
export function routineDoneFromTasks(
  routineId: string,
  currentDoneYmd: string,
  tasks: RoutineTaskRef[],
  today: string,
): string {
  let best = currentDoneYmd;
  for (const t of tasks) {
    if (t.routineId !== routineId || t.status !== "feita") continue;
    const day = routineTaskDay(t);
    if (!day || day > today) continue;
    if (!best || day > best) best = day;
  }
  return best;
}
