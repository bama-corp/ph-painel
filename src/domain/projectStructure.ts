import { syncPhaseFields } from "./projectPlan";
import { createPhase, type Project, type ProjectPhase } from "./projects";
import type { TaskDraft } from "./tasksStore";
import type { EntityId } from "./types";

export type GeneratedPhase = {
  title: string;
  description?: string;
  tasks: string[];
};

export type GeneratedStructure = {
  phases: GeneratedPhase[];
};

export type StructureMode = "substituir" | "acrescentar";

const API_BASE = (import.meta.env?.VITE_PH_API_URL as string | undefined)?.replace(/\/$/, "") || "";
const API_KEY = (import.meta.env?.VITE_PH_API_KEY as string | undefined) || "";

export async function requestProjectStructure(
  project: Project,
  hint: string,
): Promise<
  | { ok: true; structure: GeneratedStructure; source: string; warning?: string }
  | { ok: false; reason: string }
> {
  try {
    // Um segmento só — igual a /api/experiencia/roadmap (Vercel não expõe bem /:id/estrutura).
    const res = await fetch(`${API_BASE}/api/projects/estrutura`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(API_KEY ? { Authorization: `Bearer ${API_KEY}` } : {}),
      },
      credentials: "include",
      body: JSON.stringify({ id: project.id, hint: hint.trim(), project }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      structure?: GeneratedStructure;
      source?: string;
      warning?: string;
    };
    if (!res.ok) return { ok: false, reason: body.error || `Erro ${res.status}` };
    if (!body.structure?.phases?.length) {
      return { ok: false, reason: "A estrutura veio vazia. Tenta outra vez." };
    }
    return {
      ok: true,
      structure: body.structure,
      source: body.source ?? "ia",
      warning: body.warning,
    };
  } catch {
    return { ok: false, reason: "Sem ligação ao servidor." };
  }
}

/** Converte a proposta em fases reais + rascunhos de tarefas (com `phaseId`). */
export function structureToPlan(
  project: Project,
  structure: GeneratedStructure,
  mode: StructureMode,
): { phases: ProjectPhase[]; taskDrafts: TaskDraft[] } {
  const n = structure.phases.length;
  const weight = n > 0 ? Math.round(100 / n) : 0;
  const built: ProjectPhase[] = structure.phases.map((p) =>
    syncPhaseFields({
      ...createPhase(p.title),
      description: p.description?.trim() || undefined,
      weight: n > 0 ? weight : undefined,
    }),
  );

  const phases =
    mode === "substituir" ? built : [...project.phases, ...built];

  const phaseIds =
    mode === "substituir"
      ? built.map((x) => x.id)
      : built.map((x) => x.id);

  const taskDrafts: TaskDraft[] = [];
  structure.phases.forEach((p, i) => {
    const phaseId = phaseIds[i];
    if (!phaseId) return;
    for (const title of p.tasks) {
      const t = title.trim();
      if (!t) continue;
      taskDrafts.push({
        entityId: project.entityId as EntityId,
        title: t,
        status: "para_fazer",
        area: "projeto",
        projectId: project.id,
        phaseId,
        skillId: project.skillId || undefined,
      });
    }
  });

  return { phases, taskDrafts };
}