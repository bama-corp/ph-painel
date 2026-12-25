import { describe, expect, it } from "vitest";
import { createTask, type Task } from "./tasks";
import { addDays, dayGroups, dayPriority, relativeDue } from "./tasksDay";

const HOJE = "2026-12-23"; // quarta-feira

function task(id: string, patch: Partial<Task> = {}): Task {
  return { ...createTask({ entityId: "pessoal", title: id }), id, status: "para_fazer", ...patch };
}

describe("relativeDue", () => {
  it("diz o prazo por palavras", () => {
    expect(relativeDue("2026-12-11", HOJE)).toBe("há 12 dias");
    expect(relativeDue("2026-12-22", HOJE)).toBe("ontem");
    expect(relativeDue(HOJE, HOJE)).toBe("hoje");
    expect(relativeDue("2026-12-24", HOJE)).toBe("amanhã");
    expect(relativeDue("2026-12-25", HOJE)).toBe("sexta");
    expect(relativeDue("2027-01-03", HOJE)).toBe("3 jan 2027");
  });

  it("não inventa texto sem prazo", () => {
    expect(relativeDue("", HOJE)).toBe("");
    expect(relativeDue("2026", HOJE)).toBe("");
  });
});

describe("addDays", () => {
  it("atravessa o fim do ano", () => {
    expect(addDays("2026-12-30", 7)).toBe("2027-01-06");
  });
});

describe("dayGroups", () => {
  const tasks = [
    task("velha", { due: "2026-12-01" }),
    task("ontem", { due: "2026-12-22", status: "inbox" }),
    task("hoje", { due: HOJE }),
    task("em7", { due: "2026-12-30" }),
    task("em8", { due: "2026-12-31" }),
    task("caixa", { status: "inbox" }),
    task("solta"),
    task("feita", { due: "2026-12-01", status: "feita" }),
    task("foco", { due: "2026-12-01", focusToday: true }),
    task("rotina-ontem", { due: "2026-12-22", routineId: "r1" }),
  ];

  it("põe cada tarefa aberta num só grupo", () => {
    const g = dayGroups(tasks, HOJE, "foco");
    const ids = (list: Task[]) => list.map((t) => t.id);
    expect(ids(g.overdue)).toEqual(["velha", "ontem"]);
    expect(ids(g.overdue)).not.toContain("rotina-ontem");
    expect(ids(g.today)).toEqual(["hoje"]);
    expect(ids(g.next)).toEqual(["em7"]);
    expect(ids(g.inbox)).toEqual(["caixa"]);
    expect(ids(g.later)).toEqual(["em8", "solta"]);
  });

  it("uma segunda prioridade não desaparece: fica em Hoje", () => {
    const g = dayGroups([task("a", { focusToday: true }), task("b", { focusToday: true })], HOJE, "a");
    expect(g.today.map((t) => t.id)).toEqual(["b"]);
  });
});

describe("dayPriority", () => {
  it("ignora as feitas e escolhe a de maior impacto", () => {
    expect(dayPriority([task("x", { focusToday: true, status: "feita" })], HOJE)).toBeNull();
    const p = dayPriority(
      [task("a", { focusToday: true }), task("b", { focusToday: true, quadrant: "fazer" })],
      HOJE,
    );
    expect(p?.id).toBe("b");
  });
});
