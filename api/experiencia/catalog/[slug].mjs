import {
  authorize,
  corsHeaders,
  ensureTasksSchema,
  getTasksSql,
} from "../../../server/db.mjs";
import {
  getOfficialRoadmap,
  syncCatalogList,
  syncOfficialRoadmap,
} from "../../../server/roadmap-sh-catalog.mjs";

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

export default async function handler(req, res) {
  const origin = getOrigin(req);
  if (req.method === "OPTIONS") {
    const headers = corsHeaders(origin);
    res.statusCode = 204;
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    res.end();
    return;
  }

  const raw = req.query?.slug;
  const slug =
    typeof raw === "string"
      ? raw
      : Array.isArray(raw)
        ? String(raw[0] || "")
        : "";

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
  } catch (e) {
    json(res, 500, { error: e.message || "Erro interno" }, origin);
  }
}
