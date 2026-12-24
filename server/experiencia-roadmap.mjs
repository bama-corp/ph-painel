/**
 * Roadmap de portfolio Experiência via Groq (`generateObject`).
 * Env: GROQ_API_KEY · opcional ASSIST_MODEL.
 */

import { createGroq } from "@ai-sdk/groq";
import { generateObject } from "ai";
import { z } from "zod";

const roadmapSchema = z.object({
  horizon: z.enum(["semana", "mes"]),
  summaryPt: z.string(),
  priorities: z
    .array(
      z.object({
        skillId: z.string(),
        reason: z.string(),
        focus: z.string(),
      }),
    )
    .max(5),
  plan: z
    .array(
      z.object({
        dayOrWeek: z.string(),
        skillId: z.string(),
        title: z.string(),
        minutes: z.number(),
        why: z.string(),
      }),
    )
    .max(8),
  alerts: z
    .array(
      z.object({
        skillId: z.string(),
        message: z.string(),
      }),
    )
    .max(10),
});

export function experienciaRoadmapConfigured() {
  return Boolean((process.env.GROQ_API_KEY || "").trim());
}

export function groqModel() {
  // llama-3.3-70b-versatile saiu do tier free/dev (2026-08-16).
  const id = (process.env.ASSIST_MODEL || "openai/gpt-oss-120b").trim();
  const groq = createGroq({
    apiKey: (process.env.GROQ_API_KEY || "").trim(),
  });
  return groq(id);
}

function normalizeSkillsInput(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const id = String(item.id ?? "").trim();
    const name = String(item.name ?? "").trim();
    if (!id || !name) continue;
    let level = Math.round(Number(item.level) || 1);
    if (level < 1) level = 1;
    if (level > 5) level = 5;
    out.push({
      id,
      name,
      area: String(item.area ?? "geral").trim() || "geral",
      level,
      goal: String(item.goal ?? "").trim(),
      lastPracticedAt: item.lastPracticedAt ? String(item.lastPracticedAt) : null,
      minutesTotal: Math.max(0, Math.round(Number(item.minutesTotal) || 0)),
      stale: Boolean(item.stale),
      daysSincePractice: Math.max(0, Math.round(Number(item.daysSincePractice) || 0)),
    });
    if (out.length >= 40) break;
  }
  return out;
}

