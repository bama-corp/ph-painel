/**
 * Progresso por camadas (schema v2).
 *
 * **Tarefas** — igual ao legado `projectStats`: cada tarefa aberta sem subtasks conta 1;
 * com subtasks, só o progresso das subtasks (evita dupla contagem com a tarefa «feita»).
 *
 * **Fases** — % de fases com `state === concluida` (ou `done`). Peso opcional por fase.
 *
 * **Global** — se há fases definidas, usa progresso de fases; senão usa tarefas.
 * Sem tarefas nem fases → `null` (não inventar percentagem).
 */
import type { ProjectPhase } from "./projects";
import { phaseIsDone, type ProjectPhaseV2 } from "./projectPlan";
import { projectStats, type ProjectStats } from "./projectStats";
import type { Project } from "./projects";
import type { Task } from "./tasks";

export type LayerProgress = {
  pct: number | null;
  label: string;
  detail?: string;
};

export type ProjectProgressBundle = {
  tasks: LayerProgress & { stats: ProjectStats };
  phases: LayerProgress;
  global: LayerProgress;
  methodology: "fases" | "tarefas" | "indisponivel";
};

export function phaseLayerProgress(phases: ProjectPhase[]): LayerProgress {
  if (!phases.length) return { pct: null, label: "Fases", detail: "Sem fases definidas." };
  const weighted = phases.some((p) => (p as ProjectPhaseV2).weight != null && (p as ProjectPhaseV2).weight! > 0);
  if (weighted) {
    const totalW = phases.reduce((s, p) => s + ((p as ProjectPhaseV2).weight ?? 0), 0);
    if (totalW <= 0) return phaseLayerProgressEqual(phases);
    let acc = 0;
    for (const p of phases) {
      const w = (p as ProjectPhaseV2).weight ?? 0;
      if (phaseIsDone(p)) acc += w;
    }
    return {
      pct: Math.round((100 * acc) / totalW),
      label: "Fases",
      detail: "Peso definido por fase.",
    };
  }
  return phaseLayerProgressEqual(phases);
}

function phaseLayerProgressEqual(phases: ProjectPhase[]): LayerProgress {
  const done = phases.filter((p) => phaseIsDone(p)).length;
  return {
    pct: Math.round((100 * done) / phases.length),
    label: "Fases",
    detail: `${done} de ${phases.length} fases concluídas.`,
  };
}

export function projectProgressBundle(project: Project, tasks: Task[]): ProjectProgressBundle {
  const stats = projectStats(project, tasks);
  const tasksLayer: LayerProgress & { stats: ProjectStats } = {
    pct: stats.total > 0 ? stats.progressPct : null,
    label: "Tarefas",
    detail: stats.total > 0 ? `${stats.done} feitas de ${stats.total}.` : "Sem tarefas ligadas.",
    stats,
  };
  const phasesLayer = phaseLayerProgress(project.phases);
  let global: LayerProgress;
  let methodology: ProjectProgressBundle["methodology"];
  if (project.phases.length > 0) {
    global = { ...phasesLayer, label: "Global" };
    methodology = "fases";
  } else if (stats.total > 0) {
    global = { pct: stats.progressPct, label: "Global", detail: "Baseado nas tarefas do projecto." };
    methodology = "tarefas";
  } else {
    global = { pct: null, label: "Global", detail: "Define fases ou liga tarefas para medir progresso." };
    methodology = "indisponivel";
  }
  return { tasks: tasksLayer, phases: phasesLayer, global, methodology };
}