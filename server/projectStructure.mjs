/**
 * Proposta de fases + tarefas para um projecto (Groq ou modelo local).
 */

import { generateObject } from "ai";
import { z } from "zod";
import { experienciaRoadmapConfigured, groqModel } from "./experiencia-roadmap.mjs";

const phaseSchema = z.object({
  title: z.string(),
  description: z.string().optional(),
  tasks: z.array(z.string()).min(1).max(12),
});

const structureSchema = z.object({
  phases: z.array(phaseSchema).min(2).max(8),
});

const text = (v, max) => String(v ?? "").trim().slice(0, max);

export function cleanStructure(raw) {
  if (!raw?.phases?.length) return null;
  const phases = raw.phases
    .map((p) => ({
      title: text(p.title, 100),
      description: text(p.description, 400),
      tasks: (p.tasks ?? []).map((t) => text(t, 120)).filter(Boolean).slice(0, 10),
    }))
    .filter((p) => p.title && p.tasks.length > 0)
    .slice(0, 8);
  return phases.length >= 2 ? { phases } : null;
}

/** Modelo fixo quando a IA não está disponível. */
export function templateStructure(project) {
  const n = text(project?.name, 80) || "este projecto";
  const focus = text(project?.plan?.objective || project?.note, 200);
  const tail = focus ? ` (contexto: ${focus})` : "";
  return {
    phases: [
      {
        title: "Definição e alinhamento",
        description: "O que vais entregar e como medes sucesso.",
        tasks: [
          `Clarificar o objectivo de ${n}${tail}`,
          "Listar entregáveis e critérios de conclusão",
          "Identificar riscos e dependências externas",
        ],
      },
      {
        title: "Planeamento",
        description: "Marcos, prazos e recursos.",
        tasks: [
          "Dividir o trabalho em marcos com prazos",
          "Definir quem faz o quê (mesmo que sejas só tu)",
          "Preparar ferramentas, budget ou acessos necessários",
        ],
      },
      {
        title: "Execução",
        description: "Trabalho principal.",
        tasks: [
          `Avançar o núcleo de ${n}`,
          "Registar bloqueios e decisões importantes",
          "Rever progresso a meio da fase",
        ],
      },
      {
        title: "Revisão e fecho",
        description: "Qualidade e encerramento.",
        tasks: [
          "Rever entregáveis com os critérios definidos",
          "Corrigir o que faltar",
          "Documentar resultado e próximos passos",
        ],
      },
    ],
  };
}

function structurePrompt(project, hint, existing) {
  return `És o planeador de projectos do painel PH. Português de Portugal, directo.

Projecto: ${text(project.name, 100)}
Objectivo: ${text(project.plan?.objective || project.note, 500) || "—"}
Resultado esperado: ${text(project.plan?.expectedOutcome, 300) || "—"}
Categoria: ${text(project.category, 60) || "—"}
Prazo final: ${text(project.due, 12) || "sem prazo fixo"}
${hint ? `Indicação extra do utilizador: ${text(hint, 300)}` : ""}
${existing?.phases?.length ? `Já tem fases (evita repetir à letra): ${existing.phases.map((f) => f.title).join("; ")}` : ""}

Devolve entre 2 e 6 fases. Cada fase:
- title: nome curto do marco (até 60 caracteres)
- description: 1 frase do que cobre (opcional)
- tasks: 2 a 6 tarefas concretas e acionáveis para essa fase (imperativo ou verbo no início)

As tarefas devem ser específicas a este projecto, não genéricas vazias. Sem markdown.`;
}

/**
 * @param {{ project: object, hint?: string, replace?: boolean }} opts
 */
export async function generateProjectStructure(opts, run = generateObject) {
  const project = opts?.project;
  if (!project || !text(project.name, 1)) {
    return { ok: false, configured: true, error: "Projecto inválido." };
  }
  const existing = { phases: project.phases ?? [] };

  if (!experienciaRoadmapConfigured()) {
    return {
      ok: true,
      configured: false,
      source: "modelo",
      structure: templateStructure(project),
    };
  }

  try {
    const { object } = await run({
      model: groqModel(),
      schema: structureSchema,
      temperature: 0.45,
      prompt: structurePrompt(project, opts?.hint, existing),
    });
    const structure = cleanStructure(object);
    if (!structure) {
      return {
        ok: true,
        configured: true,
        source: "modelo",
        structure: templateStructure(project),
      };
    }
    return { ok: true, configured: true, source: "ia", structure };
  } catch (e) {
    console.error("projectStructure:", e instanceof Error ? e.message : e);
    return {
      ok: true,
      configured: true,
      source: "modelo",
      structure: templateStructure(project),
      warning: "A IA falhou; usei o modelo padrão.",
    };
  }
}