import { describe, expect, it } from "vitest";
import {
  blockFromTime,
  layoutWeekday,
  normalizeStartsAt,
  placeRoutine,
  routinePhase,
  type Routine,
  type Weekday,
} from "./routines";
import type { TaskDayBlock } from "./tasks";

function routine(partial: {
  id: string;
  title: string;
  weekday: Weekday;
  dayBlock?: TaskDayBlock;
  sortOrder?: number;
  startsAt?: string;
  timeboxMin?: number;
}): Routine {
  return {
    id: partial.id,
    entityId: "pessoal",
    title: partial.title,
    note: "",
    weekday: partial.weekday,
    timeboxMin: partial.timeboxMin ?? 0,
    startsAt: partial.startsAt ?? "",
    dayBlock: partial.dayBlock ?? "manha",
    focusToday: false,
    active: true,
    sortOrder: partial.sortOrder ?? 0,
    lastSpawnYmd: "",
    doneYmd: "",
    area: "tecnologia",
    spawn: true,
    updatedAt: "2026-10-01T00:00:00.000Z",
  };
}

describe("placeRoutine", () => {
  const list = [
    routine({ id: "a", title: "A", weekday: 0, sortOrder: 0 }),
    routine({ id: "b", title: "B", weekday: 0, sortOrder: 1 }),
    routine({ id: "c", title: "C", weekday: 0, sortOrder: 2 }),
  ];

  it("desce uma posição dentro do mesmo bloco", () => {
    const next = placeRoutine(list, "a", { weekday: 0, dayBlock: "manha", index: 1 });
    expect(next).not.toBeNull();
    const order = next!
      .filter((r) => r.weekday === 0 && r.dayBlock === "manha")
      .sort((x, y) => x.sortOrder - y.sortOrder)
      .map((r) => r.id);
    expect(order).toEqual(["b", "a", "c"]);
  });

  it("muda de dia e de bloco", () => {
    const next = placeRoutine(list, "b", { weekday: 2, dayBlock: "noite", index: 0 });
    const moved = next!.find((r) => r.id === "b");
    expect(moved?.weekday).toBe(2);
    expect(moved?.dayBlock).toBe("noite");
    expect(moved?.startsAt).toBe("18:00");
    expect(moved?.sortOrder).toBe(0);
  });

  it("não escreve se o destino é o mesmo", () => {
    expect(placeRoutine(list, "a", { weekday: 0, dayBlock: "manha", index: 0 })).toBe(list);
  });
});

describe("hora da rotina", () => {
  it("normaliza HH:mm e rejeita horas inválidas", () => {
    expect(normalizeStartsAt("8:05")).toBe("08:05");
    expect(normalizeStartsAt("18:30")).toBe("18:30");
    expect(normalizeStartsAt("24:00")).toBe("");
    expect(normalizeStartsAt("")).toBe("");
  });

  it("escolhe o bloco a partir da hora", () => {
    expect(blockFromTime("07:30")).toBe("manha");
    expect(blockFromTime("12:00")).toBe("tarde");
    expect(blockFromTime("18:00")).toBe("noite");
    expect(blockFromTime("")).toBe("");
  });
});

describe("layoutWeekday", () => {
  it("encadeia as horas pelo timebox", () => {
    const list = [
      routine({ id: "a", title: "A", weekday: 0, startsAt: "05:00", timeboxMin: 60, sortOrder: 0 }),
      routine({ id: "b", title: "B", weekday: 0, startsAt: "05:00", timeboxMin: 90, sortOrder: 1 }),
      routine({ id: "c", title: "C", weekday: 0, startsAt: "05:00", timeboxMin: 30, sortOrder: 2 }),
    ];
    const next = layoutWeekday(list, 0);
    expect(next.map((r) => r.startsAt)).toEqual(["05:00", "06:00", "07:30"]);
    expect(next.map((r) => r.dayBlock)).toEqual(["manha", "manha", "manha"]);
  });

  it("ao mudar a duração, as seguintes avançam", () => {
    const list = [
      routine({ id: "a", title: "A", weekday: 0, startsAt: "06:00", timeboxMin: 90, sortOrder: 0 }),
      routine({ id: "b", title: "B", weekday: 0, startsAt: "07:30", timeboxMin: 30, sortOrder: 1 }),
    ];
    const stretched = list.map((r) => (r.id === "a" ? { ...r, timeboxMin: 120 } : r));
    const next = layoutWeekday(stretched, 0, { fromId: "a" });
    expect(next.find((r) => r.id === "a")?.startsAt).toBe("06:00");
    expect(next.find((r) => r.id === "b")?.startsAt).toBe("08:00");
  });

  it("ao reordenar, as horas seguem a nova ordem", () => {
    const list = [
      routine({ id: "a", title: "A", weekday: 0, startsAt: "05:00", timeboxMin: 60, sortOrder: 0 }),
      routine({ id: "b", title: "B", weekday: 0, startsAt: "06:00", timeboxMin: 90, sortOrder: 1 }),
    ];
    const next = placeRoutine(list, "a", { weekday: 0, dayBlock: "manha", index: 1 });
    expect(next!.find((r) => r.id === "b")?.startsAt).toBe("05:00");
    expect(next!.find((r) => r.id === "a")?.startsAt).toBe("06:30");
  });
});

describe("routinePhase", () => {
  const ymd = "2026-10-27";
  const base = routine({ id: "a", title: "Leitura", weekday: 1, sortOrder: 0 });

  it("marca feito, agora, passou e a seguir", () => {
    const at = (hhmm: string, extra: Partial<Routine> = {}) =>
      routinePhase(
        { ...base, startsAt: "09:00", timeboxMin: 30, ...extra },
        new Date(`2026-10-27T${hhmm}:00`),
        ymd,
      );
    expect(at("08:00")).toBe("a-seguir");
    expect(at("09:10")).toBe("agora");
    expect(at("09:40")).toBe("passou");
    expect(at("12:00", { doneYmd: ymd })).toBe("feito");
    expect(routinePhase({ ...base, startsAt: "" }, new Date("2026-10-27T12:00:00"), ymd)).toBe("sem-hora");
  });
});
