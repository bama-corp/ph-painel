import { notifyPrefsSaved, PREF_ROUTINE_HISTORY } from "./cloudPrefs";
import { isoWeekday, type Routine } from "./routines";

/** Um dia de rotina: quantas estavam marcadas e quais ficaram feitas. */
export type RoutineDay = { id: string; total: number; done: string[] };

export const ROUTINE_HISTORY_DAYS = 90;
const KEEP_DAYS = 120;

function dateOf(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
}

export function addDays(ymd: string, n: number): string {
  const d = dateOf(ymd);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function coerceHistory(raw: unknown): RoutineDay[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const r = x as Partial<RoutineDay> | null;
    if (!r || typeof r.id !== "string" || !Array.isArray(r.done)) return [];
    const done = r.done.filter((v): v is string => typeof v === "string");
    return [{ id: r.id, total: Math.max(Number(r.total) || 0, done.length), done }];
  });
}

export function loadRoutineHistory(): RoutineDay[] {
  try {
    return coerceHistory(JSON.parse(localStorage.getItem(PREF_ROUTINE_HISTORY) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveRoutineHistory(list: RoutineDay[]) {
  localStorage.setItem(PREF_ROUTINE_HISTORY, JSON.stringify(list));
  notifyPrefsSaved();
}

/**
 * Actualiza o dia de hoje e junta o que ficou feito em dias anteriores. Cada rotina só guarda a
 * última data em que foi feita, por isso é aqui que o passado fica escrito.
 */
export function recordRoutineDays(
  history: RoutineDay[],
  routines: Routine[],
  today: string,
): RoutineDay[] {
  const byDay = new Map(history.map((d) => [d.id, d]));
  const planned = (ymd: string) =>
    routines.filter((r) => r.active && r.weekday === isoWeekday(dateOf(ymd))).length;

  for (const ymd of new Set(routines.map((r) => r.doneYmd).filter((d) => d && d < today))) {
    const old = byDay.get(ymd);
    const done = [
      ...new Set([
        ...(old?.done ?? []),
        ...routines.filter((r) => r.doneYmd === ymd).map((r) => r.id),
      ]),
    ].sort();
    byDay.set(ymd, { id: ymd, total: Math.max(old?.total ?? planned(ymd), done.length), done });
  }

  const doneToday = routines.filter((r) => r.doneYmd === today).map((r) => r.id).sort();
  const total = Math.max(planned(today), doneToday.length);
  if (total > 0) byDay.set(today, { id: today, total, done: doneToday });

  const oldest = addDays(today, -KEEP_DAYS);
  const next = [...byDay.values()]
    .filter((d) => d.id >= oldest)
    .sort((a, b) => b.id.localeCompare(a.id));
  return JSON.stringify(next) === JSON.stringify(history) ? history : next;
}

export type HistoryCell = { ymd: string; done: number; total: number; known: boolean };

/** Do mais antigo ao mais recente, a começar numa segunda-feira. */
export function historyCells(history: RoutineDay[], today: string): HistoryCell[] {
  const byDay = new Map(history.map((d) => [d.id, d]));
  let start = addDays(today, -(ROUTINE_HISTORY_DAYS - 1));
  start = addDays(start, -isoWeekday(dateOf(start)));
  const out: HistoryCell[] = [];
  for (let d = start; d <= today; d = addDays(d, 1)) {
    const row = byDay.get(d);
    out.push({ ymd: d, done: row?.done.length ?? 0, total: row?.total ?? 0, known: Boolean(row) });
  }
  return out;
}

/** Dias seguidos com pelo menos metade feita. Hoje só conta quando já lá chegou. */
export function routineStreak(history: RoutineDay[], today: string): number {
  const good = new Set(
    history.filter((d) => d.total > 0 && d.done.length / d.total >= 0.5).map((d) => d.id),
  );
  let d = good.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (good.has(d)) {
    n += 1;
    d = addDays(d, -1);
  }
  return n;
}
