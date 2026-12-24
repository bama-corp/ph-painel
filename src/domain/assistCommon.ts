/** Tipos partilhados pelos assistentes de módulo (Tarefas, Projectos, Experiência). */

export type AssistConfidence = "high" | "medium" | "low";

export type AssistProposal<Action> = {
  id: string;
  summary: string;
  detail: string;
  confidence: AssistConfidence;
  action: Action;
};

export type AssistClarifyOption<Action> = {
  label: string;
  proposal: AssistProposal<Action>;
};

export type AssistChatTurn<Action> =
  | { type: "info"; text: string }
  | { type: "fresh"; proposal: AssistProposal<Action> }
  | { type: "clarify"; text: string; options: AssistClarifyOption<Action>[] }
  | { type: "confirm" }
  | { type: "skip" }
  | { type: "unknown"; text: string };

export function fold(s: string) {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();
}

export function isConfirm(text: string) {
  const f = fold(text);
  return /^(sim|confirmo|confirmar|ok|aplica|aplicar|faz|fazer|vai)$/.test(f);
}

export function isSkip(text: string) {
  const f = fold(text);
  return /^(nao|não|ignora|ignorar|cancela|cancelar|deixa|para)$/.test(f);
}

export function assistUid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}