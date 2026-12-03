/**
 * LLM como intérprete do Assistente (não aplica movimentos).
 * Provider: Groq via AI SDK (`generateObject`).
 * Env: GROQ_API_KEY · opcional ASSIST_MODEL (id Groq).
 */

import { createGroq } from "@ai-sdk/groq";
import { generateObject } from "ai";
import { z } from "zod";

const intentSchema = z.object({
  intent: z.enum([
    "movement",
    "pay_party",
    "collect_party",
    "add_note",
    "definition",
    "balance",
    "metric",
    "panel_info",
    "clarify",
    "unknown",
  ]),
  /** Frase canónica em PT para o motor local (ex. «Paguei Tuni 5000 no BAI»). */
  rewrittenLine: z.string().nullable(),
  amount: z.number().nullable(),
  entityHint: z.string().nullable(),
  accountHint: z.string().nullable(),
  partyHint: z.string().nullable(),
  movementKind: z.string().nullable(),
  noteTitle: z.string().nullable(),
  noteBody: z.string().nullable(),
  definitionTopic: z.string().nullable(),
  clarifyQuestion: z.string().nullable(),
  summaryPt: z.string(),
});

export function assistLlmConfigured() {
  return Boolean((process.env.GROQ_API_KEY || "").trim());
}

function groqModel() {
  // llama-3.3-70b-versatile saiu do tier free/dev (2026-08-16).
  const id = (process.env.ASSIST_MODEL || "openai/gpt-oss-120b").trim();
  const groq = createGroq({
    apiKey: (process.env.GROQ_API_KEY || "").trim(),
  });
  return groq(id);
}

/**
 * @param {{ text: string, catalog?: string, pendingSummary?: string | null }} opts
 */
export async function interpretWithLlm(opts) {
  if (!assistLlmConfigured()) {
    return { ok: false, configured: false, error: "GROQ_API_KEY em falta." };
  }

  const catalog = opts.catalog || "(sem catálogo)";
  const pending = opts.pendingSummary
    ? `Há uma proposta pendente: ${opts.pendingSummary}`
    : "Não há proposta pendente.";

  try {
    const { object } = await generateObject({
      model: groqModel(),
      schema: intentSchema,
      temperature: 0,
      prompt: `És o intérprete do Auto (assistente financeiro do painel PH, Angola, Kz).
Estilo: directo, executivo; NÃO inventes saldos. NÃO autorizes pagamento/cobrança/lançamento — só classifica a intenção; o humano confirma.
O motor local responde a briefing/caixa/margem/inadimplência/orçamento com dados reais.

Catálogo (contas, parties, entidades):
${catalog}

${pending}

Mensagem do utilizador:
"""${opts.text}"""

Regras:
- Briefing, caixa 30/60/90, margem, inadimplência, orçado vs realizado, simulação, o que pagar, alertas → intent=panel_info (o motor local formata a análise).
- Movimento/pagamento/cobrança: rewrittenLine curta em PT (ex. «Paguei Tuni 5000 no BAI»).
- Nota no Caderno: intent=add_note, noteTitle + noteBody.
- «o que é X»: intent=definition, definitionTopic=X.
- Saldo/dívidas: intent=balance.
- Lucro/MRR/métrica pontual: intent=metric.
- Ambíguo: intent=clarify + no máximo 3 perguntas numa clarifyQuestion.
- summaryPt: uma linha em PT.
- Se não der: intent=unknown.`,
    });

    return { ok: true, configured: true, intent: object };
  } catch (e) {
    return {
      ok: false,
      configured: true,
      error: e instanceof Error ? e.message : "Falha LLM",
    };
  }
}

/** Catálogo compacto para o prompt (sem saldos). */
export function buildAssistCatalog(state) {
  if (!state?.accounts) return "";
  const accounts = (state.accounts || [])
    .map((a) => `${a.id}:${a.name}(${a.entityId})`)
    .join(", ");
  const parties = (state.parties || [])
    .slice(0, 40)
    .map((p) => `${p.id}:${p.name}(${p.side})`)
    .join(", ");
  return `Contas: ${accounts}\nParties: ${parties}\nEntidades: pessoal, cw=PDS, rove=Plural, picasso, ph`;
}
