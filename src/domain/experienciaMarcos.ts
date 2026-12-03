/** Sugestões de marco (Experiência) — 4 opções, o utilizador escolhe 1. */

export type MarcoSuggestion = {
  title: string;
  why: string;
};

export function coerceMarcoSuggestions(raw: unknown): MarcoSuggestion[] | null {
  if (!raw || typeof raw !== "object") return null;
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { marcos?: unknown }).marcos)
      ? (raw as { marcos: unknown[] }).marcos
      : null;
  if (!list) return null;
  const out: MarcoSuggestion[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const m = item as Record<string, unknown>;
    const title = String(m.title ?? "").trim();
    if (!title) continue;
    out.push({
      title: title.slice(0, 120),
      why: String(m.why ?? "").trim().slice(0, 200) || "Próximo passo",
    });
    if (out.length >= 4) break;
  }
  return out.length >= 4 ? out.slice(0, 4) : null;
}
