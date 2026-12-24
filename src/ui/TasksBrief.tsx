import { useMemo } from "react";
import { longDatePt, tasksBrief } from "../domain/briefing";
import { isoWeekday } from "../domain/routines";
import { useRoutines } from "../domain/routinesStore";
import { useStore } from "../domain/store";
import { WEEKDAY_AREA_FOCUS } from "../domain/tasks";
import { useTasks } from "../domain/tasksStore";
import type { EntityId } from "../domain/types";
import { Briefing, useNow } from "./Briefing";

/** A lista de tarefas já mostra a prioridade: o ponto de situação fala do resto. */
const NA_PAGINA = ["foco", "sem-foco"];

export function TasksBrief({ scope, lead = false }: { scope: EntityId; lead?: boolean }) {
  const { tasks } = useTasks();
  const { routines } = useRoutines();
  const { state } = useStore();
  const now = useNow();
  const day = WEEKDAY_AREA_FOCUS[isoWeekday(now)];
  const brief = useMemo(() => {
    const full = tasksBrief(tasks, routines, scope, now, state);
    if (!lead || !full.lead) return full;
    const first = [full.lead, ...full.also].find((i) => !NA_PAGINA.includes(i.id));
    return first ? { ...full, lead: first, also: [] } : null;
  }, [tasks, routines, scope, now, state, lead]);

  if (!brief) return null;
  return <Briefing brief={brief} kicker={`${longDatePt(now)} · ${day.label}, ${day.hours}`} />;
}
