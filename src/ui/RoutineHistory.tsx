import { useEffect, useState } from "react";
import { onPrefsArrived, PREFS_SAVED_EVENT } from "../domain/cloudPrefs";
import { formatDatePt } from "../domain/money";
import {
  addDays,
  historyCells,
  loadRoutineHistory,
  ROUTINE_HISTORY_DAYS,
  routineStreak,
  type HistoryCell,
} from "../domain/routineHistory";
import { WEEKDAY_SHORT, WEEKDAYS } from "../domain/routines";
import { Mark } from "./Page";

// Nomes por extenso: o Tailwind apaga do CSS as classes montadas por concatenação.
function cellClass(c: HistoryCell): string {
  if (!c.known || c.total === 0) return "bg-ink/[0.07]";
  const pct = c.done / c.total;
  if (pct === 0) return "bg-rust/40";
  if (pct < 0.5) return "bg-pine/30";
  if (pct < 1) return "bg-pine/60";
  return "bg-pine";
}

export function RoutineHistory({ today }: { today: string }) {
  const [history, setHistory] = useState(loadRoutineHistory);
  const [picked, setPicked] = useState(today);

  useEffect(() => {
    const reload = () => setHistory(loadRoutineHistory());
    const off = onPrefsArrived(reload);
    window.addEventListener(PREFS_SAVED_EVENT, reload);
    return () => {
      off();
      window.removeEventListener(PREFS_SAVED_EVENT, reload);
    };
  }, []);

  const cells = historyCells(history, today);
  const week = cells.filter((c) => c.ymd > addDays(today, -7) && c.total > 0);
  const done = week.reduce((s, c) => s + c.done, 0);
  const total = week.reduce((s, c) => s + c.total, 0);
  const streak = routineStreak(history, today);
  const day = cells.find((c) => c.ymd === picked) ?? cells[cells.length - 1]!;

  return (
    <section className="mt-12">
      <div className="section-head">
        <Mark tone="pine" />
        <h2 className="section-title">Histórico · {ROUTINE_HISTORY_DAYS} dias</h2>
      </div>
      <p className="mt-2 text-sm text-ink/75">
        Últimos 7 dias: <span className="num font-semibold text-ink">{total ? Math.round((done / total) * 100) : 0}%</span>
        {" · "}
        <span className="num font-semibold text-ink">{streak}</span>{" "}
        {streak === 1 ? "dia seguido" : "dias seguidos"} com metade ou mais feita.
      </p>

      <div className="mt-5 flex max-w-xl gap-2">
        <div className="grid shrink-0 grid-rows-7 gap-1 text-[0.72rem] leading-none text-ink/65" aria-hidden>
          {WEEKDAYS.map((d) => (
            <span key={d} className="flex items-center">
              {WEEKDAY_SHORT[d]}
            </span>
          ))}
        </div>
        <div className="grid min-w-0 flex-1 grid-flow-col grid-rows-7 gap-1">
          {cells.map((c) => (
            <button
              key={c.ymd}
              type="button"
              aria-pressed={c.ymd === day.ymd}
              aria-label={`${formatDatePt(c.ymd)}: ${c.known ? `${c.done} de ${c.total}` : "sem registo"}`}
              onClick={() => setPicked(c.ymd)}
              className={`h-5 min-w-0 ${cellClass(c)} ${c.ymd === day.ymd ? "outline outline-2 outline-ink" : ""}`}
            />
          ))}
        </div>
      </div>
      <p className="mt-3 text-sm text-ink" role="status">
        {formatDatePt(day.ymd)}
        {" · "}
        {day.known ? (
          <>
            <span className="num">{day.done}</span> de <span className="num">{day.total}</span> feitas
          </>
        ) : (
          "sem registo"
        )}
      </p>
    </section>
  );
}
