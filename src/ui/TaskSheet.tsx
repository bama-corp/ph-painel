import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { formatDatePt } from "../domain/money";
import { todayYmd } from "../domain/routines";
import {
  IMPACT_TIER_LABEL,
  impactScore,
  impactTier,
  KANBAN_COLUMNS,
  STATUS_LABEL,
  type Task,
  type TaskStatus,
} from "../domain/tasks";
import { addDays } from "../domain/tasksDay";
import { DateField } from "./DateField";
import { Select, type SelectOption } from "./Select";
import { AREA_OPTIONS, DAY_BLOCK_OPTIONS, QUADRANT_OPTIONS, REPEAT_OPTIONS, TIMEBOX_OPTIONS } from "./taskOptions";
import { TaskSubtasks } from "./TaskSubtasks";
import { useAssistantSheet } from "./useAssistantSheet";

export type TaskPatch = Partial<
  Pick<
    Task,
    | "title"
    | "note"
    | "due"
    | "quadrant"
    | "focusToday"
    | "timeboxMin"
    | "dayBlock"
    | "area"
    | "projectId"
    | "skillId"
    | "subtasks"
    | "repeat"
  >
>;

const STATUS_OPTIONS: SelectOption<TaskStatus>[] = (["inbox", ...KANBAN_COLUMNS] as TaskStatus[]).map((s) => ({
  value: s,
  label: STATUS_LABEL[s],
  tone: s === "inbox" ? "soft" : s === "feita" ? "pine" : "ink",
}));

