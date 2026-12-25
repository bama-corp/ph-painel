/** Métricas de gestão de projectos a partir das tarefas já existentes. */
import { phaseLockReason } from "./projectPhaseFlow";
import type { Project } from "./projects";
import { routineTaskSpent } from "./routineDayTasks";
import {
  KANBAN_COLUMNS,
  STATUS_LABEL,
  subtasksProgress,
  type Task,
  type TaskStatus,
} from "./tasks";
import { roundKz, todayIso } from "./money";
import type { AppState, Movement } from "./types";

export type ProjectStats = {
  total: number;
  open: number;
  done: number;
  /** 0–100, com base em tarefas feitas (+ peso de subtasks nas abertas). */
  progressPct: number;
  overdueTasks: number;
  projectOverdue: boolean;
  byStatus: { status: TaskStatus; label: string; count: number }[];
  focusOpen: number;
};

/** Dinheiro ligado ao projecto: o que entrou e saiu, e o que está orçamentado por mês. */
export function projectMoney(
  state: Pick<AppState, "movements" | "budgetLines">,
  projectId: string,
) {
  const moves = state.movements.filter((m) => m.projectId === projectId);
  const sum = (kind: Movement["kind"]) =>
    roundKz(moves.filter((m) => m.kind === kind).reduce((s, m) => s + m.amount, 0));
  return {
    moves,
    entrou: sum("receita"),
    saiu: sum("despesa"),
    orcado: roundKz(
      (state.budgetLines ?? [])
        .filter((l) => l.active && l.projectId === projectId)
        .reduce((s, l) => s + l.amount, 0),
    ),
  };
}

export function tasksOfProject(tasks: Task[], projectId: string): Task[] {
  return tasks.filter((t) => t.projectId === projectId);
}

export function projectStats(project: Project, tasks: Task[]): ProjectStats {
  const today = todayIso();
  const mine = tasksOfProject(tasks, project.id).filter((t) => !routineTaskSpent(t, today));
  const openTasks = mine.filter((t) => t.status !== "feita");
  const doneTasks = mine.filter((t) => t.status === "feita");

  let progressUnits = 0;
  let progressMax = 0;
  for (const t of mine) {
    const sub = subtasksProgress(t.subtasks);
    if (sub.total > 0) {
      progressMax += sub.total;
      progressUnits += sub.done;
      if (t.status === "feita" && sub.done < sub.total) {
        // tarefa marcada feita conta o resto das subtasks
        progressUnits += sub.total - sub.done;
      }
    } else {
      progressMax += 1;
      if (t.status === "feita") progressUnits += 1;
    }
  }
  const progressPct =
    progressMax <= 0 ? 0 : Math.round((100 * progressUnits) / progressMax);

  const overdueTasks = openTasks.filter((t) => t.due && t.due < today).length;
  const projectOverdue = Boolean(project.due && project.due < today && project.status === "activo");

  const core = new Set<TaskStatus>(["para_fazer", "planejar", "executar", "feita"]);
  const byStatus = KANBAN_COLUMNS.map((status) => ({
    status,
    label: STATUS_LABEL[status],
    count: mine.filter((t) => t.status === status).length,
  })).filter((c) => c.count > 0 || core.has(c.status));

  return {
    total: mine.length,
    open: openTasks.length,
    done: doneTasks.length,
    progressPct,
    overdueTasks,
    projectOverdue,
    byStatus,
    focusOpen: openTasks.filter((t) => t.focusToday).length,
  };
}

export function sortProjectTasks(tasks: Task[]): Task[] {
  const today = todayIso();
  return [...tasks].sort((a, b) => {
    const ao = a.status === "feita" ? 1 : 0;
    const bo = b.status === "feita" ? 1 : 0;
    if (ao !== bo) return ao - bo;
    const af = a.focusToday && a.status !== "feita" ? 0 : 1;
    const bf = b.focusToday && b.status !== "feita" ? 0 : 1;
    if (af !== bf) return af - bf;
    const au = a.due && a.due < today ? 0 : a.due === today ? 1 : 2;
    const bu = b.due && b.due < today ? 0 : b.due === today ? 1 : 2;
    if (au !== bu) return au - bu;
    return a.title.localeCompare(b.title, "pt");
  });
}

/** Próxima acção: primeira tarefa aberta na ordem de gestão (foco → atraso → título). */
export function nextProjectAction(tasks: Task[], project?: Project | null): Task | null {
  const open = sortProjectTasks(tasks.filter((t) => t.status !== "feita"));
  if (!project) return open[0] ?? null;
  return open.find((t) => !phaseLockReason(t, [project], tasks)) ?? open[0] ?? null;
}

export type ProjectNextAction = {
  project: Project;
  task: Task;
};

/** Próximas acções dos projectos activos (Hub / assistente). */
export function nextActionsAcrossProjects(
  projects: Project[],
  tasks: Task[],
  limit = 5,
): ProjectNextAction[] {
  const out: ProjectNextAction[] = [];
  const activos = projects
    .filter((p) => p.status === "activo")
    .sort((a, b) => a.name.localeCompare(b.name, "pt"));
  for (const project of activos) {
    const task = nextProjectAction(tasksOfProject(tasks, project.id), project);
    if (!task) continue;
    out.push({ project, task });
    if (out.length >= limit) break;
  }
  return out;
}
