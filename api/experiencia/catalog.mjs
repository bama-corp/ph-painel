import {
  authorize,
  corsHeaders,
  ensureTasksSchema,
  getTasksSql,
} from "../../server/db.mjs";
import {
  getCatalogPages,
  getOfficialRoadmap,
  syncCatalogList,
  syncOfficialRoadmap,
} from "../../server/roadmap-sh-catalog.mjs";

function getOrigin(req) {
  return req.headers?.origin || req.headers?.Origin;
}

function json(res, status, body, origin) {
  res.statusCode = status;
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    ...corsHeaders(origin),
  };
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === "object") {
      resolve(req.body);
      return;
    }
    if (typeof req.body === "string") {
      try {
        resolve(JSON.parse(req.body || "{}"));
      } catch {
        reject(new Error("JSON inválido."));
      }
      return;
    }
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("JSON inválido."));
      }
    });
    req.on("error", reject);
  });
}

function catalogSlug(req) {
  const q = req.query?.slug;
  if (typeof q === "string" && q) return q === "__list" ? "" : q;
  if (Array.isArray(q) && q[0]) {
    const s = String(q[0]);
    return s === "__list" ? "" : s;
  }
  const url = String(req.url || "");
  const m = url.match(/\/api\/experiencia\/catalog\/([^/?#]+)/);
  const id = m ? decodeURIComponent(m[1]) : "";
  return id === "__list" ? "" : id;
}

/**
 * GET  /api/experiencia/catalog
 * GET  /api/experiencia/catalog/:slug   (via rewrite → ?slug=)
 * POST /api/experiencia/catalog/sync    (via rewrite → ?slug=sync)
 */
export default async function handler(req, res) {
  const origin = getOrigin(req);
  if (req.method === "OPTIONS") {
    const headers = corsHeaders(origin);
    res.statusCode = 204;
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    res.end();
    return;
  }

  const slug = catalogSlug(req);

  try {
    const sql = getTasksSql();
    await ensureTasksSchema(sql);

    if (slug === "sync") {
      if (req.method !== "POST") {
        json(res, 405, { error: "Use POST /api/experiencia/catalog/sync" }, origin);
        return;
      }
      const auth = authorize(req);
      if (!auth.ok) {
        json(res, auth.status, { error: auth.error }, origin);
        return;
      }
      let body = {};
      try {
        body = await readBody(req);
      } catch (e) {
        json(res, 400, { error: e.message || "JSON inválido." }, origin);
        return;
      }
      const list = await syncCatalogList(sql);
      if (!list.ok) {
        json(res, 502, { error: list.error }, origin);
        return;
      }
      const slugs = Array.isArray(body?.slugs)
        ? body.slugs.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 20)
        : [];
      const roadmaps = [];
      for (const s of slugs) {
        const r = await syncOfficialRoadmap(sql, s);
        if (r.ok) roadmaps.push(r.roadmap);
      }
      json(
        res,
        200,
        {
          ok: true,
          source: "ph",
          syncedAt: list.syncedAt,
          itemCount: list.itemCount,
          counts: list.counts,
          roadmaps,
        },
        origin,
      );
      return;
    }

    if (req.method !== "GET") {
      json(res, 405, { error: "Method not allowed" }, origin);
      return;
    }

    if (slug) {
      const result = await getOfficialRoadmap(sql, slug);
      if (!result.ok) {
        json(res, 502, { error: result.error }, origin);
        return;
      }
      json(
        res,
        200,
        {
          ok: true,
          source: result.source,
          bootstrapped: result.bootstrapped,
          syncedAt: result.syncedAt,
          roadmap: result.roadmap,
        },
        origin,
      );
      return;
    }

    let kind = "";
    let q = "";
    try {
      const u = new URL(req.url || "/", "http://localhost");
      kind = (u.searchParams.get("kind") || "").trim();
      q = (u.searchParams.get("q") || "").trim();
    } catch {
      /* ignore */
    }

    const result = await getCatalogPages(sql, { kind, q, bootstrap: true });
    if (!result.ok) {
      json(res, 502, { error: result.error }, origin);
      return;
    }

    json(
      res,
      200,
      {
        ok: true,
        source: result.source,
        bootstrapped: result.bootstrapped,
        syncedAt: result.syncedAt,
        counts: result.counts,
        items: result.items,
      },
      origin,
    );
  } catch (e) {
    json(res, 500, { error: e.message || "Erro interno" }, origin);
  }
}
