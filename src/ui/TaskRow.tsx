import { useProjects } from "../domain/projectsStore";
import { todayYmd } from "../domain/routines";
import { areaLabel, TASK_REPEAT_LABEL, type Task } from "../domain/tasks";
import { relativeDue } from "../domain/tasksDay";
import { dueUrgency, dueUrgencyClass } from "../domain/tasksReview";

/** Uma linha: prazo · área · projecto · o que mais houver. */
export function TaskMeta({ task, hideDue = false }: { task: Task; hideDue?: boolean }) {
  const { projects } = useProjects();
  const today = todayYmd();
  const feita = task.status === "feita";
  const due = hideDue ? "" : relativeDue(task.due, today);
  const rest = [
    areaLabel(task.area),
    task.projectId ? projects.find((p) => p.id === task.projectId)?.name : "",
    task.timeboxMin > 0 ? `${task.timeboxMin} min` : "",
    task.subtasks.length ? `${task.subtasks.filter((s) => s.done).length} de ${task.subtasks.length} passos` : "",
    task.repeat ? TASK_REPEAT_LABEL[task.repeat].toLowerCase() : "",
  ].filter(Boolean);
  if (!due && rest.length === 0) return null;
  return (
    <span className="trow-meta">
      {due ? (
        <span className={feita ? undefined : `font-medium ${dueUrgencyClass(dueUrgency(task.due, today))}`}>{due}</span>
      ) : null}
      {due && rest.length ? " · " : null}
      {rest.join(" · ")}
    </span>
  );
}

export type TaskRowActions = {
  onToggleDone: (task: Task) => void;
  onOpen: (task: Task) => void;
  onTogglePriority: (task: Task) => void;
};

/** Marca à esquerda conclui, o texto abre a tarefa, a estrela escolhe a prioridade do dia. */
export function TaskRow({
  task,
  hideDue,
  onToggleDone,
  onOpen,
  onTogglePriority,
}: TaskRowActions & {
  task: Task;
  /** Quando o grupo já diz o prazo («Hoje»). */
  hideDue?: boolean;
}) {
  const feita = task.status === "feita";
  return (
    <li className={feita ? "trow trow-done" : "trow"}>
      <TaskTick task={task} onToggle={() => onToggleDone(task)} />
      <button type="button" className="trow-main" onClick={() => onOpen(task)}>
        <span className="trow-title">{task.title}</span>
        <TaskMeta task={task} hideDue={hideDue} />
      </button>
      {feita ? null : (
        <button
          type="button"
          className="trow-star"
          aria-pressed={task.focusToday}
          aria-label={`Prioridade de hoje: ${task.title}`}
          title={task.focusToday ? "Deixar de ser a prioridade de hoje" : "Escolher como prioridade de hoje"}
          onClick={() => onTogglePriority(task)}
        >
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden>
            <path
              d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z"
              fill={task.focusToday ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}
    </li>
  );
}

export function TaskTick({ task, onToggle }: { task: Task; onToggle: () => void }) {
  const feita = task.status === "feita";
  return (
    <button
      type="button"
      className="trow-tick"
      aria-label={`${feita ? "Reabrir" : "Concluir"}: ${task.title}`}
      title={feita ? "Reabrir" : "Concluir"}
      onClick={onToggle}
    >
      <span className={feita ? "trow-box trow-box-on" : "trow-box"} aria-hidden>
        <svg viewBox="0 0 16 16" width="14" height="14">
          <path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </span>
    </button>
  );
}
