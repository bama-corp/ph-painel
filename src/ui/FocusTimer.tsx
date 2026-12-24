import { useEffect } from "react";
import type { Task } from "../domain/tasks";
import { formatPomodoro, usePomodoro } from "../domain/pomodoroStore";

function EndPromptBar() {
  const { endPrompt, endStop, endExtend, endMarkDone, endToBreak } = usePomodoro();
  if (!endPrompt) return null;
  return (
    <div className="mt-3" role="status">
      <p className="text-sm text-ink/80">Acabou o tempo. O que fazes?</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button type="button" className="tchip tchip-on" onClick={endMarkDone}>
          Está feita
        </button>
        <button type="button" className="tchip" onClick={endExtend}>
          Mais 5 min
        </button>
        <button type="button" className="tchip" onClick={endToBreak}>
          Pausa
        </button>
        <button type="button" className="tchip" onClick={endStop}>
          Parar
        </button>
      </div>
    </div>
  );
}

/** Relógio de foco da tarefa dada. Parado, segue-a; a contar, fica com a que já tinha. */
export function FocusTimer({ task }: { task: Task | null }) {
  const {
    floating,
    setFloating,
    mode,
    task: current,
    taskId,
    setTaskId,
    left,
    running,
    toggleRunning,
    reset,
    startWork,
    modeLabel,
    cycleLabel,
    endPrompt,
  } = usePomodoro();

  const wanted = task?.id;
  useEffect(() => {
    if (wanted && wanted !== taskId && !running && !endPrompt) setTaskId(wanted);
  }, [wanted, taskId, running, endPrompt, setTaskId]);

  const other = current && current.id !== wanted ? current.title : "";

  return (
    <div className={running ? "tfocus tfocus-live" : "tfocus"} role="group" aria-label="Tempo de foco">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-ink/70">
          {running ? modeLabel : "Tempo de foco"} · {cycleLabel}
        </p>
        <button
          type="button"
          className="min-h-9 text-sm text-ink/70 hover:text-ink"
          aria-pressed={floating}
          onClick={() => setFloating(!floating)}
        >
          {floating ? "Trazer para aqui" : "Pôr no canto"}
        </button>
      </div>
      {other ? <p className="mt-1 text-sm text-ink">{other}</p> : null}
      {floating ? (
        <p className="mt-1 text-sm text-ink/70">O relógio está no canto do ecrã.</p>
      ) : (
        <>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className={`tfocus-time ${running || endPrompt ? "text-live" : ""}`}>{formatPomodoro(left)}</p>
            {endPrompt ? null : (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={running ? "tchip" : "tchip tchip-on"} onClick={toggleRunning}>
                  {running ? "Pausar" : "Começar"}
                </button>
                <button type="button" className="tchip" onClick={reset}>
                  Reiniciar
                </button>
                {mode !== "work" ? (
                  <button type="button" className="tchip" onClick={startWork}>
                    Saltar pausa
                  </button>
                ) : null}
              </div>
            )}
          </div>
          <EndPromptBar />
        </>
      )}
    </div>
  );
}
