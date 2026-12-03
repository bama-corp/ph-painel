import { coerceExperienceSkill, type ExperienceSkill } from "./experiencia";

const API_BASE = (import.meta.env.VITE_PH_API_URL as string | undefined)?.replace(/\/$/, "") || "";
const API_KEY = (import.meta.env.VITE_PH_API_KEY as string | undefined) || "";

function experienciaUrl(id?: string) {
  const base = `${API_BASE}/api/experiencia`;
  return id ? `${base}/${encodeURIComponent(id)}` : base;
}

function headers(json = false): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  if (API_KEY) h.Authorization = `Bearer ${API_KEY}`;
  return h;
}

export type ExperienciaRemoteLoad =
  | { ok: true; skills: ExperienceSkill[] }
  | { ok: false; missingConfig?: boolean; reason: string };

function normalizeList(raw: unknown): ExperienceSkill[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(coerceExperienceSkill).filter((s): s is ExperienceSkill => s !== null);
}

export async function fetchRemoteExperience(): Promise<ExperienciaRemoteLoad> {
  try {
    const res = await fetch(experienciaUrl(), { headers: headers(), credentials: "include" });
    if (res.status === 503) {
      const body = (await res.json().catch(() => ({}))) as { error?: string; missing?: string };
      return {
        ok: false,
        missingConfig: body.missing === "TASKS_DATABASE_URL",
        reason: body.error || "TASKS_DATABASE_URL em falta.",
      };
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, reason: body.error || `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { skills?: unknown };
    return { ok: true, skills: normalizeList(data.skills) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Falha de rede" };
  }
}

export async function pushRemoteExperienceSkill(
  skill: ExperienceSkill,
): Promise<{ ok: true; skill: ExperienceSkill } | { ok: false; reason: string }> {
  try {
    const res = await fetch(experienciaUrl(skill.id), {
      method: "PUT",
      headers: headers(true),
      credentials: "include",
      body: JSON.stringify({ skill }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, reason: body.error || `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { skill?: unknown };
    const saved = data.skill ? coerceExperienceSkill(data.skill) : null;
    return { ok: true, skill: saved ?? skill };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Falha de rede" };
  }
}

export async function deleteRemoteExperienceSkill(
  id: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    const res = await fetch(experienciaUrl(id), {
      method: "DELETE",
      headers: headers(),
      credentials: "include",
    });
    if (res.status === 404) return { ok: true };
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, reason: body.error || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Falha de rede" };
  }
}

export async function pushRemoteExperienceSkills(
  skills: ExperienceSkill[],
): Promise<{ ok: true; skills: ExperienceSkill[] } | { ok: false; reason: string }> {
  try {
    const res = await fetch(experienciaUrl(), {
      method: "PUT",
      headers: headers(true),
      credentials: "include",
      body: JSON.stringify({ skills }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, reason: body.error || `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { skills?: unknown };
    return { ok: true, skills: normalizeList(data.skills) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Falha de rede" };
  }
}
