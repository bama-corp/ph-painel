import { describe, expect, it } from "vitest";
import {
  activeProjectCount,
  entityFromProjectsPath,
  isProjectsNavSegment,
  projectsPathFor,
  type Project,
} from "./projects";

function p(partial: Partial<Project> & Pick<Project, "id" | "name" | "entityId">): Project {
  return {
    note: "",
    status: "activo",
    due: "",
    skillId: "",
    phases: [],
    catalogSlug: "",
    updatedAt: "2026-12-01T00:00:00.000Z",
    version: 2,
    category: "",
    priority: null,
    startsAt: "",
    plan: {},
    ...partial,
  };
}

describe("projects nav", () => {
  it("path ↔ entidade", () => {
    expect(entityFromProjectsPath(undefined)).toBe("all");
    expect(entityFromProjectsPath("minhas")).toBe("pessoal");
    expect(entityFromProjectsPath("pds")).toBe("cw");
    expect(entityFromProjectsPath("plural")).toBe("rove");
    expect(entityFromProjectsPath("p-abc")).toBeNull();

    expect(projectsPathFor("all")).toBe("/projectos");
    expect(projectsPathFor("pessoal")).toBe("/projectos/minhas");
    expect(projectsPathFor("cw")).toBe("/projectos/pds");
  });

  it("segmentos de menu vs detalhe", () => {
    expect(isProjectsNavSegment(undefined)).toBe(true);
    expect(isProjectsNavSegment("minhas")).toBe(true);
    expect(isProjectsNavSegment("ph")).toBe(true);
    expect(isProjectsNavSegment("p-xyz")).toBe(false);
  });

  it("contagem de activos por âmbito", () => {
    const projects = [
      p({ id: "1", name: "A", entityId: "pessoal" }),
      p({ id: "2", name: "B", entityId: "cw", status: "parado" }),
      p({ id: "3", name: "C", entityId: "cw" }),
    ];
    expect(activeProjectCount(projects, "all")).toBe(2);
    expect(activeProjectCount(projects, "pessoal")).toBe(1);
    expect(activeProjectCount(projects, "cw")).toBe(1);
  });
});
