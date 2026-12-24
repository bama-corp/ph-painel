import { describe, expect, it } from "vitest";
import {
  migrateProjectRecord,
  normalizePhasesV2,
  normalizeProjectPlan,
  normalizePriority,
  syncPhaseFields,
} from "./projectPlan";

describe("projectPlan", () => {
  it("prioridade só entre 1 e 5", () => {
    expect(normalizePriority(3)).toBe(3);
    expect(normalizePriority(9)).toBeNull();
    expect(normalizePriority("")).toBeNull();
  });

  it("fase antiga done passa a state concluida", () => {
    const phases = normalizePhasesV2([{ id: "a", title: "MVP", done: true }]);
    expect(phases[0]?.state).toBe("concluida");
    expect(phases[0]?.done).toBe(true);
  });

  it("marcar done actualiza state", () => {
    const ph = syncPhaseFields({ id: "a", title: "X", due: "", done: true });
    expect(ph.state).toBe("concluida");
  });

  it("checkbox com state planeada respeita done true", () => {
    const phases = normalizePhasesV2([
      { id: "a", title: "F1", done: false, state: "planeada" },
    ]);
    const toggled = normalizePhasesV2([{ ...phases[0], done: true }]);
    expect(toggled[0]?.done).toBe(true);
    expect(toggled[0]?.state).toBe("concluida");
  });

  it("migra registo v1 com nota para plan.objective", () => {
    const m = migrateProjectRecord({
      id: "p1",
      name: "TCC",
      note: "Entregar até Junho",
      phases: [],
      plan: {},
    });
    expect(m.version).toBe(2);
    expect(m.plan.objective).toBe("Entregar até Junho");
  });

  it("corta listas longas no plan", () => {
    const plan = normalizeProjectPlan({
      risks: Array.from({ length: 40 }, (_, i) => ({ title: `R${i}` })),
    });
    expect(plan.risks?.length).toBe(30);
  });
});