import { beforeEach, describe, expect, it, vi } from "vitest";

/** Memória que simula as helpers Neon do catálogo PH. */
const mem = {
  items: /** @type {object[]} */ ([]),
  roadmaps: /** @type {Map<string, object>} */ (new Map()),
  meta: /** @type {{ listSyncedAt: string | null, itemCount: number }} */ ({
    listSyncedAt: null,
    itemCount: 0,
  }),
};

vi.mock("./db.mjs", () => ({
  countCatalogItems: async () => mem.items.length,
  listCatalogItems: async (_sql, { kind = "", q = "", limit = 48, offset = 0 } = {}) => {
    let rows = [...mem.items];
    if (kind === "roadmap" || kind === "project" || kind === "guide") {
      rows = rows.filter((i) => i.kind === kind);
    }
    const qq = String(q || "")
      .trim()
      .toLowerCase();
    if (qq) {
      rows = rows.filter(
        (i) =>
          String(i.title).toLowerCase().includes(qq) ||
          String(i.description).toLowerCase().includes(qq) ||
          String(i.id).toLowerCase().includes(qq),
      );
    }
    const take = Math.min(200, Math.max(1, Number(limit) || 48));
    const skip = Math.max(0, Number(offset) || 0);
    const slice = rows.slice(skip, skip + take + 1);
    const hasMore = slice.length > take;
    return { items: hasMore ? slice.slice(0, take) : slice, hasMore };
  },
  catalogCounts: async () => {
    const out = { roadmap: 0, project: 0, guide: 0, total: 0 };
    for (const i of mem.items) {
      if (i.kind === "roadmap" || i.kind === "project" || i.kind === "guide") {
        out[i.kind] += 1;
        out.total += 1;
      }
    }
    return out;
  },
  getCatalogMeta: async () => ({ ...mem.meta }),
  replaceCatalogItems: async (_sql, items) => {
    const seen = new Set();
    const clean = [];
    for (const raw of items) {
      if (!raw || typeof raw !== "object") continue;
      const id = String(raw.id || "").trim();
      const kind = raw.kind;
      const title = String(raw.title || "").trim();
      if (!id || !title || seen.has(id)) continue;
      if (kind !== "roadmap" && kind !== "project" && kind !== "guide") continue;
      seen.add(id);
      clean.push({
        kind,
        id,
        title,
        shortTitle: String(raw.shortTitle || title).trim(),
        description: String(raw.description || "").trim(),
        url: String(raw.url || "").trim(),
        updatedAt: raw.updatedAt ? String(raw.updatedAt) : null,
      });
    }
    mem.items = clean;
    mem.meta = {
      listSyncedAt: new Date().toISOString(),
      itemCount: clean.length,
    };
    return { itemCount: clean.length };
  },
  getCatalogRoadmap: async (_sql, slug) => mem.roadmaps.get(String(slug || "").trim()) ?? null,
  upsertCatalogRoadmap: async (_sql, detail) => {
    const slug = String(detail?.slug || "").trim();
    if (!slug) throw new Error("slug obrigatório.");
    const row = {
      slug,
      title: String(detail.title || slug).trim(),
      description: String(detail.description || "").trim(),
      url: String(detail.url || "").trim(),
      topics: Array.isArray(detail.topics) ? detail.topics : [],
      syncedAt: new Date().toISOString(),
    };
    mem.roadmaps.set(slug, row);
    return row;
  },
}));

const {
  extractRoadmapTopics,
  getCatalogPages,
  getOfficialRoadmap,
  normalizeCatalogPages,
  syncCatalogList,
  syncOfficialRoadmap,
} = await import("./roadmap-sh-catalog.mjs");

beforeEach(() => {
  mem.items = [];
  mem.roadmaps = new Map();
  mem.meta = { listSyncedAt: null, itemCount: 0 };
  vi.unstubAllGlobals();
});

describe("roadmap-sh-catalog normalize", () => {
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
    expect(items.map((i) => i.kind).sort()).toEqual(["guide", "project", "roadmap"]);
    expect(items.find((i) => i.id === "frontend")?.description).toMatch(/Learn /);
    expect(items.find((i) => i.id === "frontend")?.url).toContain("roadmap.sh");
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

describe("roadmap-sh-catalog PH store", () => {
  it("sync lista → upsert round-trip no store PH", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => [
        {
          group: "Roadmaps",
          id: "frontend",
          title: "Frontend",
          description: "Path",
          url: "/frontend",
        },
        { group: "Projects", id: "todo", title: "Todo", url: "/projects/todo" },
      ],
    }));
    vi.stubGlobal("fetch", fetchMock);

    const sync = await syncCatalogList(null);
    expect(sync.ok).toBe(true);
    if (!sync.ok) return;
    expect(sync.itemCount).toBe(2);
    expect(sync.counts).toMatchObject({ roadmap: 1, project: 1, total: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const read = await getCatalogPages(null, { bootstrap: false });
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.source).toBe("ph");
    expect(read.bootstrapped).toBe(false);
    expect(read.items.map((i) => i.id).sort()).toEqual(["frontend", "todo"]);
    expect(read.syncedAt).toBeTruthy();
  });

  it("GET lista sem rede quando Neon já tem dados", async () => {
    mem.items = [
      {
        kind: "roadmap",
        id: "backend",
        title: "Backend",
        shortTitle: "BE",
        description: "API",
        url: "https://roadmap.sh/backend",
        updatedAt: null,
      },
    ];
    mem.meta = { listSyncedAt: "2026-12-01T10:00:00.000Z", itemCount: 1 };

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const read = await getCatalogPages(null, { bootstrap: true, kind: "roadmap" });
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.source).toBe("ph");
    expect(read.bootstrapped).toBe(false);
    expect(read.items).toHaveLength(1);
    expect(read.items[0].id).toBe("backend");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sync roadmap → tópicos persistidos e GET lê só PH", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        title: "Frontend",
        description: "FE path",
        nodes: [
          { id: "h", type: "topic", data: { label: "HTML" } },
          { id: "c", type: "topic", data: { label: "CSS" } },
        ],
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const sync = await syncOfficialRoadmap(null, "frontend");
    expect(sync.ok).toBe(true);
    if (!sync.ok) return;
    expect(sync.roadmap.topics).toHaveLength(2);

    fetchMock.mockClear();
    const read = await getOfficialRoadmap(null, "frontend", { bootstrap: true });
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.source).toBe("ph");
    expect(read.bootstrapped).toBe(false);
    expect(read.roadmap.topics.map((t) => t.label)).toEqual(["HTML", "CSS"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("GET detalhe faz bootstrap só se em falta no PH", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        title: "DevOps",
        description: "",
        nodes: [{ id: "1", type: "topic", data: { label: "Linux" } }],
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const first = await getOfficialRoadmap(null, "devops", { bootstrap: true });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.bootstrapped).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockClear();
    const second = await getOfficialRoadmap(null, "devops", { bootstrap: true });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.bootstrapped).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
