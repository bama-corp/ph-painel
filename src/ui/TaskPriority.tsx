import { DAY_BLOCK_LABEL, type Task, type TaskDayBlock } from "../domain/tasks";
import { usePomodoro } from "../domain/pomodoroStore";
import { FocusTimer } from "./FocusTimer";
import { TaskMeta } from "./TaskRow";

const BLOCKS = ["manha", "tarde", "noite"] as const satisfies readonly TaskDayBlock[];

/** A prioridade do dia em grande; se ainda não há, três sugestões para escolher uma. */
export function TaskPriority({
  task,
  suggestions,
  onDone,
  onOpen,
  onClear,
  onChoose,
  onBlock,
}: {
  task: Task | null;
  /** Por ordem de impacto. */
  suggestions: Task[];
  onDone: (task: Task) => void;
  onOpen: (task: Task) => void;
  onClear: (task: Task) => void;
  onChoose: (task: Task) => void;
  onBlock: (task: Task, block: TaskDayBlock) => void;
}) {
  const { running, endPrompt } = usePomodoro();

  if (!task) {
    return (
      <>
        {suggestions.length > 0 ? (
          <section className="tprio tprio-empty" aria-label="Prioridade de hoje">
            <h2 className="tprio-kicker">Qual é a prioridade de hoje?</h2>
            <p className="mt-1 text-sm text-ink/70">Pelo impacto, eu começava por uma destas.</p>
            <ul className="mt-3">
              {suggestions.map((t) => (
                <li key={t.id} className="tprio-pick">
                  <button type="button" className="trow-main" onClick={() => onOpen(t)}>
                    <span className="trow-title">{t.title}</span>
                    <TaskMeta task={t} />
                  </button>
                  <button
                    type="button"
                    className="tchip"
                    aria-label={`Escolher como prioridade: ${t.title}`}
                    onClick={() => onChoose(t)}
                  >
                    Escolher
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {running || endPrompt ? <FocusTimer task={null} /> : null}
      </>
    );
  }

  return (
    <section className="tprio" aria-label="Prioridade de hoje">
      <h2 className="tprio-kicker">Prioridade de hoje</h2>
      <button type="button" className="tprio-title" onClick={() => onOpen(task)}>
        {task.title}
      </button>
      <TaskMeta task={task} />
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-solid" onClick={() => onDone(task)}>
          Concluir
        </button>
        <button type="button" className="btn-ghost" onClick={() => onClear(task)}>
          Trocar
        </button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Altura do dia">
        {BLOCKS.map((b) => (
          <button
            key={b}
            type="button"
            className={task.dayBlock === b ? "tchip tchip-on" : "tchip"}
            aria-pressed={task.dayBlock === b}
            onClick={() => onBlock(task, task.dayBlock === b ? "" : b)}
          >
            {DAY_BLOCK_LABEL[b]}
          </button>
        ))}
      </div>
      <FocusTimer task={task} />
    </section>
  );
}
