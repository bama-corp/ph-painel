import { useMemo } from "react";
import { useNow } from "./Briefing";
import { Link } from "react-router-dom";
import { entityMeta } from "../domain/labels";
import {
  activeEventAlerts,
  formatEventCountdown,
  minutesUntil,
  upcomingTimedEvents,
} from "../domain/calendarEvents";
import { formatDatePt } from "../domain/money";
import { isEventTask, parseEventNote, type Task } from "../domain/tasks";
import { eventAlertHeadline } from "./useEventReminders";
import { Mark } from "./Page";
import type { AppState } from "../domain/types";

type Props = {
  tasks: Task[];
  financeState: Pick<AppState, "companies" | "hiddenCompanyIds">;
  onSelect?: (id: string) => void;
  className?: string;
};

export function CalendarAlertStrip({ tasks, financeState, onSelect, className = "" }: Props) {
  const now = useNow();
  const alerts = useMemo(() => activeEventAlerts(tasks, now.getTime()), [tasks, now]);
  if (alerts.length === 0) return null;

  const top = alerts[0]!;
  const hot = top.phase === "now" || top.phase === "lead";

  return (
    <div
      className={`cal-alert-strip ${hot ? "now-live" : "now-live-quiet"} ${className}`}
      role="status"
    >
      <p className="text-sm text-ink">
        {eventAlertHeadline(top.row.task.title, top.row.time, top.row.startMs)}
        {top.row.place ? ` · ${top.row.place}` : ""}
      </p>
      {alerts.length > 1 ? (
        <p className="mt-1 text-[0.82rem] text-ink/70">+{alerts.length - 1} evento(s) nas próximas horas</p>
      ) : null}
      {onSelect ? (
        <button
          type="button"
          className="mt-2 text-xs text-moss hover:text-ink"
          onClick={() => onSelect(top.row.task.id)}
        >
          Ver no calendário
        </button>
      ) : (
        <Link to="/tarefas/calendario" className="mt-2 inline-block text-xs text-moss hover:text-ink">
          Abrir calendário
        </Link>
      )}
    </div>
  );
}

export function CalendarUpcoming({
  tasks,
  financeState,
  onSelect,
  className = "",
}: Props) {
  const now = useNow();
  const rows = useMemo(
    () =>
      upcomingTimedEvents(tasks.filter(isEventTask), now.getTime(), {
        days: 14,
        limit: 10,
      }),
    [tasks, now],
  );

  const noTime = useMemo(
    () =>
      tasks.filter(
        (t) =>
          isEventTask(t) &&
          t.status !== "feita" &&
          t.due &&
          !parseEventNote(t.note).time,
      ).length,
    [tasks],
  );

  if (rows.length === 0 && noTime === 0) {
    return (
      <p className={`text-sm text-ink/70 ${className}`}>
        Nenhum evento com hora nos próximos 14 dias. Cria um em «+ Evento» com data e hora para
        lembretes.
      </p>
    );
  }

  return (
    <section className={className} aria-label="Eventos a chegar">
      <p className="eyebrow flex items-center gap-2">
        <Mark tone="live" />
        A chegar
      </p>
      {rows.length > 0 ? (
        <ul className="cal-upcoming-list mt-3">
          {rows.map((row) => {
            const meta = entityMeta(financeState, row.task.entityId);
            const mins = minutesUntil(row.startMs);
            const when = row.task.due ? formatDatePt(row.task.due) : "";
            return (
              <li key={row.task.id}>
                <button
                  type="button"
                  className="cal-upcoming-row w-full text-left"
                  onClick={() => onSelect?.(row.task.id)}
                >
                  <span className="cal-upcoming-when num tabular-nums">
                    {row.time}
                    <span className="block text-[0.72rem] font-normal text-ink/60">
                      {formatEventCountdown(mins)}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">{row.task.title}</span>
                    <span className="mt-0.5 block text-[0.82rem] text-ink/65">
                      {when}
                      {row.place ? ` · ${row.place}` : ""}
                      {" · "}
                      {meta.short}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {noTime > 0 ? (
        <p className="mt-3 text-[0.82rem] text-ink/65">
          {noTime} evento(s) com data mas sem hora — não disparam lembrete. Edita e acrescenta a
          hora.
        </p>
      ) : null}
    </section>
  );
}