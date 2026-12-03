import { describe, expect, it } from "vitest";
import { coerceCatalogItem, coerceCatalogItems } from "./roadmapShCatalog";

describe("roadmapShCatalog", () => {
  it("coerce item e lista", () => {
    expect(coerceCatalogItem(null)).toBeNull();
    expect(coerceCatalogItem({ kind: "course", id: "x", title: "X" })).toBeNull();

    const item = coerceCatalogItem({
      kind: "roadmap",
      id: "frontend",
      title: "Frontend",
      shortTitle: "FE",
      description: "Path",
      url: "https://roadmap.sh/frontend",
    });
    expect(item).toMatchObject({
      kind: "roadmap",
      id: "frontend",
      title: "Frontend",
      shortTitle: "FE",
    });

    const list = coerceCatalogItems([
      item,
      { kind: "project", id: "todo", title: "Todo App" },
      { kind: "guide", id: "git", title: "Git" },
      { kind: "bad" },
    ]);
    expect(list).toHaveLength(3);
  });
});
