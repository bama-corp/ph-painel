/**
 * Assistente de Projectos — regras em PT; confirmação na UI.
 */
import type { EntityId } from "./types";
import type { Project } from "./projects";
import type { Task } from "./tasks";
import { formatBriefMarkdown, projectsBrief } from "./briefing";
import { projectStats, tasksOfProject } from "./projectStats";
import { nextProjectAction } from "./projectStats";
import { formatDatePt } from "./money";
import {
  assistUid,
  fold,
  isConfirm,
  isSkip,
  type AssistChatTurn,
  type AssistProposal,
} from "./assistCommon";

export type ProjectsAssistAction =
  | { type: "add"; name: string; entityId: EntityId; due?: string }
  | { type: "setStatus"; id: string; status: "activo" | "fechado" | "parado"; name: string }
  | { type: "unknown"; reason: string };

export type ProjectsAssistProposal = AssistProposal<ProjectsAssistAction>;
export type ProjectsChatTurn = AssistChatTurn<ProjectsAssistAction>;

const ENTITY_SHORT: Record<EntityId, string> = {
  pessoal: "Minhas",
  cw: "PDS",
  rove: "Plural",
  picasso: "Picasso's",
  ph: "PH",
};

function proposal(p: Omit<ProjectsAssistProposal, "id">): ProjectsAssistProposal {
  return { ...p, id: assistUid("pa") };
}

function detectEntity(text: string, hint?: EntityId | "all"): EntityId {
  const f = fold(text);
  if (/\b(pds|padstation|cyber)\b/.test(f)) return "cw";
  if (/\b(plural|rove)\b/.test(f)) return "rove";
  if (/\b(picasso'?s?|picasso)\b/.test(f)) return "picasso";
  if (/\bph\b/.test(f)) return "ph";
  if (/\b(minhas|pessoal)\b/.test(f)) return "pessoal";
  if (hint && hint !== "all") return hint;
  return "pessoal";
}

function filterProjects(projects: Project[], entity: EntityId | "all") {
  return projects.filter((p) => entity === "all" || p.entityId === entity);
}

function findProject(q: string, projects: Project[]): Project | null {
  const f = fold(q);
  if (!f) return null;
  const hit = projects.find((p) => fold(p.name).includes(f) || f.includes(fold(p.name)));
  return hit ?? null;
}

function listActiveSummary(projects: Project[], tasks: Task[], entity: EntityId | "all") {
  const activos = filterProjects(projects, entity).filter((p) => p.status === "activo");
  if (activos.length === 0) return "Nenhum projecto activo neste âmbito.";
  return activos
    .slice(0, 8)
    .map((p) => {
      const s = projectStats(p, tasks);
      const next = nextProjectAction(tasksOfProject(tasks, p.id), p);
      const tail = next ? ` · próximo: ${next.title}` : " · sem próxima acção";
      return `· **${p.name}** — ${s.progressPct}%${p.due ? ` · prazo ${formatDatePt(p.due)}` : ""}${tail}`;
    })
    .join("\n");
}

export function projectsAssistActionLabel(a: ProjectsAssistAction): string {
  switch (a.type) {
    case "add":
      return "Novo projecto";
    case "setStatus":
      return a.status === "fechado" ? "Fechar" : "Estado";
    default:
      return "—";
  }
}

export function interpretProjectsChat(
  text: string,
  projects: Project[],
  tasks: Task[],
  opts: {
    entityHint?: EntityId | "all";
    pending?: ProjectsAssistProposal | null;
  } = {},
): ProjectsChatTurn {
  const trimmed = text.trim();
  const f = fold(trimmed);

  if (opts.pending) {
    if (isConfirm(trimmed)) return { type: "confirm" };
    if (isSkip(trimmed)) return { type: "skip" };
  }

  const entity = detectEntity(trimmed, opts.entityHint ?? "all");

  if (/\b(briefing|situacao|situação|como estou|resumo)\b/.test(f)) {
    const brief = projectsBrief(projects, tasks, entity);
    return { type: "info", text: formatBriefMarkdown(brief) };
  }

  if (/\b(atrasad|atraso|prazo)\b/.test(f)) {
    const activos = filterProjects(projects, entity).filter((p) => p.status === "activo");
    const late = activos.filter((p) => {
      const s = projectStats(p, tasks);
      return s.projectOverdue || s.overdueTasks > 0;
    });
    if (late.length === 0) {
      return { type: "info", text: "Nenhum projecto activo em atraso neste âmbito." };
    }
    const lines = late.map((p) => {
      const s = projectStats(p, tasks);
      return `· **${p.name}** — ${s.progressPct}% · ${s.overdueTasks} tarefa(s) em atraso`;
    });
    return { type: "info", text: `## Projectos em atraso\n\n${lines.join("\n")}` };
  }

  if (/\b(proximo|próximo|seguir|continuar)\b/.test(f)) {
    const activos = filterProjects(projects, entity).filter((p) => p.status === "activo");
    const rows: string[] = [];
    for (const p of activos.slice(0, 6)) {
      const next = nextProjectAction(tasksOfProject(tasks, p.id), p);
      rows.push(
        next
          ? `· **${p.name}** → ${next.title}`
          : `· **${p.name}** — sem próxima acção definida`,
      );
    }
    return {
      type: "info",
      text: rows.length
        ? `## Próximo passo\n\n${rows.join("\n")}`
        : "Não há projectos activos para mostrar.",
    };
  }

  if (/\b(lista|quais|activos|ativos)\b/.test(f)) {
    return {
      type: "info",
      text: `## Projectos activos\n\n${listActiveSummary(projects, tasks, entity)}`,
    };
  }

  if (/\b(adiciona|cria|novo)\b/.test(f) && /\bprojecto\b/.test(f)) {
    let name = trimmed
      .replace(/\b(adiciona|adicionar|cria|criar|novo|projecto|projeto)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    name = name.replace(/^[:=-]\s*/, "").trim();
    if (name.length < 2) {
      return { type: "unknown", text: "Ex.: «adiciona projecto Redesign do site»." };
    }
    return {
      type: "fresh",
      proposal: proposal({
        summary: `Criar projecto «${name}»`,
        detail: `${ENTITY_SHORT[entity]} · estado activo`,
        confidence: "high",
        action: { type: "add", name, entityId: entity },
      }),
    };
  }

  if (/\b(conclui|concluir|fecha|fechar)\b/.test(f)) {
    const q = trimmed
      .replace(/\b(conclui|concluir|fecha|fechar|projecto|projeto)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    const p = findProject(q, filterProjects(projects, entity));
    if (!p) {
      return { type: "unknown", text: "Não encontrei o projecto. Tenta o nome exacto." };
    }
    return {
      type: "fresh",
      proposal: proposal({
        summary: `Fechar projecto «${p.name}»`,
        detail: "Estado passa a fechado.",
        confidence: "high",
        action: { type: "setStatus", id: p.id, status: "fechado", name: p.name },
      }),
    };
  }

  return {
    type: "unknown",
    text:
      "Tenta: «briefing», «projectos em atraso», «próximo passo», «lista activos», «adiciona projecto …», «conclui …».",
  };
}