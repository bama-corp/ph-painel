/** Ponte Tarefas → Projectos: o store das tarefas lê as fases sem ciclo de imports. */

import { loadProjects, type Project } from "./projects";

let reader: () => Project[] = () => loadProjects();

export function setPhaseProjectsReader(fn: (() => Project[]) | null) {
  reader = fn ?? (() => loadProjects());
}

export function readPhaseProjects(): Project[] {
  return reader();
}
