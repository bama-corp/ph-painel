import { describe, expect, it } from "vitest";
import { applyLifeRoutineSeed, LIFE_ROUTINE_SLOTS } from "./lifeRoutine";
import { WEEKDAY_AREA_FOCUS } from "./tasks";
import { capacityMin } from "./tasksJarvis";

describe("rotina 90 dias TCC", () => {
  it("há exactamente 1 prioridade «Hoje» por dia da semana", () => {
    for (let d = 0; d <= 6; d++) {
      const n = LIFE_ROUTINE_SLOTS.filter((s) => s.weekday === d && s.focusToday).length;
      expect(n, `weekday ${d}`).toBe(1);
    }
  });

  it("ids estáveis e únicos", () => {
    const ids = LIFE_ROUTINE_SLOTS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.startsWith("lr-tcc90-"))).toBe(true);
  });

  it("quarta não tem negócios nem tecnologia extra", () => {
    const qua = LIFE_ROUTINE_SLOTS.filter((s) => s.weekday === 2);
    expect(qua.every((s) => s.area === "academico" || s.area === "espiritualidade")).toBe(true);
  });

  it("applyLifeRoutineSeed é idempotente e preserva rotinas alheias", () => {
    const extra = {
      id: "custom-1",
      entityId: "pessoal" as const,
      title: "Minha",
      note: "",
      weekday: 0 as const,
      startsAt: "09:00",
      timeboxMin: 30,
      dayBlock: "manha" as const,
      focusToday: false,
      active: true,
      sortOrder: 0,
      lastSpawnYmd: "",
      doneYmd: "",
      area: "" as const,
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const once = applyLifeRoutineSeed([extra]);
    const twice = applyLifeRoutineSeed(once);
    expect(twice.filter((r) => r.id === "custom-1")).toHaveLength(1);
    expect(twice.filter((r) => r.id.startsWith("lr-tcc90-")).length).toBe(LIFE_ROUTINE_SLOTS.length);
    expect(twice.length).toBe(once.length);
  });

  it("capacidade 5h30 = 330 min", () => {
    expect(capacityMin("5h30")).toBe(330);
    expect(capacityMin(WEEKDAY_AREA_FOCUS[0].hours)).toBe(330);
    expect(WEEKDAY_AREA_FOCUS[0].primary).toBe("academico");
    expect(WEEKDAY_AREA_FOCUS[6].primary).toBe("revisao");
  });
});