function filterKnownIds(roadmap, knownIds) {
  const allow = (id) => knownIds.has(String(id || "").trim());
  return {
    horizon: roadmap.horizon === "mes" ? "mes" : "semana",
    summaryPt: String(roadmap.summaryPt || "").trim() || "Roadmap do portfolio.",
    priorities: (roadmap.priorities || [])
      .filter((p) => allow(p.skillId))
      .slice(0, 5)
      .map((p) => ({
        skillId: String(p.skillId).trim(),
        reason: String(p.reason || "").trim() || "Prioridade",
        focus: String(p.focus || "").trim() || "Praticar",
      })),
    plan: (roadmap.plan || [])
      .filter((p) => allow(p.skillId) && String(p.title || "").trim())
      .slice(0, 8)
      .map((p, i) => ({
        id:
          String(p.id || "").trim() ||
          `rp-${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        dayOrWeek: String(p.dayOrWeek || "").trim() || "Esta semana",
        skillId: String(p.skillId).trim(),
        title: String(p.title).trim(),
        minutes: Math.min(480, Math.max(0, Math.round(Number(p.minutes) || 0))),
        why: String(p.why || "").trim() || "Prática",
        done: Boolean(p.done),
      })),
    alerts: (roadmap.alerts || [])
      .filter((a) => allow(a.skillId) && String(a.message || "").trim())
      .slice(0, 10)
      .map((a) => ({
        skillId: String(a.skillId).trim(),
        message: String(a.message).trim(),
      })),
  };
}

function skillCatalogLine(s) {
  return `- ${s.id} | ${s.name} | área=${s.area} | nível=${s.level}/5 | marco="${s.goal || "—"}" | última=${s.lastPracticedAt || "nunca"} | min=${s.minutesTotal} | stale=${s.stale} (${s.daysSincePractice}d)`;
}

function portfolioPrompt(catalog, skillCount) {
  return `És o coach de aprendizagem do painel PH (Experiência). Português de Portugal. Directo.
Recebes o portfolio de skills activas e devolves um ROADMAP DE PORTFOLIO (não um curso genérico).

Skills:
${catalog}

Regras:
- horizon: "semana" se ≤4 skills activas; "mes" se mais (ou se várias estão stale). Contagem actual: ${skillCount}.
- summaryPt: 1–2 frases com o veredicto do portfolio.
- priorities: 2–5 itens. Usa só skillId da lista. reason = porquê agora; focus = foco concreto desta janela.
- plan: 4–8 itens accionáveis (prática). dayOrWeek = rótulo curto (ex. "Seg–Ter", "Semana 1"). title = tarefa de prática. minutes = 25–90. why = uma linha.
- alerts: skills stale ou sem marco — mensagem curta. Pode ser [].
- NÃO inventes skillIds. NÃO inventes ferramentas/finanças. Foca prática e progressão de nível/marco.
- Se só há 1 skill, ainda assim devolve prioridades + plano para essa skill.`;
}

function skillPrompt(skill) {
  const nextLevel = Math.min(5, skill.level + 1);
  return `És o coach de aprendizagem do painel PH (Experiência). Português de Portugal. Directo.
Recebes UMA skill e devolves um ROADMAP INDIVIDUAL de progressão (não portfolio).

Skill:
${skillCatalogLine(skill)}

Regras:
- Usa SEMPRE skillId="${skill.id}" em priorities, plan e alerts. Nunca inventes outros ids.
- horizon: "semana" se nível ≤3; "mes" se nível ≥4 ou se stale.
- summaryPt: 1–2 frases — onde está (nível ${skill.level}) e o caminho até nível ${nextLevel}${skill.goal ? ` / marco «${skill.goal}»` : ""}.
- priorities: 1–3 focos desta skill (skillId obrigatório = ${skill.id}).
- plan: 4–8 etapas ordenadas de prática até o próximo nível/marco. dayOrWeek = Etapa 1… ou dias. minutes = 25–90.
- alerts: se stale ou sem marco — mensagem curta; senão [].
- Concreto e accionável para «${skill.name}». Sem cursos genéricos, sem finanças.`;
}

/**
 * @param {{ skills: unknown[], mode?: "portfolio" | "skill" }} opts
 */
export async function generatePortfolioRoadmap(opts) {
  if (!experienciaRoadmapConfigured()) {
    return { ok: false, configured: false, error: "GROQ_API_KEY em falta." };
  }

  const mode = opts?.mode === "skill" ? "skill" : "portfolio";
  let skills = normalizeSkillsInput(opts?.skills);
  if (skills.length === 0) {
    return { ok: false, configured: true, error: "Indica pelo menos uma skill activa." };
  }

  if (mode === "skill") {
    skills = skills.slice(0, 1);
  }

  const knownIds = new Set(skills.map((s) => s.id));
  const catalog = skills.map(skillCatalogLine).join("\n");
  const prompt =
    mode === "skill" ? skillPrompt(skills[0]) : portfolioPrompt(catalog, skills.length);

  try {
    const { object } = await generateObject({
      model: groqModel(),
      schema: roadmapSchema,
      temperature: 0.3,
      prompt,
    });

    const cleaned = filterKnownIds(object, knownIds);
    if (mode === "skill") {
      const sid = skills[0].id;
      cleaned.priorities = cleaned.priorities.map((p) => ({ ...p, skillId: sid }));
      cleaned.plan = cleaned.plan.map((p) => ({ ...p, skillId: sid }));
      cleaned.alerts = cleaned.alerts.map((a) => ({ ...a, skillId: sid }));
    }
    if (cleaned.priorities.length === 0 && cleaned.plan.length === 0) {
      return { ok: false, configured: true, error: "LLM devolveu roadmap vazio." };
    }

    return {
      ok: true,
      configured: true,
      mode,
      roadmap: {
        ...cleaned,
        generatedAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    return {
      ok: false,
      configured: true,
      error: e instanceof Error ? e.message : "Falha LLM",
    };
  }
}

const marcosSchema = z.object({
  marcos: z
    .array(
      z.object({
        title: z.string(),
        why: z.string(),
      }),
    )
    .min(4)
    .max(4),
});

/**
 * Gera exactamente 4 marcos candidatos para uma skill.
 * @param {{ skill: unknown }} opts
 */
export async function generateSkillMarcos(opts) {
  if (!experienciaRoadmapConfigured()) {
    return { ok: false, configured: false, error: "GROQ_API_KEY em falta." };
  }

  const skills = normalizeSkillsInput(opts?.skill ? [opts.skill] : opts?.skills);
  if (skills.length === 0) {
    return { ok: false, configured: true, error: "Indica a skill." };
  }
  const skill = skills[0];
  const nextLevel = Math.min(5, skill.level + 1);

  try {
    const { object } = await generateObject({
      model: groqModel(),
      schema: marcosSchema,
      temperature: 0.4,
      prompt: `És o coach de aprendizagem do painel PH (Experiência). Português de Portugal. Directo.
Gera EXACTAMENTE 4 marcos candidatos para esta skill. O utilizador vai escolher UM.

Skill:
${skillCatalogLine(skill)}

Regras:
- 4 opções distintas (dificuldade/ângulo diferente).
- title: marco concreto e verificável numa frase curta (máx. ~80 chars). Ex. «Entregar 1 CLI que lê um CSV».
- why: 1 linha — porquê este marco para nível ${skill.level} → ${nextLevel}.
- Adequado a «${skill.name}» / área ${skill.area}. Sem cursos genéricos, sem finanças.
- Se já há marco actual («${skill.goal || "—"}»), propõe alternativas (não copies).
- Ordem: do mais rápido/realista ao mais ambicioso.`,
    });

    const marcos = (object.marcos || [])
      .map((m) => ({
        title: String(m.title || "").trim(),
        why: String(m.why || "").trim() || "Próximo passo",
      }))
      .filter((m) => m.title)
      .slice(0, 4);

    if (marcos.length < 4) {
      return { ok: false, configured: true, error: "LLM devolveu menos de 4 marcos." };
    }

    return {
      ok: true,
      configured: true,
      marcos,
      skillId: skill.id,
      generatedAt: new Date().toISOString(),
    };
  } catch (e) {
    return {
      ok: false,
      configured: true,
      error: e instanceof Error ? e.message : "Falha LLM",
    };
  }
}
