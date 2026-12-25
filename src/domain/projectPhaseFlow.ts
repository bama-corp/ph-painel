/** Fases acompanham as tarefas: fecham sozinhas e abrem em sequência. */

import { phaseIsDone, syncPhaseFields, type ProjectPhaseV2 } from "./projectPlan";
import type { Project } from "./projects";
import type { Task, TaskStatus } from "./tasks";

const WORK_STATUSES = new Set<TaskStatus>([
  "planejar",
  "executar",
  "revisar",
  "ajustar",
  "feita",
]);

export function tasksOfPhase(tasks: Task[], projectId: string, phaseId: string): Task[] {
  const pid = projectId.trim();
  const ph = phaseId.trim();
  if (!pid || !ph) return [];
  return tasks.filter((t) => t.projectId === pid && t.phaseId === ph);
}

export function phaseTasksDone(phaseTasks: Task[]): boolean {
  return phaseTasks.length > 0 && phaseTasks.every((t) => t.status === "feita");
}

/** Fase fechada: com tarefas, todas feitas; sem tarefas, o visto manual. */
export function phaseComplete(phase: ProjectPhaseV2, phaseTasks: Task[]): boolean {
  if (phase.state === "cancelada") return true;
  if (phaseTasks.length > 0) return phaseTasksDone(phaseTasks);
  return phaseIsDone(phase);
}

export function followPhaseFromTasks(phase: ProjectPhaseV2, phaseTasks: Task[]): ProjectPhaseV2 {
  if (phase.state === "cancelada") return syncPhaseFields(phase);
  if (phaseTasks.length === 0) return syncPhaseFields(phase);
  if (phaseTasksDone(phaseTasks)) {
    return syncPhaseFields({ ...phase, done: true, state: "concluida" });
  }
  const started = phaseTasks.some((t) => t.status === "feita" || WORK_STATUSES.has(t.status));
  return syncPhaseFields({
    ...phase,
    done: false,
    state: started ? "em_curso" : "planeada",
  });
}

export function syncProjectPhasesFromTasks(project: Project, tasks: Task[]): ProjectPhaseV2[] {
  return project.phases.map((ph) => followPhaseFromTasks(ph, tasksOfPhase(tasks, project.id, ph.id)));
}

export function phasesFollowChanged(before: ProjectPhaseV2[], after: ProjectPhaseV2[]): boolean {
  if (before.length !== after.length) return true;
  return before.some((ph, i) => {
    const next = after[i];
    return !next || ph.id !== next.id || ph.done !== next.done || ph.state !== next.state;
  });
}

function previousOpenPhase(
  project: Project,
  phaseId: string,
  tasks: Task[],
): ProjectPhaseV2 | null {
  const idx = project.phases.findIndex((p) => p.id === phaseId);
  if (idx <= 0) return null;
  for (let i = 0; i < idx; i++) {
    const prev = project.phases[i];
    if (!prev || prev.state === "cancelada") continue;
    if (!phaseComplete(prev, tasksOfPhase(tasks, project.id, prev.id))) return prev;
  }
  return null;
}

export function phaseWaitingReason(
  project: Project,
  phaseId: string,
  tasks: Task[],
): string | null {
  const phase = project.phases.find((p) => p.id === phaseId);
  if (!phase || phase.state === "cancelada") return null;
  const blocker = previousOpenPhase(project, phaseId, tasks);
  if (!blocker) return null;
  const prevTasks = tasksOfPhase(tasks, project.id, blocker.id);
  if (prevTasks.length > 0) {
    return `Fecha primeiro as tarefas da fase «${blocker.title}».`;
  }
  return `Fecha primeiro a fase «${blocker.title}».`;
}

export function phaseLockReason(
  task: Pick<Task, "projectId" | "phaseId" | "status">,
  projects: Project[],
  tasks: Task[],
): string | null {
  const projectId = task.projectId.trim();
  const phaseId = task.phaseId.trim();
  if (!projectId || !phaseId) return null;
  const project = projects.find((p) => p.id === projectId);
  if (!project) return null;
  return phaseWaitingReason(project, phaseId, tasks);
}

/** Impede avançar ou concluir uma tarefa cuja fase anterior ainda está aberta. */
export function phaseActionBlock(
  task: Task,
  nextStatus: TaskStatus,
  projects: Project[],
  tasks: Task[],
): string | null {
  if (nextStatus === task.status) return null;
  if (nextStatus === "inbox" || nextStatus === "para_fazer") return null;
  return phaseLockReason(task, projects, tasks);
}
