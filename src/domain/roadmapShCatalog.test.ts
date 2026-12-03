import { describe, expect, it } from "vitest";
import { coerceCatalogItem, coerceCatalogItems } from "./roadmapShCatalog";
import {
  extractRoadmapTopics,
  normalizeCatalogPages,
} from "../../server/roadmap-sh-catalog.mjs";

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

  it("normalize pages.json → kinds PH", () => {
    const items = normalizeCatalogPages([
      {
        group: "Roadmaps",
        id: "frontend",
        title: "Frontend",
        description: "Learn @currentYear@",
        url: "/frontend",
      },
      { group: "Projects", id: "todo-app", title: "Todo App", url: "/projects/todo-app" },
      { group: "Guides", id: "git-guide", shortTitle: "Git", title: "Git Guide" },
      { group: "Courses", id: "course-x", title: "Skip" },
      { group: "Roadmaps", id: "", title: "Bad" },
    ]);
    expect(items).toHaveLength(3);
    expect(items.map((i: { kind: string }) => i.kind).sort()).toEqual([
      "guide",
      "project",
      "roadmap",
    ]);
    expect(items.find((i: { id: string }) => i.id === "frontend")?.description).toMatch(/Learn /);
    expect(items.find((i: { id: string }) => i.id === "frontend")?.url).toContain("roadmap.sh");
  });

  it("extract topics do JSON oficial", () => {
    const topics = extractRoadmapTopics({
      nodes: [
        { id: "1", type: "topic", data: { label: "HTML" } },
        { id: "2", type: "subtopic", data: { label: "Forms" } },
        { id: "3", type: "paragraph", data: { label: "ignore" } },
        { type: "topic", data: { title: "CSS" } },
      ],
    });
    expect(topics).toHaveLength(3);
    expect(topics[0]).toMatchObject({ id: "1", label: "HTML", type: "topic" });
  });
});
