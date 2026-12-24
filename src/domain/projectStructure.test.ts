import { describe, expect, it } from "vitest";
import { createProject } from "./projects";
import {
  distributePhaseDueDates,
  distributeTaskDueDates,
  structurePreviewRows,
  structureTimeline,
  structureToPlan,
} from "./projectStructure";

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

  it("reparte prazos quando o projecto tem due", () => {
    const p = createProject({
      name: "Gamma",
      startsAt: "2026-01-01",
      due: "2026-01-10",
    });
    const tl = structureTimeline(p, "substituir", "2026-01-01");
    expect(tl?.end).toBe("2026-01-10");
    const phaseDues = distributePhaseDueDates(tl!, 2);
    expect(phaseDues).toEqual(["2026-01-05", "2026-01-10"]);

    const { phases, taskDrafts } = structureToPlan(
      p,
      {
        phases: [
          { title: "A", tasks: ["T1", "T2"] },
          { title: "B", tasks: ["T3"] },
        ],
      },
      "substituir",
    );
    expect(phases.map((x) => x.due)).toEqual(["2026-01-05", "2026-01-10"]);
    expect(taskDrafts.map((t) => t.due)).toEqual(["2026-01-02", "2026-01-05", "2026-01-10"]);
  });

  it("tarefas na mesma fase curta podem fechar no fim da fase", () => {
    const dues = distributeTaskDueDates("2026-01-05", "2026-01-05", 2);
    expect(dues).toEqual(["2026-01-05", "2026-01-05"]);
  });

  it("pré-visualização alinha fases e tarefas", () => {
    const p = createProject({ name: "Delta", due: "2026-02-01" });
    const rows = structurePreviewRows(
      p,
      {
        phases: [
          { title: "Fase A", tasks: ["T1"] },
          { title: "Fase B", tasks: ["T2", "T3"] },
        ],
      },
      "substituir",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]?.tasks.map((t) => t.title)).toEqual(["T1"]);
    expect(rows[1]?.tasks).toHaveLength(2);
    expect(rows[0]?.phase.due).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});