import { coerceMarcoSuggestions, type MarcoSuggestion } from "./experienciaMarcos";
import type { SkillRoadmapSnapshot } from "./experienciaRoadmap";

const API_BASE = (import.meta.env.VITE_PH_API_URL as string | undefined)?.replace(/\/$/, "") || "";
const API_KEY = (import.meta.env.VITE_PH_API_KEY as string | undefined) || "";

function marcosUrl() {
  return `${API_BASE}/api/experiencia/marcos`;
}

function headers(json = false): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  if (API_KEY) h.Authorization = `Bearer ${API_KEY}`;
  return h;
}

export async function requestSkillMarcos(
  skill: SkillRoadmapSnapshot,
): Promise<
  | { ok: true; marcos: MarcoSuggestion[] }
  | { ok: false; configured?: boolean; reason: string }
> {
  try {
    const res = await fetch(marcosUrl(), {
      method: "POST",
      headers: headers(true),
      credentials: "include",
      body: JSON.stringify({ skill }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      configured?: boolean;
      marcos?: unknown;
    };
    if (!res.ok) {
      return {
        ok: false,
        configured: body.configured,
        reason: body.error || `HTTP ${res.status}`,
      };
    }
    const marcos = coerceMarcoSuggestions(body.marcos ?? body);
    if (!marcos) {
      return { ok: false, configured: true, reason: "Resposta de marcos inválida." };
    }
    return { ok: true, marcos };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Falha de rede" };
  }
}
