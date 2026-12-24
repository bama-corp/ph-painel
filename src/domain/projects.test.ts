import { describe, expect, it } from "vitest";
import {
  coerceProject,
  createPhase,
  createProject,
  draftProjectFromCatalogItem,
  mergeProjects,
  phasesProgress,
  type Project,
} from "./projects";

function sample(over: Partial<Project> = {}): Project {
  return {
    id: "p-1",
    name: "Casa",
    note: "",
    status: "activo",
    due: "",
    entityId: "pessoal",
    skillId: "",
    phases: [],
    catalogSlug: "",
    updatedAt: "2026-10-27T10:00:00.000Z",
    version: 2,
    category: "",
    priority: null,
    startsAt: "",
    plan: {},
    ...over,
  };
}

describe("projectos", () => {
  it("aceita o registo e ignora nome vazio", () => {
    expect(coerceProject({ id: "p-1", name: "  Casa  ", status: "parado", entity_id: "ph" })?.name).toBe(
      "Casa",
    );
    expect(coerceProject({ id: "p-1", name: "  Casa  ", status: "parado", entity_id: "ph" })?.status).toBe(
      "parado",
    );
    expect(coerceProject({ id: "p-1", name: "  Casa  ", status: "parado", entity_id: "ph" })?.entityId).toBe(
      "ph",
    );
    expect(coerceProject({ id: "p-1", name: "   " })).toBeNull();
    expect(coerceProject({ id: "p-1", name: "Casa", status: "outro" })?.status).toBe("activo");
  });

  it("fica com a versão mais recente", () => {
    const older = sample({ name: "Casa", updatedAt: "2026-10-27T09:00:00.000Z" });
    const newer = sample({ name: "Casa nova", updatedAt: "2026-10-27T12:00:00.000Z" });
    expect(mergeProjects([newer], [older])[0]?.name).toBe("Casa nova");
    expect(mergeProjects([older], [newer])[0]?.name).toBe("Casa nova");
  });

  it("skillId / fases / draft Biblioteca", () => {
    const c = coerceProject({
      id: "p-2",
      name: "App",
      skill_id: "sk-1",
      catalog_slug: "todo-app",
      phases: [{ id: "1", title: "MVP", done: true }, { title: "Polish", done: false }],
    });
    expect(c?.skillId).toBe("sk-1");
    expect(c?.catalogSlug).toBe("todo-app");
    expect(c?.phases).toHaveLength(2);
    expect(phasesProgress(c!.phases).pct).toBe(50);

    const draft = draftProjectFromCatalogItem({
      id: "portfolio",
      title: "Portfolio",
      description: "Build one",
      url: "https://roadmap.sh/projects/portfolio",
    });
    expect(draft.catalogSlug).toBe("portfolio");
    expect(draft.phases.length).toBe(3);
    expect(createPhase("X").title).toBe("X");
  });

  it("coerce migra registo antigo para v2", () => {
    const c = coerceProject({ id: "old", name: "Legado", note: "Obj", phases: [{ title: "F", done: true }] });
    expect(c?.version).toBe(2);
    expect(c?.plan.objective).toBe("Obj");
    expect(c?.phases[0]?.state).toBe("concluida");
  });

  it("createProject inclui schema v2", () => {
    const p = createProject({ name: "N" });
    expect(p.version).toBe(2);
    expect(p.plan).toEqual({});
  });
});
