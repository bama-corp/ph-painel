import {
  coerceCatalogItems,
  type CatalogCounts,
  type CatalogItem,
  type CatalogKind,
  type OfficialRoadmapDetail,
  type RoadmapTopic,
} from "./roadmapShCatalog";

const API_BASE = (import.meta.env.VITE_PH_API_URL as string | undefined)?.replace(/\/$/, "") || "";

const PAGE_SIZE = 48;

function catalogUrl(path = "", query?: Record<string, string>) {
  const base = `${API_BASE}/api/experiencia/catalog${path ? `/${encodeURIComponent(path)}` : ""}`;
  if (!query) return base;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v) qs.set(k, v);
  }
  const s = qs.toString();
  return s ? `${base}?${s}` : base;
}

export async function fetchExperienciaCatalog(opts?: {
  kind?: CatalogKind | "";
  q?: string;
  limit?: number;
  offset?: number;
}): Promise<
  | {
      ok: true;
      items: CatalogItem[];
      counts: CatalogCounts;
      source?: string;
      syncedAt?: string | null;
      bootstrapped?: boolean;
      hasMore: boolean;
      limit: number;
      offset: number;
    }
  | { ok: false; reason: string }
> {
  try {
    const limit = opts?.limit ?? PAGE_SIZE;
    const offset = opts?.offset ?? 0;
    const res = await fetch(
      catalogUrl("", {
        kind: opts?.kind || "",
        q: opts?.q || "",
        limit: String(limit),
        offset: String(offset),
      }),
      { credentials: "include" },
    );
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      items?: unknown;
      counts?: CatalogCounts;
      source?: string;
      syncedAt?: string | null;
      bootstrapped?: boolean;
      hasMore?: boolean;
      limit?: number;
      offset?: number;
    };
    if (!res.ok) return { ok: false, reason: body.error || `HTTP ${res.status}` };
    return {
      ok: true,
      items: coerceCatalogItems(body.items),
      counts: body.counts || { roadmap: 0, project: 0, guide: 0, total: 0 },
      source: body.source,
      syncedAt: body.syncedAt ?? null,
      bootstrapped: body.bootstrapped,
      hasMore: Boolean(body.hasMore),
      limit: Number(body.limit) || limit,
      offset: Number(body.offset) || offset,
    };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Falha de rede" };
  }
}

export async function syncExperienciaCatalog(opts?: {
  slugs?: string[];
}): Promise<
  | {
      ok: true;
      itemCount: number;
      counts: CatalogCounts;
      syncedAt: string | null;
    }
  | { ok: false; reason: string }
> {
  try {
    const res = await fetch(catalogUrl("sync"), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slugs: opts?.slugs ?? [] }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      itemCount?: number;
      counts?: CatalogCounts;
      syncedAt?: string | null;
    };
    if (!res.ok) return { ok: false, reason: body.error || `HTTP ${res.status}` };
    return {
      ok: true,
      itemCount: Number(body.itemCount || 0),
      counts: body.counts || { roadmap: 0, project: 0, guide: 0, total: 0 },
      syncedAt: body.syncedAt ?? null,
    };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Falha de rede" };
  }
}

export async function fetchExperienciaRoadmapDetail(
  slug: string,
): Promise<{ ok: true; roadmap: OfficialRoadmapDetail } | { ok: false; reason: string }> {
  try {
    const res = await fetch(catalogUrl(slug), { credentials: "include" });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      roadmap?: {
        slug?: string;
        title?: string;
        description?: string;
        url?: string;
        topics?: RoadmapTopic[];
      };
    };
    if (!res.ok) return { ok: false, reason: body.error || `HTTP ${res.status}` };
    const r = body.roadmap;
    if (!r?.slug) return { ok: false, reason: "Roadmap inválido." };
    return {
      ok: true,
      roadmap: {
        slug: r.slug,
        title: String(r.title || r.slug),
        description: String(r.description || ""),
        url: String(r.url || ""),
        topics: Array.isArray(r.topics) ? r.topics : [],
      },
    };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Falha de rede" };
  }
}

export { PAGE_SIZE as CATALOG_PAGE_SIZE };
