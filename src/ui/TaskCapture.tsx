import { useState, type FormEvent } from "react";
import { todayYmd } from "../domain/routines";
import type { TaskArea, TaskQuadrant, TaskRepeat } from "../domain/tasks";
import { addDays } from "../domain/tasksDay";
import { DateField } from "./DateField";
import { Select, type SelectOption } from "./Select";
import { AREA_OPTIONS, QUADRANT_OPTIONS, REPEAT_OPTIONS } from "./taskOptions";

export type CaptureDraft = {
  title: string;
  note: string;
  due: string;
  area: TaskArea;
  quadrant: TaskQuadrant;
  projectId: string;
  repeat: TaskRepeat;
  priority: boolean;
};

const EMPTY: CaptureDraft = {
  title: "",
  note: "",
  due: "",
  area: "",
  quadrant: "",
  projectId: "",
  repeat: "",
  priority: false,
};

/** Escreve e Enter. O prazo está a um toque; o resto só aparece se o pedires. */
export function TaskCapture({
  placeholder,
  projectOptions,
  onAdd,
}: {
  placeholder: string;
  projectOptions: SelectOption<string>[];
  /** Devolve o motivo, se não gravar. */
  onAdd: (draft: CaptureDraft) => string | null;
}) {
  const [draft, setDraft] = useState(EMPTY);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState("");
  const today = todayYmd();
  const tomorrow = addDays(today, 1);
  const open = more || draft.title.trim() !== "";

  function set<K extends keyof CaptureDraft>(key: K, value: CaptureDraft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!draft.title.trim()) return;
    const reason = onAdd(draft);
    setErr(reason ?? "");
    if (reason) return;
    setDraft(EMPTY);
    setMore(false);
  }

  return (
    <form onSubmit={onSubmit} className={more ? "tcap tcap-more" : "tcap"} aria-label="Nova tarefa">
      <div className="tcap-line">
        <span className="tcap-plus" aria-hidden>
          +
        </span>
        <input
          className="tcap-input"
          value={draft.title}
          onChange={(e) => set("title", e.target.value)}
          placeholder={placeholder}
          aria-label="Escrever uma tarefa"
          enterKeyHint="done"
          autoComplete="off"
        />
        {open ? (
          <button type="submit" className="btn-solid tcap-add" disabled={!draft.title.trim()}>
            Adicionar
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="tcap-chips">
          {(
            [
              ["Hoje", today],
              ["Amanhã", tomorrow],
            ] as const
          ).map(([label, ymd]) => (
            <button
              key={ymd}
              type="button"
              className={draft.due === ymd ? "tchip tchip-on" : "tchip"}
              aria-pressed={draft.due === ymd}
              onClick={() => set("due", draft.due === ymd ? "" : ymd)}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className="tchip tchip-quiet"
            aria-expanded={more}
            onClick={() => setMore((v) => !v)}
          >
            {more ? "Menos opções" : "Mais opções"}
          </button>
        </div>
      ) : null}

      {more ? (
        <div className="tcap-form">
          <div className="field-label">
            Prazo
            <DateField value={draft.due} onChange={(v) => set("due", v)} clearable placeholder="Sem prazo" />
          </div>
          <div className="field-label">
            Repetição
            <Select aria-label="Repetição" value={draft.repeat} onChange={(v) => set("repeat", v)} options={REPEAT_OPTIONS} />
          </div>
          <div className="field-label">
            Área
            <Select aria-label="Área" value={draft.area} onChange={(v) => set("area", v)} options={AREA_OPTIONS} />
          </div>
          <div className="field-label">
            Projecto
            <Select aria-label="Projecto" value={draft.projectId} onChange={(v) => set("projectId", v)} options={projectOptions} />
          </div>
          <div className="field-label">
            O que fazer com ela
            <Select aria-label="O que fazer com ela" value={draft.quadrant} onChange={(v) => set("quadrant", v)} options={QUADRANT_OPTIONS} />
          </div>
          <label className="flex min-h-11 items-center gap-2.5 self-end text-sm text-ink/80">
            <input
              type="checkbox"
              checked={draft.priority}
              onChange={(e) => set("priority", e.target.checked)}
              className="h-4 w-4 accent-[rgb(var(--pine))]"
            />
            É a prioridade de hoje
          </label>
          <label className="field-label col-span-2">
            Nota
            <textarea
              className="field min-h-[4rem] resize-y"
              value={draft.note}
              onChange={(e) => set("note", e.target.value)}
              placeholder="Contexto, se fizer falta"
            />
          </label>
        </div>
      ) : null}

      {err ? (
        <p className="mt-2 text-sm text-rust" role="alert">
          {err}
        </p>
      ) : null}
    </form>
  );
}