/** Tudo o que se pode mudar numa tarefa. Em baixo no telemóvel, ao lado no computador. */
export function TaskSheet({
  task,
  error,
  projectOptions,
  skillOptions,
  onUpdate,
  onStatus,
  onToggleDone,
  onTogglePriority,
  onRemove,
  onClose,
}: {
  task: Task;
  error: string;
  projectOptions: SelectOption<string>[];
  skillOptions: SelectOption<string>[];
  onUpdate: (patch: TaskPatch) => void;
  onStatus: (status: TaskStatus) => void;
  onToggleDone: () => void;
  onTogglePriority: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(task.title);
  const [note, setNote] = useState(task.note);
  const feita = task.status === "feita";
  const today = todayYmd();
  useAssistantSheet(ref, true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!el.open) el.showModal();
    return () => el.close();
  }, []);

  useEffect(() => setTitle(task.title), [task.title]);
  useEffect(() => setNote(task.note), [task.note]);

  function close() {
    // Um campo a meio não se perde: subtarefas gravam ao perder o foco, título e nota aqui.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    commitTitle();
    commitNote();
    onClose();
  }

  function commitTitle() {
    const next = title.trim();
    if (!next) setTitle(task.title);
    else if (next !== task.title) onUpdate({ title: next });
  }

  function commitNote() {
    if (note.trim() !== task.note) onUpdate({ note: note.trim() });
  }

  /** Escape com uma lista aberta fecha a lista, não a tarefa. */
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape" && ref.current?.querySelector('[data-open="true"]')) e.preventDefault();
  }

  const quickDue: [string, string][] = [
    ["Hoje", today],
    ["Amanhã", addDays(today, 1)],
    ["+7 dias", addDays(today, 7)],
  ];

  return (
    <dialog
      ref={ref}
      className="tsheet"
      aria-label={`Tarefa: ${task.title}`}
      onKeyDownCapture={onKeyDown}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="tsheet-panel">
        <div className="tsheet-head">
          <p className="text-sm text-ink/70">{STATUS_LABEL[task.status]}</p>
          <button type="button" className="tsheet-close" onClick={close} aria-label="Fechar">
            ×
          </button>
        </div>

        <div className="tsheet-body">
          <textarea
            aria-label="Título"
            className={`tsheet-title ${feita ? "line-through opacity-70" : ""}`}
            rows={title.length > 34 ? 2 : 1}
            value={title}
            onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              e.currentTarget.blur();
            }}
          />

          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={feita ? "btn-ghost" : "btn-solid"} onClick={onToggleDone}>
              {feita ? "Reabrir" : "Concluir"}
            </button>
            {feita ? null : (
              <button type="button" className="btn-ghost" aria-pressed={task.focusToday} onClick={onTogglePriority}>
                {task.focusToday ? "Tirar de prioridade" : "Prioridade de hoje"}
              </button>
            )}
          </div>
          {error ? (
            <p className="mt-3 text-sm text-rust" role="alert">
              {error}
            </p>
          ) : null}

          <div className="mt-6">
            <p className="field-label">Prazo</p>
            <DateField value={task.due} onChange={(due) => onUpdate({ due })} clearable placeholder="Sem prazo" />
            <div className="mt-2.5 flex flex-wrap gap-2">
              {quickDue.map(([label, ymd]) => (
                <button
                  key={ymd}
                  type="button"
                  className={task.due === ymd ? "tchip tchip-on" : "tchip"}
                  aria-pressed={task.due === ymd}
                  onClick={() => onUpdate({ due: ymd })}
                >
                  {label}
                </button>
              ))}
              {task.due ? (
                <button type="button" className="tchip tchip-quiet" onClick={() => onUpdate({ due: "" })}>
                  Tirar prazo
                </button>
              ) : null}
            </div>
          </div>

          <label className="field-label mt-6 block">
            Nota
            <textarea
              className="field resize-y"
              rows={Math.min(6, note.split("\n").length + 1)}
              placeholder="Contexto, se fizer falta"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onBlur={commitNote}
            />
          </label>

          <TaskSubtasks subtasks={task.subtasks} onChange={(subtasks) => onUpdate({ subtasks })} />

          <div className="tsheet-fields">
            <div className="field-label">
              Estado
              <Select aria-label="Estado" value={task.status} onChange={onStatus} options={STATUS_OPTIONS} />
            </div>
            <div className="field-label">
              O que fazer com ela
              <Select
                aria-label="O que fazer com ela"
                value={task.quadrant}
                onChange={(quadrant) => onUpdate({ quadrant })}
                options={QUADRANT_OPTIONS}
              />
            </div>
            <div className="field-label">
              Área
              <Select aria-label="Área" value={task.area} onChange={(area) => onUpdate({ area })} options={AREA_OPTIONS} />
            </div>
            <div className="field-label">
              Projecto
              <Select
                aria-label="Projecto"
                value={task.projectId}
                onChange={(projectId) => onUpdate({ projectId })}
                options={projectOptions}
              />
            </div>
            <div className="field-label">
              Duração
              <Select
                aria-label="Duração"
                value={String(task.timeboxMin)}
                onChange={(v) => onUpdate({ timeboxMin: Number(v) })}
                options={TIMEBOX_OPTIONS}
              />
            </div>
            <div className="field-label">
              Altura do dia
              <Select
                aria-label="Altura do dia"
                value={task.dayBlock}
                onChange={(dayBlock) => onUpdate({ dayBlock })}
                options={DAY_BLOCK_OPTIONS}
              />
            </div>
            <div className="field-label">
              Repetição
              <Select
                aria-label="Repetição"
                value={task.repeat}
                onChange={(repeat) => onUpdate({ repeat })}
                options={REPEAT_OPTIONS}
              />
            </div>
            {skillOptions.length > 1 ? (
              <div className="field-label">
                Competência
                <Select
                  aria-label="Competência"
                  value={task.skillId}
                  onChange={(skillId) => onUpdate({ skillId })}
                  options={skillOptions}
                />
              </div>
            ) : null}
          </div>

          <div className="tsheet-foot">
            <p>
              Criada a {formatDatePt(task.at)}
              {feita ? "" : ` · ${IMPACT_TIER_LABEL[impactTier(impactScore(task, today))].toLowerCase()}`}
              {task.projectId ? (
                <>
                  {" · "}
                  <Link to={`/projectos/${task.projectId}`} className="border-b border-ink/25 hover:border-ink">
                    Abrir projecto
                  </Link>
                </>
              ) : null}
            </p>
            <button type="button" className="min-h-11 shrink-0 text-rust hover:underline" onClick={onRemove}>
              Apagar
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
