import { describe, expect, it } from "vitest";
import { createProject } from "./projects";
import { structureToPlan } from "./projectStructure";

describe("structureToPlan", () => {
  it("liga tarefas às fases com phaseId", () => {
    const p = createProject({ name: "Alpha" });
    const { phases, taskDrafts } = structureToPlan(
      p,
      {
        phases: [
          { title: "Fase A", tasks: ["Tarefa 1", "Tarefa 2"] },
          { title: "Fase B", tasks: ["Tarefa 3"] },
        ],
      },
      "substituir",
    );
    expect(phases).toHaveLength(2);
    expect(taskDrafts).toHaveLength(3);
    expect(taskDrafts.every((t) => t.projectId === p.id && t.phaseId)).toBe(true);
    expect(new Set(taskDrafts.map((t) => t.phaseId)).size).toBe(2);
  });

  it("acrescentar mantém fases antigas", () => {
    const p = createProject({
      name: "Beta",
      phases: [{ id: "old", title: "Velha", due: "", done: false }],
    });
    const { phases } = structureToPlan(
      p,
      { phases: [{ title: "Nova", tasks: ["X"] }] },
      "acrescentar",
    );
    expect(phases).toHaveLength(2);
    expect(phases[0]?.id).toBe("old");
  });
});