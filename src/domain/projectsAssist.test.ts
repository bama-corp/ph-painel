import { describe, expect, it } from "vitest";
import { interpretProjectsChat } from "./projectsAssist";
import type { Project } from "./projects";

describe("projectsAssist", () => {
  it("responde briefing", () => {
    const r = interpretProjectsChat("briefing", [], []);
    expect(r.type).toBe("info");
    if (r.type === "info") expect(r.text).toContain("##");
  });

  it("propõe novo projecto", () => {
    const r = interpretProjectsChat("adiciona projecto Site novo", [], []);
    expect(r.type).toBe("fresh");
    if (r.type === "fresh") expect(r.proposal.action.type).toBe("add");
  });

  it("fecha projecto por nome", () => {
    const projects: Project[] = [
      {
        id: "p1",
        name: "Alpha",
        status: "activo",
        entityId: "pessoal",
        phases: [],
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
      } as Project,
    ];
    const r = interpretProjectsChat("conclui Alpha", projects, []);
    expect(r.type).toBe("fresh");
    if (r.type === "fresh") expect(r.proposal.action.type).toBe("setStatus");
  });
});