import {
  DAY_BLOCK_LABEL,
  QUADRANT_LABEL,
  TASK_AREA_LABEL,
  TASK_AREAS,
  TASK_REPEAT_LABEL,
  TIMEBOX_PRESETS,
  type TaskArea,
  type TaskDayBlock,
  type TaskQuadrant,
  type TaskRepeat,
} from "../domain/tasks";
import type { SelectOption } from "./Select";

export const QUADRANT_OPTIONS: SelectOption<TaskQuadrant>[] = [
  { value: "", label: "Por decidir", tone: "soft" },
  { value: "fazer", label: QUADRANT_LABEL.fazer, tone: "copper" },
  { value: "agendar", label: QUADRANT_LABEL.agendar, tone: "pine" },
  { value: "delegar", label: QUADRANT_LABEL.delegar, tone: "moss" },
  { value: "eliminar", label: QUADRANT_LABEL.eliminar, tone: "rust" },
];

export const TIMEBOX_OPTIONS: SelectOption<string>[] = TIMEBOX_PRESETS.map((m) => ({
  value: String(m),
  label: m === 0 ? "Sem duração" : `${m} min`,
  tone: m === 0 ? "soft" : m <= 2 ? "copper" : m <= 25 ? "pine" : "moss",
}));

export const DAY_BLOCK_OPTIONS: SelectOption<TaskDayBlock>[] = [
  { value: "", label: "Qualquer altura", tone: "soft" },
  { value: "manha", label: DAY_BLOCK_LABEL.manha, tone: "pine" },
  { value: "tarde", label: DAY_BLOCK_LABEL.tarde, tone: "copper" },
  { value: "noite", label: DAY_BLOCK_LABEL.noite, tone: "moss" },
];

export const REPEAT_OPTIONS: SelectOption<TaskRepeat>[] = [
  { value: "", label: "Não se repete", tone: "soft" },
  ...(["diaria", "semanal", "mensal"] as const).map((value) => ({
    value,
    label: TASK_REPEAT_LABEL[value],
    tone: "pine" as const,
  })),
];

const AREA_TONE: Record<Exclude<TaskArea, "">, SelectOption<TaskArea>["tone"]> = {
  academico: "pine",
  tecnologia: "moss",
  profissional: "soft",
  negocios: "copper",
  financas: "copper",
  ingles: "pine",
  ia: "moss",
  projeto: "ink",
  saude: "rust",
  espiritualidade: "copper",
  pessoal: "soft",
  revisao: "soft",
};

export const AREA_OPTIONS: SelectOption<TaskArea>[] = [
  { value: "", label: "Sem área", tone: "soft" },
  ...TASK_AREAS.map((a) => ({ value: a, label: TASK_AREA_LABEL[a], tone: AREA_TONE[a] })),
];
