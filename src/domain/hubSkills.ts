/** Skills na Hub — atalhos a apps externas (fora do AppState financeiro). */

import { notifyPrefsSaved } from "./cloudPrefs";

export const HUB_SKILLS_KEY = "ph-hub-skills-v1";

export type HubSkill = {
  id: string;
  name: string;
  url: string;
  active: boolean;
};

function uid() {
  return `sk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function isValidSkillUrl(url: string): boolean {
  const u = url.trim();
  if (!/^https?:\/\//i.test(u)) return false;
  try {
    const parsed = new URL(u);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function defaultSkillsFrom(pluralUrl?: string): HubSkill[] {
  const plural = (pluralUrl ?? (import.meta.env.VITE_PLURAL_APP_URL as string | undefined) ?? "")
    .trim()
    .replace(/\/$/, "");
  if (!plural || !isValidSkillUrl(plural)) return [];
  return [
    {
      id: "plural",
      name: "Plural",
      url: plural,
      active: true,
    },
  ];
}

export function defaultSkills(): HubSkill[] {
  return defaultSkillsFrom();
}

function normalizeSkill(raw: unknown): HubSkill | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const name = String(s.name ?? "").trim();
  const url = String(s.url ?? "").trim();
  if (!name || !isValidSkillUrl(url)) return null;
  return {
    id: String(s.id ?? "").trim() || uid(),
    name,
    url,
    active: s.active !== false,
  };
}

export function loadSkills(storage: Storage = localStorage): HubSkill[] {
  try {
    const raw = storage.getItem(HUB_SKILLS_KEY);
    if (!raw) return defaultSkills();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return defaultSkills();
    const list = parsed.map(normalizeSkill).filter((x): x is HubSkill => Boolean(x));
    return list.length ? list : defaultSkills();
  } catch {
    return defaultSkills();
  }
}

export function saveSkills(skills: HubSkill[], storage: Storage = localStorage): void {
  storage.setItem(HUB_SKILLS_KEY, JSON.stringify(skills));
  notifyPrefsSaved();
}

export function addSkill(
  skills: HubSkill[],
  draft: { name: string; url: string; active?: boolean },
): { ok: true; skills: HubSkill[]; id: string } | { ok: false; reason: string } {
  const name = draft.name.trim();
  const url = draft.url.trim();
  if (!name) return { ok: false, reason: "Indica o nome." };
  if (!isValidSkillUrl(url)) return { ok: false, reason: "URL inválida — usa http:// ou https://." };
  const id = uid();
  return {
    ok: true,
    id,
    skills: [...skills, { id, name, url, active: draft.active !== false }],
  };
}

export function updateSkill(
  skills: HubSkill[],
  id: string,
  patch: Partial<Omit<HubSkill, "id">>,
): { ok: true; skills: HubSkill[] } | { ok: false; reason: string } {
  if (!skills.some((s) => s.id === id)) return { ok: false, reason: "Skill inexistente." };
  const next = skills.map((s) => {
    if (s.id !== id) return s;
    const name = patch.name !== undefined ? patch.name.trim() || s.name : s.name;
    const url = patch.url !== undefined ? patch.url.trim() : s.url;
    return {
      ...s,
      name,
      url,
      active: patch.active !== undefined ? patch.active : s.active,
    };
  });
  const row = next.find((s) => s.id === id)!;
  if (!isValidSkillUrl(row.url)) return { ok: false, reason: "URL inválida — usa http:// ou https://." };
  return { ok: true, skills: next };
}

export function removeSkill(
  skills: HubSkill[],
  id: string,
): { ok: true; skills: HubSkill[] } | { ok: false; reason: string } {
  if (!skills.some((s) => s.id === id)) return { ok: false, reason: "Skill inexistente." };
  return { ok: true, skills: skills.filter((s) => s.id !== id) };
}
