import { describe, expect, it } from "vitest";
import { validateProjectInput } from "./db.mjs";
import { normalizeProjectPhases, normalizeProjectPlan, phaseProgressPct } from "./projectSchema.mjs";

describe("projectSchema (servidor)", () => {
  it("validateProjectInput guarda plan e campos v2", () => {
    const r = validateProjectInput({
      id: "p-x",
      name: "Alpha",
      priority: 2,
      startsAt: "2026-01-01",
      category: "TCC",
      plan: { objective: "Meta", finance: { budgetInitial: 1000 } },
      phases: [{ title: "F1", done: true, weight: 60 }, { title: "F2", state: "em_curso" }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project.priority).toBe(2);
    expect(r.project.plan.objective).toBe("Meta");
    expect(r.project.plan.finance.budgetInitial).toBe(1000);
    expect(r.project.phases[0].state).toBe("concluida");
    expect(r.project.version).toBe(2);
  });

  it("normalizeProjectPhases alinha com o cliente", () => {
    const phases = normalizeProjectPhases([{ title: "M", done: false }]);
    expect(phases[0].state).toBe("planeada");
    expect(phaseProgressPct(phases)).toBe(0);
  });

  it("plan vazio é objecto limpo", () => {
    expect(normalizeProjectPlan(null)).toEqual({});
  });
});