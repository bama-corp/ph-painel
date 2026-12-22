import { describe, expect, it } from "vitest";
import { applyLifeRoutineSeed, LIFE_ROUTINE_SLOTS } from "./lifeRoutine";
import { WEEKDAY_AREA_FOCUS } from "./tasks";
import { capacityMin } from "./tasksJarvis";

describe("rotina quatro eixos", () => {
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

  it("sem ensaios do BT", () => {
    expect(LIFE_ROUTINE_SLOTS.some((s) => /BT/i.test(s.title))).toBe(false);
  });

  it("quarta não tem negócios, inglês nem IA", () => {
    const qua = LIFE_ROUTINE_SLOTS.filter((s) => s.weekday === 2 && s.spawn !== false);
    expect(qua.every((s) => s.area === "academico" || s.area === "profissional")).toBe(true);
  });

  it("15 h de aprendizagem: TCC 5 + inglês 4 + finanças 3 + IA 3", () => {
    const work = LIFE_ROUTINE_SLOTS.filter((s) => s.spawn !== false);
    const hours = (area: string, extra?: (s: (typeof work)[number]) => boolean) =>
      work
        .filter((s) => s.area === area && (extra ? extra(s) : true))
        .reduce((n, s) => n + s.timeboxMin, 0) / 60;
    expect(hours("ingles")).toBe(4);
    expect(hours("financas")).toBe(3);
    expect(hours("ia")).toBe(3);
    expect(hours("academico", (s) => !/isptec/i.test(s.title))).toBe(6.5);
    expect(hours("academico", (s) => !/isptec/i.test(s.title) && s.weekday !== 2)).toBe(5);
  });

  it("cada dia termina em Dormir", () => {
    for (let d = 0; d <= 6; d++) {
      const day = LIFE_ROUTINE_SLOTS.filter((s) => s.weekday === d);
      expect(day[day.length - 1]?.title, `weekday ${d}`).toBe("Dormir");
      expect(day[day.length - 1]?.spawn).toBe(false);
    }
  });

  it("applyLifeRoutineSeed remove linhas lr-tcc90 obsoletas", () => {
    const ghost = {
      id: "lr-tcc90-seg-ghost",
      entityId: "pessoal" as const,
      title: "Ghost",
      note: "",
      weekday: 0 as const,
      startsAt: "03:00",
      timeboxMin: 15,
      dayBlock: "manha" as const,
      focusToday: false,
      active: true,
      sortOrder: 0,
      lastSpawnYmd: "",
      doneYmd: "",
      area: "pessoal" as const,
      spawn: true,
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const next = applyLifeRoutineSeed([ghost]);
    expect(next.some((r) => r.id === ghost.id)).toBe(false);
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
      spawn: true,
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
