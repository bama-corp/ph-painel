import { todayIso } from "./money";
import { syncPhaseFields } from "./projectPlan";
import { createPhase, type Project, type ProjectPhase } from "./projects";
import type { TaskDraft } from "./tasksStore";
import { addDays, daysBetween } from "./tasksDay";
import type { EntityId } from "./types";

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export type StructureTimeline = { start: string; end: string; spanDays: number };

/** Janela de prazos com base no projecto (`startsAt` ou hoje → `due`). */
export function structureTimeline(
  project: Project,
  mode: StructureMode,
  now = todayIso(),
): StructureTimeline | null {
  const end = String(project.due ?? "").trim();
  if (!YMD.test(end)) return null;

  let start = String(project.startsAt ?? "").trim();
  if (!YMD.test(start) || daysBetween(start, end)! < 0) start = now;
  if (daysBetween(start, end)! < 0) start = end;

  if (mode === "acrescentar" && project.phases.length > 0) {
    const lastDue = project.phases
      .map((p) => p.due)
      .filter((d) => YMD.test(d))
      .sort()
      .pop();
    if (lastDue && daysBetween(lastDue, end)! >= 0) {
      const next = addDays(lastDue, 1);
      if (daysBetween(next, end)! >= 0) start = next;
    }
  }

  const spanDays = daysBetween(start, end);
  if (spanDays === null || spanDays < 0) return null;
  return { start, end, spanDays };
}

/** Prazos de fase repartidos até ao fim do projecto (última fase = `end`). */
export function distributePhaseDueDates(
  timeline: StructureTimeline,
  phaseCount: number,
): string[] {
  if (phaseCount <= 0) return [];
  const { start, end, spanDays } = timeline;
  if (phaseCount === 1) return [end];

  const out: string[] = [];
  for (let i = 0; i < phaseCount; i++) {
    if (i === phaseCount - 1) {
      out.push(end);
      continue;
    }
    const offset = Math.max(0, Math.round(((i + 1) / phaseCount) * spanDays) - 1);
    let ymd = addDays(start, offset);
    if (daysBetween(ymd, end)! < 0) ymd = end;
    out.push(ymd);
  }
  return out;
}

/** Prazos de tarefas dentro da janela da fase. */
export function distributeTaskDueDates(
  phaseStart: string,
  phaseEnd: string,
  taskCount: number,
): string[] {
  if (taskCount <= 0) return [];
  if (!YMD.test(phaseStart) || !YMD.test(phaseEnd)) return Array(taskCount).fill("");
  const span = daysBetween(phaseStart, phaseEnd);
  if (span === null || span < 0) return Array(taskCount).fill(phaseEnd);

  const out: string[] = [];
  for (let j = 0; j < taskCount; j++) {
    if (j === taskCount - 1) {
      out.push(phaseEnd);
      continue;
    }
    const offset = span === 0 ? 0 : Math.max(0, Math.round(((j + 1) / taskCount) * span) - 1);
    out.push(addDays(phaseStart, offset));
  }
  return out;
}

export type GeneratedPhase = {
  title: string;
  description?: string;
  tasks: string[];
};

export type GeneratedStructure = {
  phases: GeneratedPhase[];
};

export type StructureMode = "substituir" | "acrescentar";

/** Alinhado com `STRUCTURE_OPTION_COUNT` no servidor. */
export const STRUCTURE_PROPOSAL_COUNT = 5;

export type StructureOption = {
  id: string;
  label: string;
  summary: string;
  structure: GeneratedStructure;
};

const API_BASE = (import.meta.env?.VITE_PH_API_URL as string | undefined)?.replace(/\/$/, "") || "";
const API_KEY = (import.meta.env?.VITE_PH_API_KEY as string | undefined) || "";

function normalizeApiOptions(body: {
  options?: { id?: string; label?: string; summary?: string; structure?: GeneratedStructure }[];
  structure?: GeneratedStructure;
}): StructureOption[] | null {
  const raw = body.options?.filter((o) => o.structure?.phases?.length);
  if (raw?.length) {
    return raw.map((o, i) => ({
      id: String(o.id ?? `opt-${i + 1}`),
      label: String(o.label ?? `Opção ${i + 1}`).trim(),
      summary: String(o.summary ?? "").trim(),
      structure: o.structure!,
    }));
  }
  if (body.structure?.phases?.length) {
    return [
      {
        id: "single",
        label: "Proposta",
        summary: "",
        structure: body.structure,
      },
    ];
  }
  return null;
}

