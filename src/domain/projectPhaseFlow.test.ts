import { describe, expect, it } from "vitest";
import { createProject } from "./projects";
import {
  followPhaseFromTasks,
  phaseActionBlock,
  phaseLockReason,
  syncProjectPhasesFromTasks,
} from "./projectPhaseFlow";
import { createTask } from "./tasks";

function projectWithPhases() {
  return createProject({
    name: "TCC",
    phases: [
      { id: "f1", title: "Descoberta", due: "", done: false },
      { id: "f2", title: "Construção", due: "", done: false },
    ],
  });
}

describe("projectPhaseFlow", () => {
  it("fecha a fase quando todas as tarefas estão feitas", () => {
    const p = projectWithPhases();
    const tasks = [
      createTask({ title: "A", entityId: "pessoal", projectId: p.id, phaseId: "f1", status: "feita" }),
      createTask({ title: "B", entityId: "pessoal", projectId: p.id, phaseId: "f1", status: "feita" }),
      createTask({ title: "C", entityId: "pessoal", projectId: p.id, phaseId: "f2", status: "para_fazer" }),
    ];
    const phases = syncProjectPhasesFromTasks(p, tasks);
    expect(phases[0]?.done).toBe(true);
    expect(phases[0]?.state).toBe("concluida");
    expect(phases[1]?.done).toBe(false);
  });

  it("reabre a fase se uma tarefa volta atrás", () => {
    const closed = followPhaseFromTasks(
      { id: "f1", title: "Descoberta", due: "", done: true, state: "concluida" },
      [createTask({ title: "A", entityId: "pessoal", status: "para_fazer" })],
    );
    expect(closed.done).toBe(false);
    expect(closed.state).toBe("planeada");
  });

  it("fase sem tarefas mantém o visto manual", () => {
    const kept = followPhaseFromTasks(
      { id: "f1", title: "Marco", due: "", done: true, state: "concluida" },
      [],
    );
    expect(kept.done).toBe(true);
  });

  it("não deixa fazer a fase seguinte sem a anterior", () => {
    const p = projectWithPhases();
    const open = createTask({
      title: "Ainda aberta",
      entityId: "pessoal",
      projectId: p.id,
      phaseId: "f1",
      status: "para_fazer",
    });
    const next = createTask({
      title: "Seguinte",
      entityId: "pessoal",
      projectId: p.id,
      phaseId: "f2",
      status: "para_fazer",
    });
    expect(phaseLockReason(next, [p], [open, next])).toMatch(/Descoberta/);
    expect(phaseActionBlock(next, "feita", [p], [open, next])).toMatch(/Descoberta/);
    expect(phaseActionBlock(next, "para_fazer", [p], [open, next])).toBeNull();
  });

  it("liberta a fase seguinte quando a anterior fecha", () => {
    const p = projectWithPhases();
    const done = createTask({
      title: "Feita",
      entityId: "pessoal",
      projectId: p.id,
      phaseId: "f1",
      status: "feita",
    });
    const next = createTask({
      title: "Seguinte",
      entityId: "pessoal",
      projectId: p.id,
      phaseId: "f2",
      status: "para_fazer",
    });
    expect(phaseLockReason(next, [p], [done, next])).toBeNull();
    expect(phaseActionBlock(next, "feita", [p], [done, next])).toBeNull();
  });
});
