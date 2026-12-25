import { describe, expect, it } from "vitest";
import {
  lastClosedRoutineDay,
  routineDoneFromTasks,
  routineIdleLabel,
  routineTaskSpent,
  withoutSpentRoutineTasks,
} from "./routineDayTasks";

const SEXTA = "2026-12-25"; // sexta

describe("tarefas do dia da rotina", () => {
  it("só valem no próprio dia", () => {
    expect(routineTaskSpent({ routineId: "r1", due: "2026-12-24" }, SEXTA)).toBe(true);
    expect(routineTaskSpent({ routineId: "r1", due: SEXTA }, SEXTA)).toBe(false);
    expect(routineTaskSpent({ routineId: "", due: "2026-12-24" }, SEXTA)).toBe(false);
    expect(routineTaskSpent({ due: "2026-12-24" }, SEXTA)).toBe(false);
  });

  it("tira da lista as que já passaram", () => {
    const kept = withoutSpentRoutineTasks(
      [
        { routineId: "r1", due: "2026-12-24", title: "rotina de ontem" },
        { routineId: "r1", due: SEXTA, title: "rotina de hoje" },
        { routineId: "", due: "2026-12-20", title: "tarefa normal" },
      ],
      SEXTA,
    );
    expect(kept.map((t) => t.title)).toEqual(["rotina de hoje", "tarefa normal"]);
  });
});

describe("registo de falha", () => {
  it("o dia de hoje ainda não fecha a ocorrência", () => {
    expect(lastClosedRoutineDay(4, SEXTA)).toBe("2026-12-18");
    expect(lastClosedRoutineDay(3, SEXTA)).toBe("2026-12-24");
  });

  it("diz há quantos dias não se faz, sem castigar o dia que ainda corre", () => {
    const sexta = { weekday: 4 as const, doneYmd: "2026-12-18", lastSpawnYmd: SEXTA };
    expect(routineIdleLabel(sexta, SEXTA)).toBe("");
    expect(routineIdleLabel({ ...sexta, doneYmd: SEXTA }, SEXTA)).toBe("");
    expect(routineIdleLabel({ weekday: 4, doneYmd: "2026-12-11", lastSpawnYmd: "2026-12-18" }, SEXTA)).toBe(
      "não se faz há 14 dias",
    );
    expect(routineIdleLabel({ weekday: 3, doneYmd: "", lastSpawnYmd: "2026-12-24" }, SEXTA)).toBe(
      "não se faz há 1 dia",
    );
  });

  it("aproveita a tarefa feita antes de a retirar", () => {
    expect(
      routineDoneFromTasks("r1", "", [{ routineId: "r1", due: "2026-12-24", status: "feita" }], SEXTA),
    ).toBe("2026-12-24");
    expect(
      routineDoneFromTasks("r1", "2026-12-18", [{ routineId: "r1", due: "2026-12-24", status: "para_fazer" }], SEXTA),
    ).toBe("2026-12-18");
  });
});
