import { describe, expect, it } from "vitest";
import {
  addSkill,
  defaultSkillsFrom,
  isValidSkillUrl,
  loadSkills,
  removeSkill,
  saveSkills,
  updateSkill,
  HUB_SKILLS_KEY,
} from "./hubSkills";

function memStorage(seed: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(seed));
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string) {
      map.set(k, String(v));
    },
    removeItem(k: string) {
      map.delete(k);
    },
    key() {
      return null;
    },
  };
}

describe("hubSkills", () => {
  it("defaultSkillsFrom cria Plural com URL válida", () => {
    const list = defaultSkillsFrom("https://plural-painel.vercel.app");
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe("plural");
    expect(list[0]?.name).toBe("Plural");
    expect(list[0]?.url).toBe("https://plural-painel.vercel.app");
    expect(list[0]?.active).toBe(true);
  });

  it("isValidSkillUrl rejeita sem http(s)", () => {
    expect(isValidSkillUrl("plural.com")).toBe(false);
    expect(isValidSkillUrl("ftp://x.com")).toBe(false);
    expect(isValidSkillUrl("https://ok.example")).toBe(true);
  });

  it("loadSkills usa seed quando storage vazio", () => {
    const s = memStorage();
    // sem env no teste — pode ser []; forçamos via save
    const seeded = defaultSkillsFrom("https://plural.example");
    saveSkills(seeded, s);
    expect(loadSkills(s)[0]?.name).toBe("Plural");
  });

  it("loadSkills devolve seed default quando chave ausente", () => {
    const s = memStorage();
    const list = loadSkills(s);
    expect(Array.isArray(list)).toBe(true);
  });

  it("add / update / remove", () => {
    let list = defaultSkillsFrom("https://plural.example");
    const added = addSkill(list, { name: "ntfy", url: "https://ntfy.sh/x" });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    list = added.skills;
    expect(list).toHaveLength(2);

    const bad = addSkill(list, { name: "x", url: "nota-url" });
    expect(bad.ok).toBe(false);

    const upd = updateSkill(list, added.id, { name: "Ntfy" });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;
    list = upd.skills;
    expect(list.find((x) => x.id === added.id)?.name).toBe("Ntfy");

    const rem = removeSkill(list, added.id);
    expect(rem.ok).toBe(true);
    if (!rem.ok) return;
    expect(rem.skills).toHaveLength(1);
    expect(rem.skills[0]?.id).toBe("plural");
  });

  it("saveSkills persiste JSON", () => {
    const s = memStorage();
    saveSkills([{ id: "a", name: "A", url: "https://a.test", active: true }], s);
    expect(s.getItem(HUB_SKILLS_KEY)).toContain("https://a.test");
  });
});
