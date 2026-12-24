/** Caderno único do painel — módulos, tópicos e referências ao resto do sistema. */

import type { NotebookEntry, NotebookRef, CadernoModuleId } from "./types";

export type CadernoTopic = { id: string; label: string };

export type CadernoModule = {
  id: CadernoModuleId;
  label: string;
  topics: CadernoTopic[];
};

export const CADERNO_MODULES: CadernoModule[] = [
  {
    id: "financas",
    label: "Finanças",
    topics: [
      { id: "eu", label: "Eu" },
      { id: "orcamento", label: "Orçamento" },
      { id: "contas", label: "Contas" },
      { id: "registo", label: "Registo" },
      { id: "decisao", label: "Decisão" },
      { id: "empresas", label: "Empresas" },
      { id: "definicao", label: "Definição" },
    ],
  },
  {
    id: "tarefas",
    label: "Tarefas",
    topics: [
      { id: "minhas", label: "Minhas" },
      { id: "rotina", label: "Rotina" },
      { id: "calendario", label: "Calendário" },
      { id: "alertas", label: "Alertas" },
      { id: "sistema", label: "Sistema" },
    ],
  },
  {
    id: "projectos",
    label: "Projectos",
    topics: [
      { id: "lista", label: "Lista" },
      { id: "plano", label: "Plano e fases" },
      { id: "tarefas-proj", label: "Tarefas do projecto" },
    ],
  },
  {
    id: "experiencia",
    label: "Experiência",
    topics: [
      { id: "skills", label: "Skills" },
      { id: "roadmap", label: "Roadmap" },
      { id: "biblioteca", label: "Biblioteca" },
    ],
  },
  {
    id: "geral",
    label: "Geral",
    topics: [
      { id: "decisoes", label: "Decisões" },
      { id: "glossario", label: "Glossário" },
      { id: "outro", label: "Outro" },
    ],
  },
];

const MODULE_SET = new Set(CADERNO_MODULES.map((m) => m.id));

export function moduleById(id: CadernoModuleId | string | undefined): CadernoModule | undefined {
  return CADERNO_MODULES.find((m) => m.id === id);
}

export function topicLabel(moduleId: CadernoModuleId | undefined, topicId: string | undefined): string {
  if (!moduleId || !topicId) return "";
  const mod = moduleById(moduleId);
  return mod?.topics.find((t) => t.id === topicId)?.label ?? topicId;
}

export function normalizeNotebookEntry(raw: Partial<NotebookEntry> & Pick<NotebookEntry, "id">): NotebookEntry {
  const moduleRaw = String(raw.module ?? "").trim() as CadernoModuleId;
  const module: CadernoModuleId | undefined = MODULE_SET.has(moduleRaw) ? moduleRaw : undefined;
  const topicId = String(raw.topicId ?? "").trim() || undefined;
  const refs = Array.isArray(raw.refs)
    ? raw.refs
        .map((r) => ({
          kind: r.kind,
          id: String(r.id ?? "").trim(),
          label: String(r.label ?? "").trim(),
          href: r.href ? String(r.href).trim() : undefined,
        }))
        .filter((r) => r.id && r.label)
    : undefined;
  return {
    id: raw.id,
    at: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.at ?? "")) ? String(raw.at) : raw.at ?? "",
    title: String(raw.title ?? "").trim() || "Sem título",
    body: String(raw.body ?? ""),
    module,
    topicId: topicId && module ? topicId : undefined,
    refs: refs?.length ? refs : undefined,
  };
}

/** Inferência de módulo e tópico a partir da rota actual. */
export function cadernoPlaceFromPath(pathname: string): {
  module: CadernoModuleId;
  topicId: string;
} {
  const p = pathname.replace(/\/$/, "") || "/";

  if (p.startsWith("/tarefas")) {
    if (p.includes("/rotina")) return { module: "tarefas", topicId: "rotina" };
    if (p.includes("/calendario")) return { module: "tarefas", topicId: "calendario" };
    if (p.includes("/alertas")) return { module: "tarefas", topicId: "alertas" };
    if (p.includes("/sistema")) return { module: "tarefas", topicId: "sistema" };
    return { module: "tarefas", topicId: "minhas" };
  }
  if (p.startsWith("/projectos")) {
    if (/\/projectos\/[^/]+/.test(p)) return { module: "projectos", topicId: "plano" };
    return { module: "projectos", topicId: "lista" };
  }
  if (p.startsWith("/experiencia")) {
    if (p.includes("/roadmap")) return { module: "experiencia", topicId: "roadmap" };
    if (p.includes("/biblioteca")) return { module: "experiencia", topicId: "biblioteca" };
    return { module: "experiencia", topicId: "skills" };
  }
  if (p.startsWith("/caderno")) return { module: "geral", topicId: "glossario" };

  if (p.startsWith("/orcamento")) return { module: "financas", topicId: "orcamento" };
  if (p.startsWith("/contas")) return { module: "financas", topicId: "contas" };
  if (p.startsWith("/movimentos")) return { module: "financas", topicId: "registo" };
  if (p.startsWith("/decisao")) return { module: "financas", topicId: "decisao" };
  if (p.startsWith("/definicao")) return { module: "financas", topicId: "definicao" };
  if (
    p.startsWith("/pds") ||
    p.startsWith("/plural") ||
    p.startsWith("/picasso") ||
    p.startsWith("/ph")
  ) {
    return { module: "financas", topicId: "empresas" };
  }
  return { module: "financas", topicId: "eu" };
}

export type PageRefInput = {
  pathname: string;
  search: string;
  projectName?: string;
  taskTitle?: string;
};

export function pageRefFromLocation(input: PageRefInput): NotebookRef {
  const { pathname, search } = input;
  const href = `${pathname}${search || ""}`;
  const place = cadernoPlaceFromPath(pathname);

  const projectMatch = pathname.match(/\/projectos\/([^/]+)/);
  if (projectMatch && input.projectName) {
    return {
      kind: "project",
      id: decodeURIComponent(projectMatch[1]!),
      label: input.projectName,
      href,
    };
  }

  const taskProject = new URLSearchParams(search).get("project");
  if (pathname.startsWith("/tarefas") && input.taskTitle) {
    return {
      kind: "task",
      id: taskProject || pathname,
      label: input.taskTitle,
      href,
    };
  }

  const mod = moduleById(place.module);
  return {
    kind: "link",
    id: href,
    label: `${mod?.label ?? "Painel"} · ${topicLabel(place.module, place.topicId)}`,
    href,
  };
}

export function formatRefLine(ref: NotebookRef): string {
  return `↗ ${ref.label}${ref.href ? ` (${ref.href})` : ""}`;
}

export function filterNotebookNotes(
  notes: NotebookEntry[],
  opts: { module?: CadernoModuleId | "all"; topicId?: string | "all"; query?: string },
): NotebookEntry[] {
  const q = opts.query?.trim().toLowerCase() ?? "";
  return notes.filter((n) => {
    if (opts.module && opts.module !== "all" && n.module !== opts.module) return false;
    if (opts.topicId && opts.topicId !== "all" && n.topicId !== opts.topicId) return false;
    if (!q) return true;
    const inRefs = (n.refs ?? []).some(
      (r) => r.label.toLowerCase().includes(q) || r.id.toLowerCase().includes(q),
    );
    return (
      n.title.toLowerCase().includes(q) ||
      n.body.toLowerCase().includes(q) ||
      inRefs ||
      topicLabel(n.module, n.topicId).toLowerCase().includes(q)
    );
  });
}