import { describe, expect, it } from "vitest";
import {
  addExperienceSkill,
  logPractice,
  loadExperience,
  type ExperienceState,
} from "./experiencia";
import {
  attachTaskToPlanItem,
  buildSkillRoadmapSnapshot,
  buildSkillRoadmapSnapshotFromState,
  coercePortfolioRoadmap,
  loadPortfolioRoadmap,
  loadSkillRoadmaps,
  markPlanItemDone,
  markPlanItemDoneByTaskId,
  roadmapProgress,
  savePortfolioRoadmap,
  tryLevelUpFromRoadmap,
  upsertSkillRoadmap,
  type PortfolioRoadmap,
} from "./experienciaRoadmap";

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

describe("experienciaRoadmap", () => {
  it("snapshot inclui stale e minutos", () => {
    let state: ExperienceState = loadExperience(memStorage());
    const a = addExperienceSkill(state, { name: "TypeScript", area: "tecnologia" });
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    state = a.state;
    const logged = logPractice(state, a.id, { minutes: 50, note: "Generics", at: "2026-01-01" });
    expect(logged.ok).toBe(true);
    if (!logged.ok) return;
    state = logged.state;

    const snap = buildSkillRoadmapSnapshotFromState(state, "2026-01-20");
    expect(snap).toHaveLength(1);
    expect(snap[0]?.id).toBe(a.id);
    expect(snap[0]?.minutesTotal).toBe(50);
    expect(snap[0]?.stale).toBe(true);
    expect(snap[0]?.daysSincePractice).toBe(19);

    const fresh = buildSkillRoadmapSnapshot(state.skills, "2026-01-02");
    expect(fresh[0]?.stale).toBe(false);
  });

  it("coerce rejeita skillId desconhecido e exige summary", () => {
    const known = new Set(["xp-1"]);
    expect(coercePortfolioRoadmap({ summaryPt: "" }, known)).toBeNull();

    const raw = {
      summaryPt: "Foco em TypeScript esta semana.",
      horizon: "semana",
      priorities: [
        { skillId: "xp-1", reason: "Stale", focus: "Praticar 45 min" },
        { skillId: "fantasma", reason: "Ignorar", focus: "X" },
      ],
      plan: [
        {
          dayOrWeek: "Seg",
          skillId: "xp-1",
          title: "Resolver 3 exercícios",
          minutes: 45,
          why: "Base",
        },
        {
          dayOrWeek: "Ter",
          skillId: "outro",
          title: "Não deve entrar",
          minutes: 30,
          why: "X",
        },
      ],
      alerts: [{ skillId: "xp-1", message: "14+ dias" }],
    };

    const roadmap = coercePortfolioRoadmap(raw, known);
    expect(roadmap).not.toBeNull();
    expect(roadmap?.priorities).toHaveLength(1);
    expect(roadmap?.priorities[0]?.skillId).toBe("xp-1");
    expect(roadmap?.plan).toHaveLength(1);
    expect(roadmap?.alerts).toHaveLength(1);
  });

  it("persist load/save no storage", () => {
    const storage = memStorage();
    const roadmap: PortfolioRoadmap = {
      generatedAt: "2026-03-01T12:00:00.000Z",
      horizon: "mes",
      summaryPt: "Equilíbrio tech + negócio.",
      priorities: [{ skillId: "a", reason: "Marco perto", focus: "Landing" }],
      plan: [
        {
          id: "rp-1",
          dayOrWeek: "Semana 1",
          skillId: "a",
          title: "Esboçar wireframe",
          minutes: 60,
          why: "Marco",
          done: false,
        },
      ],
      alerts: [],
    };
    savePortfolioRoadmap(roadmap, storage);
    const loaded = loadPortfolioRoadmap(storage);
    expect(loaded?.summaryPt).toBe("Equilíbrio tech + negócio.");
    expect(loaded?.horizon).toBe("mes");
    expect(loaded?.plan[0]?.title).toBe("Esboçar wireframe");
    expect(loaded?.plan[0]?.id).toBeTruthy();
    expect(loaded?.plan[0]?.done).toBe(false);

    savePortfolioRoadmap(null, storage);
    expect(loadPortfolioRoadmap(storage)).toBeNull();
  });

  it("persist roadmap por skillId e rejeita ids cruzados", () => {
    const storage = memStorage();
    const forA: PortfolioRoadmap = {
      generatedAt: "2026-03-02T10:00:00.000Z",
      horizon: "semana",
      summaryPt: "Subir TypeScript para nível 3.",
      priorities: [{ skillId: "xp-a", reason: "Base", focus: "Generics" }],
      plan: [
        {
          id: "rp-a1",
          dayOrWeek: "Etapa 1",
          skillId: "xp-a",
          title: "3 exercícios de generics",
          minutes: 45,
          why: "Nível",
          done: false,
        },
      ],
      alerts: [],
    };
    upsertSkillRoadmap("xp-a", forA, storage);
    const map = loadSkillRoadmaps(storage);
    expect(map["xp-a"]?.summaryPt).toContain("TypeScript");
    expect(map["xp-a"]?.plan).toHaveLength(1);

    // skillId de outra skill no payload → filtrado no coerce do load
    upsertSkillRoadmap(
      "xp-b",
      {
        ...forA,
        summaryPt: "Roadmap B",
        priorities: [
          { skillId: "xp-b", reason: "ok", focus: "x" },
          { skillId: "outro", reason: "no", focus: "y" },
        ],
        plan: [
          {
            id: "rp-b1",
            dayOrWeek: "1",
            skillId: "xp-b",
            title: "Prática B",
            minutes: 30,
            why: "ok",
            done: false,
          },
        ],
      },
      storage,
    );
    const b = loadSkillRoadmaps(storage)["xp-b"];
    expect(b?.priorities).toHaveLength(1);
    expect(b?.priorities[0]?.skillId).toBe("xp-b");
  });

  it("progresso e level-up ao concluir plano", () => {
    let state: ExperienceState = loadExperience(memStorage());
    const a = addExperienceSkill(state, { name: "TS", area: "tecnologia", level: 2 });
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    state = a.state;

    let roadmap: PortfolioRoadmap = {
      generatedAt: "2026-03-03T10:00:00.000Z",
      horizon: "semana",
      summaryPt: "Subir um nível.",
      priorities: [],
      plan: [
        {
          id: "rp-1",
          dayOrWeek: "1",
          skillId: a.id,
          title: "Etapa A",
          minutes: 30,
          why: "x",
          done: false,
        },
        {
          id: "rp-2",
          dayOrWeek: "2",
          skillId: a.id,
          title: "Etapa B",
          minutes: 30,
          why: "y",
          done: false,
        },
      ],
      alerts: [],
    };

    expect(roadmapProgress(roadmap).complete).toBe(false);
    roadmap = markPlanItemDone(roadmap, "rp-1", true);
    expect(roadmapProgress(roadmap)).toMatchObject({ done: 1, total: 2, complete: false });

    roadmap = attachTaskToPlanItem(roadmap, "rp-2", "task-99");
    const byTask = markPlanItemDoneByTaskId(roadmap, "task-99");
    expect(byTask).not.toBeNull();
    if (!byTask) return;
    roadmap = byTask;
    expect(roadmapProgress(roadmap).complete).toBe(true);

    const leveled = tryLevelUpFromRoadmap(state, a.id, roadmap);
    expect(leveled.leveledUp).toBe(true);
    expect(leveled.toLevel).toBe(3);
    expect(leveled.roadmap.completedAt).toBeTruthy();
    expect(leveled.state.skills.find((s) => s.id === a.id)?.level).toBe(3);

    const again = tryLevelUpFromRoadmap(leveled.state, a.id, leveled.roadmap);
    expect(again.leveledUp).toBe(false);
  });
});
