/** Catálogo roadmap.sh (cliente) — metadados normalizados. */

export type CatalogKind = "roadmap" | "project" | "guide";

export type CatalogItem = {
  kind: CatalogKind;
  id: string;
  title: string;
  shortTitle: string;
  description: string;
  url: string;
  updatedAt: string | null;
};

export type CatalogCounts = {
  roadmap: number;
  project: number;
  guide: number;
  total: number;
};

export type RoadmapTopic = {
  id: string;
  label: string;
  type: string;
};

export type OfficialRoadmapDetail = {
  slug: string;
  title: string;
  description: string;
  url: string;
  topics: RoadmapTopic[];
};

export const CATALOG_KIND_LABEL: Record<CatalogKind, string> = {
  roadmap: "Roadmaps",
  project: "Projects",
  guide: "Guides",
};

export function coerceCatalogItem(raw: unknown): CatalogItem | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const kind = o.kind;
  if (kind !== "roadmap" && kind !== "project" && kind !== "guide") return null;
  const id = String(o.id ?? "").trim();
  const title = String(o.title ?? "").trim();
  if (!id || !title) return null;
  return {
    kind,
    id,
    title,
    shortTitle: String(o.shortTitle || title).trim(),
    description: String(o.description ?? "").trim(),
    url: String(o.url ?? "").trim(),
    updatedAt: o.updatedAt ? String(o.updatedAt) : null,
  };
}

export function coerceCatalogItems(raw: unknown): CatalogItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(coerceCatalogItem).filter((x): x is CatalogItem => Boolean(x));
}
