/**
 * Proposta de fases + tarefas para um projecto (Groq ou modelo local).
 */

import { generateObject } from "ai";
import { z } from "zod";
import { experienciaRoadmapConfigured, groqModel } from "./experiencia-roadmap.mjs";

export const STRUCTURE_OPTION_COUNT = 5;

const phaseSchema = z.object({
  title: z.string(),
  description: z.string().optional(),
  tasks: z.array(z.string()).min(1).max(12),
});

const structureSchema = z.object({
  phases: z.array(phaseSchema).min(2).max(8),
});

const multiStructureSchema = z.object({
  options: z
    .array(
      z.object({
        label: z.string(),
        summary: z.string().optional(),
        phases: z.array(phaseSchema).min(2).max(8),
      }),
    )
    .min(STRUCTURE_OPTION_COUNT)
    .max(STRUCTURE_OPTION_COUNT),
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

function projectBrief(project) {
  const name = text(project?.name, 100);
  const objective = text(project.plan?.objective, 500);
  const note = text(project?.note, 500);
  const focus = objective || note;
  return { name, focus, category: text(project?.category, 60) };
}

/** Modelo fixo equilibrado (4 fases). */
export function templateStructure(project) {
  const { name: n, focus } = projectBrief(project);
  const label = n || "este projecto";
  const tail = focus ? ` (contexto: ${focus})` : "";
  const nameLed = !focus;

  if (nameLed) {
    return {
      phases: [
        {
          title: `Âmbito · ${label}`,
          description: `Interpretar o que «${label}» significa como entrega.`,
          tasks: [
            `Escrever em 2–3 frases o que é «${label}» e para quem serve`,
            `Listar entregáveis que o nome do projecto implica`,
            "Definir critérios de «feito» antes de avançar",
          ],
        },
        {
          title: `Planeamento · ${label}`,
          description: "Marcos que fazem sentido para este tipo de projecto.",
          tasks: [
            `Partir o trabalho de «${label}» em 3–5 marcos com prazos`,
            "Apontar dependências, skills ou ferramentas necessárias",
            "Reservar tempo para imprevistos ligados ao âmbito",
          ],
        },
        {
          title: `Construir · ${label}`,
          description: "Execução do núcleo.",
          tasks: [
            `Avançar a parte central de «${label}»`,
            "Registar bloqueios e decisões com data",
            `Rever a meio se «${label}» ainda corresponde ao que queres entregar`,
          ],
        },
        {
          title: `Fechar · ${label}`,
          description: "Qualidade e encerramento.",
          tasks: [
            `Validar entregáveis de «${label}» com os critérios definidos`,
            "Corrigir o que faltar antes de dar por encerrado",
            "Registar resultado e próximo passo (manutenção ou follow-up)",
          ],
        },
      ],
    };
  }

  return {
    phases: [
      {
        title: "Definição e alinhamento",
        description: "O que vais entregar e como medes sucesso.",
        tasks: [
          `Clarificar o objectivo de ${label}${tail}`,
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
          `Avançar o núcleo de ${label}`,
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

function templateStructureLean(project) {
  const { name: n, focus } = projectBrief(project);
  const label = n || "este projecto";
  const tail = focus ? ` — ${focus}` : "";
  return {
    phases: [
      {
        title: `Foco · ${label}`,
        description: "O mínimo para começar com sentido.",
        tasks: [
          `Definir o resultado único de «${label}»${tail}`,
          "Escolher o primeiro entregável em 1–2 semanas",
          "Apagar o que não é essencial nesta fase",
        ],
      },
      {
        title: `Construir · ${label}`,
        description: "Iterar no núcleo.",
        tasks: [
          `Implementar o entregável central de «${label}»`,
          "Testar com um utilizador ou cenário real",
          "Ajustar com base no feedback",
        ],
      },
      {
        title: `Entregar · ${label}`,
        description: "Fechar e comunicar.",
        tasks: [
          `Publicar ou entregar «${label}»`,
          "Registar lições para a próxima iteração",
          "Marcar follow-up se houver manutenção",
        ],
      },
    ],
  };
}

function templateStructureDetailed(project) {
  const { name: n, focus } = projectBrief(project);
  const label = n || "este projecto";
  const tail = focus ? ` (${focus})` : "";
  return {
    phases: [
      {
        title: "Descoberta",
        description: "Contexto, utilizadores e restrições.",
        tasks: [
          `Mapear o problema que «${label}» resolve${tail}`,
          "Listar stakeholders e expectativas",
          "Inventariar recursos e bloqueios já conhecidos",
        ],
      },
      {
        title: "Desenho",
        description: "Solução e plano fino.",
        tasks: [
          `Esboçar a solução de «${label}» (fluxo ou arquitectura)`,
          "Priorizar funcionalidades Must / Should / Could",
          "Estimar esforço por marco",
        ],
      },
      {
        title: "Implementação",
        description: "Construção principal.",
        tasks: [
          `Desenvolver o núcleo de «${label}»`,
          "Integrar dependências e dados reais",
          "Registar decisões técnicas relevantes",
        ],
      },
      {
        title: "Qualidade",
        description: "Testes e endurecimento.",
        tasks: [
          "Testar casos críticos e regressões",
          "Corrigir defeitos antes do lançamento",
          "Rever performance e segurança mínima",
        ],
      },
      {
        title: "Lançamento",
        description: "Entrega e transição.",
        tasks: [
          `Lançar ou entregar «${label}»`,
          "Preparar documentação ou handover",
          "Planear suporte pós-lançamento",
        ],
      },
    ],
  };
}

function templateStructureValidation(project) {
  const { name: n, focus } = projectBrief(project);
  const label = n || "este projecto";
  const tail = focus ? ` (${focus})` : "";
  return {
    phases: [
      {
        title: `Hipóteses · ${label}`,
        description: "O que precisas de provar antes de investir mais tempo.",
        tasks: [
          `Listar as 3 hipóteses críticas de «${label}»${tail}`,
          "Definir como sabes que cada hipótese falhou ou passou",
          "Escolher o experimento mais barato para a primeira",
        ],
      },
      {
        title: "Protótipo / spike",
        description: "Versão mínima para aprender.",
        tasks: [
          `Construir prova de conceito de «${label}» (só o essencial)`,
          "Demonstrar a uma pessoa-alvo ou cenário real",
          "Registar feedback estruturado",
        ],
      },
      {
        title: "Decisão e escalada",
        description: "Ajustar ou avançar com confiança.",
        tasks: [
          "Decidir: pivotar, cortar scope ou avançar para produção",
          "Actualizar plano e prazos com o que aprendeste",
          "Comunicar decisão aos envolvidos",
        ],
      },
      {
        title: `Entrega validada`,
        description: "Fechar com o que foi provado.",
        tasks: [
          `Entregar a versão validada de «${label}»`,
          "Documentar métricas ou evidências de sucesso",
          "Planear a próxima iteração se fizer sentido",
        ],
      },
    ],
  };
}

function templateStructureDeliverables(project) {
  const { name: n, focus } = projectBrief(project);
  const label = n || "este projecto";
  const tail = focus ? ` — ${focus}` : "";
  return {
    phases: [
      {
        title: `Entrega 1 · núcleo`,
        description: "Primeiro incremento utilizável.",
        tasks: [
          `Definir o mínimo da Entrega 1 de «${label}»${tail}`,
          "Implementar e rever critérios de aceitação",
          "Demonstrar ou publicar internamente",
        ],
      },
      {
        title: `Entrega 2 · expansão`,
        description: "Segundo marco de valor.",
        tasks: [
          "Priorizar o que entra na Entrega 2",
          `Integrar com o núcleo de «${label}»`,
          "Testar o fluxo completo até aqui",
        ],
      },
      {
        title: `Entrega 3 · robustez`,
        description: "Polimento e casos limite.",
        tasks: [
          "Corrigir defeitos e arestas da Entrega 2",
          "Melhorar UX, performance ou operações",
          "Preparar materiais de suporte ou formação",
        ],
      },
      {
        title: "Integração e fecho",
        description: "Encerrar o ciclo de entregas.",
        tasks: [
          `Validar todas as entregas de «${label}» em conjunto`,
          "Handover ou documentação final",
          "Registar dívidas técnicas e backlog futuro",
        ],
      },
    ],
  };
}

/** Cinco arquétipos sem IA. */
export function templateStructureVariants(project) {
  return [
    {
      id: "lean",
      label: "Enxuta",
      summary: "3 marcos: foco, construir, entregar.",
      structure: templateStructureLean(project),
    },
    {
      id: "balanced",
      label: "Equilibrada",
      summary: "4 fases clássicas de projecto.",
      structure: templateStructure(project),
    },
    {
      id: "detailed",
      label: "Detalhada",
      summary: "5 fases: descoberta até lançamento.",
      structure: templateStructureDetailed(project),
    },
    {
      id: "validation",
      label: "Validação",
      summary: "Hipóteses, protótipo e decisão antes de escalar.",
      structure: templateStructureValidation(project),
    },
    {
      id: "deliverables",
      label: "Por entregas",
      summary: "Três entregas incrementais + fecho.",
      structure: templateStructureDeliverables(project),
    },
  ];
}

function structurePrompt(project, hint, existing, multi = false) {
  const { name, focus, category } = projectBrief(project);
  const nameIsBrief = !focus && !text(hint, 1);

  const base = `És o planeador de projectos do painel PH. Português de Portugal, directo.

Nome do projecto: «${name || "—"}»${nameIsBrief ? " — trata este nome como o brief principal; infere o tipo de trabalho e propõe fases adequadas." : ""}
Objectivo: ${focus || "—"}
Resultado esperado: ${text(project.plan?.expectedOutcome, 300) || "—"}
Categoria: ${category || "—"}
Prazo final: ${text(project.due, 12) || "sem prazo fixo"}
${hint ? `Indicação extra do utilizador: ${text(hint, 300)}` : ""}
${!hint && name ? `Usa sempre o nome «${name}» nas tarefas quando fizer sentido (não deixes proposta genérica).` : ""}
${existing?.phases?.length ? `Já tem fases (evita repetir à letra): ${existing.phases.map((f) => f.title).join("; ")}` : ""}`;

  if (multi) {
    return `${base}

Devolve exactamente ${STRUCTURE_OPTION_COUNT} opções distintas no array \`options\`:
1) Enxuta — poucas fases (2–3), tarefas essenciais
2) Equilibrada — 4 fases, boa para a maioria dos projectos
3) Detalhada — 5–6 fases, mais granular
4) Validação — hipóteses, protótipo, teste, decisão, entrega validada
5) Por entregas — fases alinhadas a entregas incrementais (E1, E2, E3…)

Cada opção: label, summary (1 frase em português), phases (title, description opcional, tasks 2–6).
As opções devem diferir em abordagem, não só no título. Sem markdown.`;
  }

  return `${base}

Devolve entre 2 e 6 fases. Cada fase:
- title: nome curto do marco (até 60 caracteres); pode reflectir o nome do projecto
- description: 1 frase do que cobre (opcional)
- tasks: 2 a 6 tarefas concretas e acionáveis para essa fase (imperativo ou verbo no início)

As tarefas devem ser específicas a este projecto e ao seu nome, não listas vazias de gestão. Sem markdown.`;
}

function normalizeOptions(rawOptions, fallbackVariants) {
  const out = [];
  for (let i = 0; i < STRUCTURE_OPTION_COUNT; i++) {
    const fb = fallbackVariants[i];
    const raw = rawOptions?.[i];
    const structure = cleanStructure(raw?.phases ? { phases: raw.phases } : null) ?? fb?.structure;
    if (!structure) continue;
    out.push({
      id: fb?.id ?? `opt-${i + 1}`,
      label: text(raw?.label, 60) || fb?.label || `Opção ${i + 1}`,
      summary: text(raw?.summary, 200) || fb?.summary || "",
      structure,
    });
  }
  while (out.length < STRUCTURE_OPTION_COUNT && fallbackVariants[out.length]) {
    const fb = fallbackVariants[out.length];
    out.push({ id: fb.id, label: fb.label, summary: fb.summary, structure: fb.structure });
  }
  return out.length >= 2 ? out.slice(0, STRUCTURE_OPTION_COUNT) : null;
}

/**
 * @param {{ project: object, hint?: string }} opts
 * @returns {Promise<{ ok: boolean, configured?: boolean, source?: string, options?: object[], structure?: object, warning?: string, error?: string }>}
 */
export async function generateProjectStructureOptions(opts, run = generateObject) {
  const project = opts?.project;
  if (!project || !text(project.name, 1)) {
    return { ok: false, configured: true, error: "Projecto inválido." };
  }
  const existing = { phases: project.phases ?? [] };
  const templates = templateStructureVariants(project);

  if (!experienciaRoadmapConfigured()) {
    return {
      ok: true,
      configured: false,
      source: "modelo",
      options: templates,
      structure: templates[1]?.structure,
    };
  }

  try {
    const { object } = await run({
      model: groqModel(),
      schema: multiStructureSchema,
      temperature: 0.55,
      prompt: structurePrompt(project, opts?.hint, existing, true),
    });
    const options = normalizeOptions(
      (object?.options ?? []).map((o) => ({
        label: o.label,
        summary: o.summary,
        phases: o.phases,
      })),
      templates,
    );
    if (!options) {
      return {
        ok: true,
        configured: true,
        source: "modelo",
        options: templates,
        structure: templates[1]?.structure,
        warning: `A IA não devolveu ${STRUCTURE_OPTION_COUNT} opções válidas; usei os modelos PH.`,
      };
    }
    return {
      ok: true,
      configured: true,
      source: "ia",
      options,
      structure: options[0]?.structure,
    };
  } catch (e) {
    console.error("projectStructure:", e instanceof Error ? e.message : e);
    return {
      ok: true,
      configured: true,
      source: "modelo",
      options: templates,
      structure: templates[1]?.structure,
      warning: `A IA falhou; usei os ${STRUCTURE_OPTION_COUNT} modelos PH.`,
    };
  }
}

/** Uma estrutura (primeira opção) — compatibilidade. */
export async function generateProjectStructure(opts, run = generateObject) {
  const r = await generateProjectStructureOptions(opts, run);
  if (!r.ok) return r;
  return {
    ok: true,
    configured: r.configured,
    source: r.source,
    structure: r.structure ?? r.options?.[0]?.structure ?? templateStructure(opts.project),
    warning: r.warning,
  };
}