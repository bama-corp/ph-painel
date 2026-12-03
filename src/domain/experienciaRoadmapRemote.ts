import {
  coercePortfolioRoadmap,
  type PortfolioRoadmap,
  type RoadmapMode,
  type SkillRoadmapSnapshot,
} from "./experienciaRoadmap";

const API_BASE = (import.meta.env.VITE_PH_API_URL as string | undefined)?.replace(/\/$/, "") || "";
const API_KEY = (import.meta.env.VITE_PH_API_KEY as string | undefined) || "";

function roadmapUrl() {
  return `${API_BASE}/api/experiencia/roadmap`;
}

function headers(json = false): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  if (API_KEY) h.Authorization = `Bearer ${API_KEY}`;
  return h;
}

export async function fetchRoadmapConfigured(): Promise<
  | { ok: true; configured: boolean }
  | { ok: false; reason: string; unauthorized?: boolean }
> {
  try {
    const res = await fetch(roadmapUrl(), { headers: headers(), credentials: "include" });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        unauthorized: res.status === 401,
        reason: body.error || `HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as { configured?: boolean };
    return { ok: true, configured: Boolean(data.configured) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Falha de rede" };
  }
}

async function requestRoadmap(
  skills: SkillRoadmapSnapshot[],
  mode: RoadmapMode,
): Promise<
  | { ok: true; roadmap: PortfolioRoadmap }
  | { ok: false; configured?: boolean; reason: string }
> {
  try {
    const res = await fetch(roadmapUrl(), {
      method: "POST",
      headers: headers(true),
      credentials: "include",
      body: JSON.stringify({ skills, mode }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      configured?: boolean;
      roadmap?: unknown;
    };
    if (!res.ok) {
      return {
        ok: false,
        configured: body.configured,
        reason: body.error || `HTTP ${res.status}`,
      };
    }
    const known = new Set(skills.map((s) => s.id));
    const roadmap = coercePortfolioRoadmap(body.roadmap, known);
    if (!roadmap) {
      return { ok: false, configured: true, reason: "Resposta de roadmap inválida." };
    }
    return { ok: true, roadmap };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Falha de rede" };
  }
}

export function requestPortfolioRoadmap(skills: SkillRoadmapSnapshot[]) {
  return requestRoadmap(skills, "portfolio");
}

export function requestSkillRoadmap(skill: SkillRoadmapSnapshot) {
  return requestRoadmap([skill], "skill");
}
