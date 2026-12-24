import { addDays } from "./tasksDay";
import { isEventTask, parseEventNote, type Task } from "./tasks";
import { todayIso } from "./money";

/** Igual ao servidor (`server/reminders.mjs`). */
export const EVENT_LEAD_MIN = 30;

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^\d{2}:\d{2}$/;

export function eventHasTime(task: Pick<Task, "note">): boolean {
  return HHMM.test(parseEventNote(task.note ?? "").time);
}

/**
 * Início do evento no relógio deste aparelho (data `due` + `@hora` = hora local).
 * Lembretes in-app e contagem usam `Date.now()` no mesmo relógio.
 * O ntfy no servidor usa `NOTIFY_TZ_OFFSET_MIN` (cron) — idealmente alinhado ao teu fuso habitual.
 */
export function eventStartMs(due: string, time: string): number | null {
  if (!YMD.test(due) || !HHMM.test(time)) return null;
  const [y, mo, d] = due.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const t = new Date(y, mo - 1, d, hh, mm, 0, 0).getTime();
  return Number.isFinite(t) ? t : null;
}

export type CalendarEventRow = {
  task: Task;
  time: string;
  place: string;
  startMs: number;
};

export function openTimedEvents(tasks: Task[]): CalendarEventRow[] {
  const out: CalendarEventRow[] = [];
  for (const t of tasks) {
    if (!isEventTask(t) || t.status === "feita" || !t.due) continue;
    const { time, place } = parseEventNote(t.note ?? "");
    const startMs = eventStartMs(t.due, time);
    if (startMs == null) continue;
    out.push({ task: t, time, place, startMs });
  }
  return out;
}

/** Eventos futuros (com hora), ordenados pelo início. */
export function upcomingTimedEvents(
  tasks: Task[],
  now = Date.now(),
  opts?: { days?: number; limit?: number },
): CalendarEventRow[] {
  const days = opts?.days ?? 14;
  const limit = opts?.limit ?? 12;
  const endYmd = addDays(todayIso(new Date(now)), days);
  const endMs = eventStartMs(endYmd, "23:59") ?? now + days * 86_400_000;

  return openTimedEvents(tasks)
    .filter((e) => e.startMs >= now - 5 * 60_000 && e.startMs <= endMs)
    .sort((a, b) => a.startMs - b.startMs)
    .slice(0, limit);
}

export function minutesUntil(startMs: number, now = Date.now()): number {
  return Math.round((startMs - now) / 60_000);
}

export function formatEventCountdown(mins: number): string {
  if (mins <= 0) return "agora";
  if (mins < 60) return `daqui a ${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (m === 0) return `daqui a ${h} h`;
  return `daqui a ${h} h ${m} min`;
}

export type EventAlertPhase = "now" | "lead" | "soon" | null;

/** `lead` = na janela dos 30 min antes; `soon` = nas próximas 2 h; `now` = ±5 min do início. */
export function eventAlertPhase(
  startMs: number,
  now = Date.now(),
  leadMin = EVENT_LEAD_MIN,
): EventAlertPhase {
  const mins = minutesUntil(startMs, now);
  if (mins <= 5 && mins >= -5) return "now";
  if (mins > 0 && mins <= leadMin) return "lead";
  if (mins > leadMin && mins <= 120) return "soon";
  return null;
}

export function activeEventAlerts(
  tasks: Task[],
  now = Date.now(),
): { phase: EventAlertPhase; row: CalendarEventRow }[] {
  const out: { phase: EventAlertPhase; row: CalendarEventRow }[] = [];
  for (const row of openTimedEvents(tasks)) {
    const phase = eventAlertPhase(row.startMs, now);
    if (phase) out.push({ phase, row });
  }
  out.sort((a, b) => a.row.startMs - b.row.startMs);
  return out;
}

export function reminderDedupeKey(task: Task, kind: "lead" | "start"): string {
  return `${task.id}:${task.updatedAt}:${kind}`;
}