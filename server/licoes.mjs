/**
 * Microlições (3 minutos) via Groq. Env: GROQ_API_KEY · opcional ASSIST_MODEL.
 */

import { generateObject } from "ai";
import { z } from "zod";
import { experienciaRoadmapConfigured, groqModel } from "./experiencia-roadmap.mjs";

const lessonSchema = z.object({
  title: z.string(),
  idea: z.string(),
  example: z.string(),
  question: z.string(),
  correct: z.string(),
  wrong: z.array(z.string()).min(2).max(2),
  why: z.string(),
});

/** O que cada área da rotina quer dizer, para a lição não sair genérica. */
const AREA_GUIDE = {
  ingles:
    "Inglês para um falante de português: vocabulário útil, gramática, expressões de trabalho. A explicação é em português; o exemplo e as respostas são em inglês.",
  academico:
    "Trabalho de conclusão de curso: método, estrutura, revisão de literatura, citação, argumentação, escrita académica.",
  tecnologia: "Tecnologia e programação: conceitos, boas práticas, resolução de problemas.",
  ia: "Inteligência artificial aplicada: como funciona, limites, como a usar bem no trabalho.",
  financas:
    "Literacia financeira: orçamento, reserva, juros, dívida, risco. Educação geral, sem recomendar produtos nem investimentos.",
  negocios: "Gestão de pequenas empresas: clientes, preços, propostas, operações, equipa.",
};

const text = (v, max) => String(v ?? "").trim().slice(0, max);

export function normalizeSubject(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = text(raw.name, 80);
  if (!name) return null;
  const level = Math.min(5, Math.max(1, Math.round(Number(raw.level) || 1)));
  return {
    name,
    area: text(raw.area, 40),
    level: raw.kind === "skill" ? level : null,
    goal: raw.kind === "skill" ? text(raw.goal, 200) : "",
  };
}

/** Limpa a resposta do modelo e baralha as opções. `null` se não der uma pergunta válida. */
export function cleanLesson(raw, random = Math.random) {
  const out = {
    title: text(raw?.title, 120),
    idea: text(raw?.idea, 900),
    example: text(raw?.example, 700),
    question: text(raw?.question, 400),
    why: text(raw?.why, 500),
  };
  const correct = text(raw?.correct, 220);
  const wrong = (Array.isArray(raw?.wrong) ? raw.wrong : []).map((w) => text(w, 220)).filter(Boolean);
  const distinct = new Set([correct, ...wrong].map((o) => o.toLowerCase()));
  if (!out.title || !out.idea || !out.question || !correct || wrong.length !== 2 || distinct.size !== 3) {
    return null;
  }
  const at = Math.min(2, Math.floor(random() * 3));
  const options = [...wrong];
  options.splice(at, 0, correct);
  return { ...out, options, correct: at };
}

function lessonPrompt(subject, seen) {
  return `Escreves microlições para o painel pessoal PH. Português de Portugal, directo, sem floreados.
Faz UMA lição que se lê em 3 minutos.

Assunto: ${subject.name}
${AREA_GUIDE[subject.area] ? `Âmbito: ${AREA_GUIDE[subject.area]}` : subject.area ? `Área: ${subject.area}` : ""}
${subject.level ? `Nível do aluno: ${subject.level} de 5 (1 = iniciante)` : "Nível do aluno: intermédio"}
${subject.goal ? `Objectivo dele: ${subject.goal}` : ""}
${seen.length ? `Já deu estas lições, escolhe outro ponto:\n${seen.map((t) => `- ${t}`).join("\n")}` : ""}

Regras:
- title: o ponto concreto da lição, até 70 caracteres.
- idea: UMA ideia, explicada em 60 a 110 palavras. Só texto corrido, sem markdown.
- example: um exemplo concreto e curto (até 80 palavras).
- question: uma pergunta que obrigue a aplicar a ideia, não a repetir a definição.
- correct: a única resposta certa. wrong: 2 respostas plausíveis mas claramente erradas. As três com tamanho parecido.
- why: porque é que a certa está certa e onde está o engano das outras (até 50 palavras).
- Só factos estabelecidos. Não inventes estudos, autores, números, leis nem ligações. Na dúvida, escolhe um ponto mais básico.`;
}

/**
 * @param {{ subject: unknown, seen?: unknown }} opts
 * @param {(args: object) => Promise<{ object: unknown }>} run só para testes
 */
export async function generateLesson(opts, run = generateObject) {
  if (!experienciaRoadmapConfigured()) {
    return { ok: false, configured: false, error: "A IA não está configurada no servidor (GROQ_API_KEY)." };
  }
  const subject = normalizeSubject(opts?.subject);
  if (!subject) return { ok: false, configured: true, error: "Falta o assunto da lição." };
  const seen = (Array.isArray(opts?.seen) ? opts.seen : []).map((t) => text(t, 120)).filter(Boolean).slice(0, 30);

  try {
    const { object } = await run({
      model: groqModel(),
      schema: lessonSchema,
      temperature: 0.5,
      prompt: lessonPrompt(subject, seen),
    });
    const lesson = cleanLesson(object);
    if (!lesson) return { ok: false, configured: true, error: "A lição veio incompleta. Tenta outra vez." };
    return { ok: true, configured: true, lesson };
  } catch (e) {
    console.error("licao:", e instanceof Error ? e.message : e);
    return { ok: false, configured: true, error: "A IA não respondeu. Tenta outra vez daqui a pouco." };
  }
}
