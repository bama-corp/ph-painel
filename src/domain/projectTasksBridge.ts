/** Ponte Projectos → Tarefas (apagar projecto apaga tarefas ligadas). */

type Listener = (projectId: string) => void;

let listener: Listener | null = null;

export function setProjectRemovedListener(fn: Listener | null) {
  listener = fn;
}

export function notifyProjectRemoved(projectId: string) {
  const id = projectId.trim();
  if (!id || !listener) return;
  listener(id);
}