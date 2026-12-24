import { describe, expect, it } from "vitest";
import { createPhase, createProject } from "./projects";
import { projectProgressBundle } from "./projectProgress";
import { createTask } from "./tasks";

describe("projectProgressBundle", () => {
  it("sem tarefas nem fases o global é indisponível", () => {
    const p = createProject({ name: "Vazio" });
    const b = projectProgressBundle(p, []);
    expect(b.methodology).toBe("indisponivel");
    expect(b.global.pct).toBeNull();
  });

  it("com fases o global segue fases", () => {
    const p = createProject({
      name: "Fases",
      phases: [createPhase("A", "", true), createPhase("B")],
    });
    const b = projectProgressBundle(p, []);
    expect(b.methodology).toBe("fases");
    expect(b.global.pct).toBe(50);
  });

  it("só tarefas usa progresso de tarefas", () => {
    const p = createProject({ name: "T" });
    const tasks = [
      createTask({ title: "a", entityId: "pessoal", projectId: p.id, status: "feita" }),
      createTask({ title: "b", entityId: "pessoal", projectId: p.id, status: "para_fazer" }),
    ];
    const b = projectProgressBundle(p, tasks);
    expect(b.methodology).toBe("tarefas");
    expect(b.global.pct).toBe(50);
  });
});