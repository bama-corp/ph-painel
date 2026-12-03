/** Ponte Tarefas → Experiência sem acoplar stores no import cycle. */

export type ExperienceTaskDoneMeta = {
  taskId: string;
  skillId: string;
  title: string;
  timeboxMin: number;
};

type Listener = (meta: ExperienceTaskDoneMeta) => void;

let listener: Listener | null = null;

export function setExperienceTaskDoneListener(fn: Listener | null) {
  listener = fn;
}

export function notifyExperienceTaskDone(meta: ExperienceTaskDoneMeta) {
  const skillId = (meta.skillId || "").trim();
  if (!skillId || !listener) return;
  listener({ ...meta, skillId });
}
