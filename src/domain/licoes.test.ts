import { describe, expect, it } from "vitest";
import { addExperienceSkill, type ExperienceState } from "./experiencia";
import {
  answerLesson,
  coerceLessons,
  createLesson,
  lessonState,
  lessonSubjects,
  pendingLesson,
  subjectOfDay,
  trimLessons,
  type Lesson,
  type LessonSubject,
} from "./licoes";
import { mergePrefs } from "./mergeState";

const HOJE = "2026-12-23";
const SUBJECT: LessonSubject = { id: "area:ingles", kind: "area", name: "Inglês", area: "ingles" };
const CONTENT = { title: "T", idea: "I", example: "", question: "Q", options: ["a", "b", "c"], correct: 1, why: "" };

function lesson(id: string, patch: Partial<Lesson> = {}): Lesson {
  return { ...createLesson(SUBJECT, CONTENT, new Date("2026-12-20T10:00:00Z")), id, ...patch };
}

function xp(...names: string[]): ExperienceState {
  let state = { version: 1, skills: [] } as unknown as ExperienceState;
  for (const name of names) {
    const r = addExperienceSkill(state, { name });
    if (r.ok) state = r.state;
  }
  return state;
}

describe("answerLesson", () => {
  it("espaça a cada acerto e no fim fica sabida", () => {
    let l = lesson("a");
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      l = answerLesson(l, 1, HOJE);
      seen.push(l.next);
    }
    expect(seen).toEqual(["2026-12-26", "2026-12-30", "2027-01-13", "2027-02-21", ""]);
    expect(lessonState(l, HOJE)).toBe("sabida");
  });

  it("um erro traz a lição de volta em 2 dias e recomeça a conta", () => {
    const l = answerLesson(lesson("a", { step: 3, lastAt: "2026-12-01" }), 0, HOJE);
    expect([l.step, l.next, l.lastOk]).toEqual([0, "2026-12-25", false]);
  });
});

describe("pendingLesson", () => {
  it("primeiro a que ficou por responder, depois a revisão mais atrasada", () => {
    const old = lesson("old", { lastAt: "2026-12-01", next: "2026-12-10" });
    const due = lesson("due", { lastAt: "2026-12-01", next: HOJE });
    const later = lesson("later", { lastAt: "2026-12-01", next: "2026-12-24" });
    expect(pendingLesson([later, due, old], HOJE)?.id).toBe("old");
    expect(pendingLesson([due, lesson("nova")], HOJE)?.id).toBe("nova");
    expect(pendingLesson([later], HOJE)).toBeNull();
  });
});

describe("assuntos", () => {
  it("não repete uma área que já é competência", () => {
    const names = lessonSubjects(xp("Inglês", "TypeScript")).map((s) => s.name);
    expect(names.filter((n) => n === "Inglês")).toHaveLength(1);
    expect(names).toContain("TypeScript");
  });

  it("roda: escolhe o que há mais tempo não tem lição, só entre os de hoje", () => {
    const subjects = lessonSubjects(xp("TypeScript"));
    const quarta = new Date(2026, 11, 23);
    const first = subjectOfDay(subjects, [], quarta)!;
    expect(first.name).toBe("TypeScript");
    const second = subjectOfDay(subjects, [lesson("x", { subjectId: first.id })], quarta)!;
    expect(second.id).toBe("area:academico");
  });
});

describe("guardar", () => {
  it("ignora lixo", () => {
    expect(coerceLessons([null, { id: "x" }, { ...lesson("ok"), correct: 9 }])).toEqual([]);
    expect(coerceLessons([lesson("ok")])).toHaveLength(1);
  });

  it("no limite saem primeiro as sabidas", () => {
    const list = [lesson("nova"), lesson("sabida", { lastAt: HOJE }), lesson("velha", { lastAt: HOJE, next: "2027-01-01" })];
    expect(trimLessons(list, 2).map((l) => l.id)).toEqual(["nova", "velha"]);
  });

  it("lições criadas em dois aparelhos juntam-se", () => {
    const key = "ph-licoes-v1";
    const got = mergePrefs({ [key]: [] }, { [key]: [lesson("a")] }, { [key]: [lesson("b")] });
    expect((got[key] as Lesson[]).map((l) => l.id).sort()).toEqual(["a", "b"]);
  });
});
