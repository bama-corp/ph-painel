/**
 * Catálogo roadmap.sh → PH (Neon). Sync na origem; leitura no nosso.
 */

import {
  catalogCounts,
  countCatalogItems,
  getCatalogMeta,
  getCatalogRoadmap,
  listCatalogItems,
  replaceCatalogItems,
  upsertCatalogRoadmap,
} from "./db.mjs";

const RS_ORIGIN = "https://roadmap.sh";
const UA = "PH-Painel/1.0 (+experiencia-biblioteca)";

function absoluteUrl(pathOrUrl) {
  const s = String(pathOrUrl || "").trim();
  if (!s) return RS_ORIGIN;
  if (/^https?:\/\//i.test(s)) return s;
  return `${RS_ORIGIN}${s.startsWith("/") ? s : `/${s}`}`;
}

function mapGroupToKind(group) {
  const g = String(group || "").toLowerCase();
  if (g === "roadmaps") return "roadmap";
  if (g === "projects") return "project";
  if (g === "guides") return "guide";
  return null;
}

/**
 * @param {unknown} raw
 * @returns {object[]}
 */
export function normalizeCatalogPages(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const page of raw) {
    if (!page || typeof page !== "object") continue;
    const kind = mapGroupToKind(page.group);
    if (!kind) continue;
    const id = String(page.id ?? "").trim();
    const title = String(page.title || page.shortTitle || "").trim();
    if (!id || !title) continue;
    out.push({
      kind,
      id,
      title,
      shortTitle: String(page.shortTitle || title).trim(),
      description: String(page.description || "")
        .replace(/@currentYear@/g, String(new Date().getFullYear()))
        .trim(),
      url: absoluteUrl(page.url || `/${id}`),
      updatedAt: page.updatedAt ? String(page.updatedAt) : null,
    });
  }
  out.sort((a, b) => a.title.localeCompare(b.title, "pt"));
  return out;
}

/**
 * Extrai tópicos legíveis do JSON oficial.
 * @param {unknown} data
 */
export function extractRoadmapTopics(data) {
  if (!data || typeof data !== "object") return [];
  const nodes = Array.isArray(data.nodes) ? data.nodes : [];
  const out = [];
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const type = String(node.type || "");
    if (type !== "topic" && type !== "subtopic") continue;
    const label = String(node.data?.label ?? node.data?.title ?? "").trim();
    if (!label) continue;
    out.push({
      id: String(node.id || "").trim() || `n-${out.length}`,
      label,
      type,
    });
    if (out.length >= 200) break;
  }
  return out;
}

