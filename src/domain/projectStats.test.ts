import { describe, expect, it } from "vitest";
import { createProject } from "./projects";
import { projectStats } from "./projectStats";
import { createTask } from "./tasks";

describe("projectStats", () => {
  it("calcula progresso e atrasos", () => {
    const p = createProject({ name: "Alpha", due: "2020-01-01" });
    const tasks = [
      createTask({
        title: "A",
        entityId: "pessoal",
        projectId: p.id,
        status: "feita",
      }),
      createTask({
        title: "B",
        entityId: "pessoal",
        projectId: p.id,
        status: "para_fazer",
        due: "2020-01-01",
      }),
      createTask({
        title: "Outro",
        entityId: "pessoal",
        projectId: "outro",
        status: "feita",
      }),
    ];
    const s = projectStats(p, tasks);
    expect(s.total).toBe(2);
    expect(s.done).toBe(1);
    expect(s.open).toBe(1);
    expect(s.progressPct).toBe(50);
    expect(s.overdueTasks).toBe(1);
    expect(s.projectOverdue).toBe(true);
  });
});
