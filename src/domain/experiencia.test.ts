import { describe, expect, it } from "vitest";
import {
  addExperienceSkill,
  applyTaskDoneToExperience,
  archiveExperienceSkill,
  buildMarcoView,
  daysSincePractice,
  draftSkillFromCatalogItem,
  findActiveSkillByCatalogSlug,
  isStaleSkill,
  loadExperience,
  logPractice,
  marcoTargetLevel,
  mergeExperienceSkills,
  practiceMinutesTotal,
  removeExperienceSkill,
  saveExperience,
  setSkillMarco,
  updateExperienceSkill,
  type ExperienceState,
} from "./experiencia";

function memStorage(initial: Record<string, string> = {}) {
  const store = { ...initial };
  return {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  } as Storage;
}

describe("experiencia", () => {
  it("add → practice → level bump → persist", () => {
    const storage = memStorage();
    let state: ExperienceState = loadExperience(storage);
    const added = addExperienceSkill(state, { name: "TypeScript", area: "tecnologia" });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    state = added.state;

    const logged = logPractice(state, added.id, {
      minutes: 40,
      note: "Generics",
      levelAfter: 2,
    });
    expect(logged.ok).toBe(true);
    if (!logged.ok) return;
    state = logged.state;
    const skill = state.skills[0]!;
    expect(skill.level).toBe(2);
    expect(skill.lastPracticedAt).toBeTruthy();
    expect(practiceMinutesTotal(skill)).toBe(40);

    saveExperience(state, storage);
    const reloaded = loadExperience(storage);
    expect(reloaded.skills).toHaveLength(1);
    expect(reloaded.skills[0]?.name).toBe("TypeScript");
    expect(reloaded.skills[0]?.level).toBe(2);
  });

  it("update e remove", () => {
    let state = loadExperience(memStorage());
    const added = addExperienceSkill(state, { name: "Copy" });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    state = added.state;
    const upd = updateExperienceSkill(state, added.id, { goal: "1 landing" });
    expect(upd.ok).toBe(true);
    if (!upd.ok) return;
    expect(upd.state.skills[0]?.goal).toBe("1 landing");
    const rem = removeExperienceSkill(upd.state, added.id);
    expect(rem.ok).toBe(true);
    if (!rem.ok) return;
    expect(rem.state.skills).toHaveLength(0);
  });

  it("arquivo, stale e tarefa feita → prática", () => {
    let state = loadExperience(memStorage());
    const added = addExperienceSkill(state, { name: "Rust" });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    state = added.state;
    const skill = state.skills[0]!;
    expect(isStaleSkill({ ...skill, lastPracticedAt: null, createdAt: "2026-01-01" }, 14, "2026-01-20")).toBe(
      true,
    );
    expect(daysSincePractice({ ...skill, lastPracticedAt: "2026-01-10" }, "2026-01-20")).toBe(10);

    const archived = archiveExperienceSkill(state, added.id);
    expect(archived.ok).toBe(true);
    if (!archived.ok) return;
    expect(archived.state.skills[0]?.active).toBe(false);

    state = added.state;
    const done = applyTaskDoneToExperience(state, {
      skillId: added.id,
      title: "Praticar ownership",
      timeboxMin: 30,
    });
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.state.skills[0]?.logs[0]?.minutes).toBe(30);
    expect(done.state.skills[0]?.logs[0]?.note).toContain("Praticar ownership");
  });

  it("merge fica com updatedAt mais recente", () => {
    const a = addExperienceSkill(loadExperience(memStorage()), { name: "A" });
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    const local = a.state.skills[0]!;
    const remote = { ...local, goal: "remoto", updatedAt: "2020-01-01T00:00:00.000Z" };
    const newerLocal = { ...local, goal: "local", updatedAt: "2026-06-01T00:00:00.000Z" };
    const merged = mergeExperienceSkills([newerLocal], [remote]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.goal).toBe("local");
  });

  it("Biblioteca → skill com nível 1 e fonte", () => {
    const draft = draftSkillFromCatalogItem({
      kind: "roadmap",
      id: "frontend",
      title: "Frontend",
      url: "https://roadmap.sh/frontend",
    });
    expect(draft.level).toBe(1);
    expect(draft.area).toBe("tecnologia");
    expect(draft.goal).toContain("Frontend");
    expect(draft.goalTargetLevel).toBe(2);
    expect(draft.roadmapSource?.slug).toBe("frontend");

    let state = loadExperience(memStorage());
    const added = addExperienceSkill(state, draft);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    state = added.state;
    expect(state.skills[0]?.roadmapSource?.kind).toBe("roadmap");
    expect(findActiveSkillByCatalogSlug(state, "frontend")?.id).toBe(added.id);
  });

  it("marco: vista e definição", () => {
    let state = loadExperience(memStorage());
    const added = addExperienceSkill(state, { name: "Go", area: "tecnologia", level: 1 });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    state = added.state;
    const empty = buildMarcoView(state.skills[0]!);
    expect(empty.status).toBe("empty");
    expect(marcoTargetLevel(state.skills[0]!)).toBe(2);

    const set = setSkillMarco(state, added.id, "Fundações Go");
    expect(set.ok).toBe(true);
    if (!set.ok) return;
    state = set.state;
    const active = buildMarcoView(state.skills[0]!, { done: 1, total: 4, complete: false });
    expect(active.status).toBe("active");
    expect(active.progressDone).toBe(1);
    const ready = buildMarcoView(state.skills[0]!, { done: 4, total: 4, complete: true });
    expect(ready.status).toBe("ready");
  });
});