/** Fetch remoto (só para sync). */
export async function fetchRemoteCatalogPages() {
  try {
    const res = await fetch(`${RS_ORIGIN}/pages.json`, {
      headers: { Accept: "application/json", "User-Agent": UA },
    });
    if (!res.ok) {
      return { ok: false, error: `roadmap.sh pages.json HTTP ${res.status}` };
    }
    const raw = await res.json();
    return { ok: true, items: normalizeCatalogPages(raw) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha de rede" };
  }
}

export async function fetchRemoteOfficialRoadmap(slug) {
  const id = String(slug || "")
    .trim()
    .replace(/^\/+|\/+$/g, "");
  if (!id) return { ok: false, error: "slug obrigatório." };
  try {
    const res = await fetch(`${RS_ORIGIN}/api/v1-official-roadmap/${encodeURIComponent(id)}`, {
      headers: { Accept: "application/json", "User-Agent": UA },
    });
    if (!res.ok) {
      return { ok: false, error: `roadmap.sh roadmap HTTP ${res.status}` };
    }
    const data = await res.json();
    if (data?.error) {
      return { ok: false, error: String(data.error) };
    }
    return {
      ok: true,
      roadmap: {
        slug: id,
        title: String(data.title || id).trim(),
        description: String(data.description || "").trim(),
        url: absoluteUrl(`/${id}`),
        topics: extractRoadmapTopics(data),
      },
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha de rede" };
  }
}

/** Uma sync de lista de cada vez (evita corrida DELETE/INSERT no bootstrap). */
let listSyncInflight = null;

/** Importa lista pages.json → Neon. */
export async function syncCatalogList(sql) {
  if (listSyncInflight) return listSyncInflight;
  listSyncInflight = (async () => {
    const remote = await fetchRemoteCatalogPages();
    if (!remote.ok) return { ok: false, error: remote.error };
    const saved = await replaceCatalogItems(sql, remote.items);
    const meta = await getCatalogMeta(sql);
    return {
      ok: true,
      itemCount: saved.itemCount,
      syncedAt: meta.listSyncedAt,
      counts: await catalogCounts(sql),
    };
  })().finally(() => {
    listSyncInflight = null;
  });
  return listSyncInflight;
}

/** Importa detalhe de um roadmap → Neon. */
export async function syncOfficialRoadmap(sql, slug) {
  const remote = await fetchRemoteOfficialRoadmap(slug);
  if (!remote.ok) return { ok: false, error: remote.error };
  const roadmap = await upsertCatalogRoadmap(sql, remote.roadmap);
  return { ok: true, roadmap };
}

/**
 * Lê lista do PH. Se vazio e bootstrap=true, sincroniza uma vez.
 * Por omissão devolve só uma página (limit) — a Biblioteca não precisa do dump completo.
 */
export async function getCatalogPages(
  sql,
  { kind = "", q = "", bootstrap = true, limit = 48, offset = 0 } = {},
) {
  let n = await countCatalogItems(sql);
  let bootstrapped = false;
  if (n === 0 && bootstrap) {
    const sync = await syncCatalogList(sql);
    if (!sync.ok) {
      // Outro pedido pode ter preenchido a meio — tenta ler na mesma
      n = await countCatalogItems(sql);
      if (n === 0) return { ok: false, error: sync.error };
    } else {
      bootstrapped = true;
      n = sync.itemCount;
    }
  }
  const [page, counts, meta] = await Promise.all([
    listCatalogItems(sql, { kind, q, limit, offset }),
    catalogCounts(sql),
    getCatalogMeta(sql),
  ]);
  return {
    ok: true,
    source: "ph",
    bootstrapped,
    syncedAt: meta.listSyncedAt,
    counts,
    items: page.items,
    hasMore: page.hasMore,
    limit: Math.min(200, Math.max(1, Number(limit) || 48)),
    offset: Math.max(0, Number(offset) || 0),
  };
}

/**
 * Lê detalhe do PH. Se em falta, sync desse slug e grava.
 */
export async function getOfficialRoadmap(sql, slug, { bootstrap = true } = {}) {
  const id = String(slug || "")
    .trim()
    .replace(/^\/+|\/+$/g, "");
  if (!id) return { ok: false, error: "slug obrigatório." };

  let roadmap = await getCatalogRoadmap(sql, id);
  let bootstrapped = false;
  if (!roadmap && bootstrap) {
    const sync = await syncOfficialRoadmap(sql, id);
    if (!sync.ok) return { ok: false, error: sync.error };
    roadmap = sync.roadmap;
    bootstrapped = true;
  }
  if (!roadmap) return { ok: false, error: "Roadmap em falta no PH." };
  return {
    ok: true,
    source: "ph",
    bootstrapped,
    roadmap: {
      slug: roadmap.slug,
      title: roadmap.title,
      description: roadmap.description,
      url: roadmap.url,
      topics: roadmap.topics,
    },
    syncedAt: roadmap.syncedAt,
  };
}

/** @deprecated prefer getCatalogPages — mantido para imports antigos */
export async function fetchCatalogPages(opts = {}) {
  return {
    ok: false,
    error: "Usar getCatalogPages(sql). Catálogo vive no Neon.",
    ...opts,
  };
}

/** @deprecated prefer getOfficialRoadmap */
export async function fetchOfficialRoadmap() {
  return { ok: false, error: "Usar getOfficialRoadmap(sql, slug). Catálogo vive no Neon." };
}