export function structureOptionStats(structure: GeneratedStructure): { phases: number; tasks: number } {
  const phases = structure.phases.length;
  const tasks = structure.phases.reduce((n, p) => n + p.tasks.length, 0);
  return { phases, tasks };
}

export async function requestProjectStructureOptions(
  project: Project,
  hint: string,
): Promise<
  | { ok: true; options: StructureOption[]; source: string; warning?: string }
  | { ok: false; reason: string }
> {
  try {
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
      options?: StructureOption[];
      source?: string;
      warning?: string;
    };
    if (!res.ok) return { ok: false, reason: body.error || `Erro ${res.status}` };
    const options = normalizeApiOptions(body);
    if (!options?.length) {
      return { ok: false, reason: "Não chegaram propostas válidas. Tenta outra vez." };
    }
    return {
      ok: true,
      options,
      source: body.source ?? "ia",
      warning: body.warning,
    };
  } catch {
    return { ok: false, reason: "Sem ligação ao servidor." };
  }
}

/** @deprecated preferir `requestProjectStructureOptions` */
export async function requestProjectStructure(
  project: Project,
  hint: string,
): Promise<
  | { ok: true; structure: GeneratedStructure; source: string; warning?: string }
  | { ok: false; reason: string }
> {
  const r = await requestProjectStructureOptions(project, hint);
  if (!r.ok) return r;
  return {
    ok: true,
    structure: r.options[0]!.structure,
    source: r.source,
    warning: r.warning,
  };
}

/** Converte a proposta em fases reais + rascunhos de tarefas (com `phaseId`). */
export function structureToPlan(
  project: Project,
  structure: GeneratedStructure,
  mode: StructureMode,
): { phases: ProjectPhase[]; taskDrafts: TaskDraft[] } {
  const n = structure.phases.length;
  const weight = n > 0 ? Math.round(100 / n) : 0;
  const timeline = structureTimeline(project, mode);
  const phaseDues = timeline ? distributePhaseDueDates(timeline, n) : [];
  let prevPhaseEnd = timeline?.start ?? "";

  const built: ProjectPhase[] = structure.phases.map((p, i) =>
    syncPhaseFields({
      ...createPhase(p.title, phaseDues[i] ?? ""),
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
    const titles = p.tasks.map((t) => t.trim()).filter(Boolean);
    const phaseEnd = phaseDues[i] ?? "";
    const phaseStart =
      timeline && phaseEnd
        ? i === 0
          ? timeline.start
          : prevPhaseEnd || timeline.start
        : "";
    if (timeline && phaseEnd) prevPhaseEnd = phaseEnd;
    const taskDues =
      timeline && phaseEnd
        ? distributeTaskDueDates(phaseStart, phaseEnd, titles.length)
        : Array(titles.length).fill("");

    titles.forEach((t, j) => {
      taskDrafts.push({
        entityId: project.entityId as EntityId,
        title: t,
        status: "para_fazer",
        area: "projeto",
        projectId: project.id,
        phaseId,
        due: taskDues[j] ?? "",
        skillId: project.skillId || undefined,
      });
    });
  });

  return { phases, taskDrafts };
}

export type StructurePreviewRow = {
  phase: ProjectPhase;
  description?: string;
  tasks: { title: string; due: string }[];
};

/** Fases + tarefas como ficariam ao aplicar (com prazos estimados). */
export function structurePreviewRows(
  project: Project,
  structure: GeneratedStructure,
  mode: StructureMode = "substituir",
): StructurePreviewRow[] {
  const plan = structureToPlan(project, structure, mode);
  const n = structure.phases.length;
  const slices =
    mode === "acrescentar" && project.phases.length > 0
      ? plan.phases.slice(-n)
      : plan.phases.slice(0, n);

  const byPhase = new Map<string, { title: string; due: string }[]>();
  for (const d of plan.taskDrafts) {
    const pid = d.phaseId ?? "";
    if (!byPhase.has(pid)) byPhase.set(pid, []);
    byPhase.get(pid)!.push({ title: d.title, due: d.due ?? "" });
  }

  return slices.map((phase, i) => ({
    phase,
    description: structure.phases[i]?.description?.trim() || undefined,
    tasks: byPhase.get(phase.id) ?? [],
  }));
}