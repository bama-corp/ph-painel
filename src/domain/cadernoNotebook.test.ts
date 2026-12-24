import { describe, expect, it } from "vitest";
import {
  cadernoPlaceFromPath,
  filterNotebookNotes,
  normalizeNotebookEntry,
  pageRefFromLocation,
} from "./cadernoNotebook";

describe("cadernoNotebook", () => {
  it("infere módulo a partir da rota", () => {
    expect(cadernoPlaceFromPath("/tarefas/rotina")).toEqual({
      module: "tarefas",
      topicId: "rotina",
    });
    expect(cadernoPlaceFromPath("/projectos/p-1")).toEqual({
      module: "projectos",
      topicId: "plano",
    });
    expect(cadernoPlaceFromPath("/caderno")).toEqual({
      module: "geral",
      topicId: "glossario",
    });
  });

  it("referência de projecto", () => {
    const r = pageRefFromLocation({
      pathname: "/projectos/p-abc",
      search: "",
      projectName: "Site PH",
    });
    expect(r.kind).toBe("project");
    expect(r.label).toBe("Site PH");
  });

  it("filtra notas por módulo", () => {
    const notes = [
      normalizeNotebookEntry({
        id: "1",
        at: "2026-01-01",
        title: "A",
        body: "",
        module: "tarefas",
        topicId: "minhas",
      }),
      normalizeNotebookEntry({
        id: "2",
        at: "2026-01-01",
        title: "B",
        body: "",
        module: "financas",
        topicId: "eu",
      }),
    ];
    expect(filterNotebookNotes(notes, { module: "tarefas", topicId: "all" })).toHaveLength(1);
  });
});