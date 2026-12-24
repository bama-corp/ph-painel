import {
  authorize,
  corsHeaders,
  deleteExperienceSkill,
  ensureTasksSchema,
  getTasksSql,
  listExperienceSkills,
  upsertExperienceSkill,
  upsertExperienceSkillsBatch,
} from "../../server/db.mjs";
import {
  experienciaRoadmapConfigured,
  generatePortfolioRoadmap,
  generateSkillMarcos,
} from "../../server/experiencia-roadmap.mjs";
import { generateLesson } from "../../server/licoes.mjs";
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

function skillId(req) {
  const slug = req.query?.slug;
  const fromSlug =
    typeof slug === "string" && slug
      ? slug
      : Array.isArray(slug) && slug[0]
        ? String(slug[0])
        : "";
  if (fromSlug) return fromSlug === "__list" ? "" : fromSlug;
  const q = req.query?.id;
  if (typeof q === "string" && q) return q;
  if (Array.isArray(q) && q[0]) return String(q[0]);
  const url = req.url || "";
  const m = url.match(/\/api\/experiencia\/([^/?#]+)/);
  const id = m ? decodeURIComponent(m[1]) : "";
  return id === "__list" ? "" : id;
}

function catalogItemSlug(req) {
  const q = req.query?.item;
  if (typeof q === "string" && q.trim()) return q.trim();
  if (Array.isArray(q) && q[0]) return String(q[0]).trim();
  return "";
}

async function handleCatalog(req, res, origin) {
  const sql = getTasksSql();
  await ensureTasksSchema(sql);
  const item = catalogItemSlug(req);

  if (item === "sync") {
    if (req.method !== "POST") {
      json(res, 405, { error: "Use POST /api/experiencia/catalog/sync" }, origin);
      return;
    }
    const auth = authorize(req);
    if (!auth.ok) {
      json(res, auth.status, { error: auth.error }, origin);
      return;
    }
    let body = req.body;
    if (typeof body === "string") body = JSON.parse(body || "{}");
    if (!body || typeof body !== "object") body = {};
    const list = await syncCatalogList(sql);
    if (!list.ok) {
      json(res, 502, { error: list.error }, origin);
      return;
    }
    const slugs = Array.isArray(body.slugs)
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

  if (item) {
    const result = await getOfficialRoadmap(sql, item);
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
  let limit = 48;
  let offset = 0;
  try {
    const u = new URL(req.url || "/", "http://localhost");
    kind = (u.searchParams.get("kind") || "").trim();
    q = (u.searchParams.get("q") || "").trim();
    limit = Number(u.searchParams.get("limit") || 48) || 48;
    offset = Number(u.searchParams.get("offset") || 0) || 0;
  } catch {
    /* ignore */
  }
  const result = await getCatalogPages(sql, { kind, q, bootstrap: true, limit, offset });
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
      hasMore: result.hasMore,
      limit: result.limit,
      offset: result.offset,
    },
    origin,
  );
}

async function handleRoadmap(req, res, origin) {
  if (req.method === "GET") {
    json(res, 200, { configured: experienciaRoadmapConfigured() }, origin);
    return;
  }
  if (req.method !== "POST") {
    json(res, 405, { error: "Method not allowed" }, origin);
    return;
  }
  const auth = authorize(req);
  if (!auth.ok) {
    json(res, auth.status, { error: auth.error }, origin);
    return;
  }
  let body = req.body;
  if (typeof body === "string") body = JSON.parse(body || "{}");
  if (!body || typeof body !== "object") body = {};
  const result = await generatePortfolioRoadmap({
    skills: body.skills,
    mode: body.mode === "skill" ? "skill" : "portfolio",
  });
  if (!result.ok) {
    json(
      res,
      result.configured === false ? 503 : 502,
      { error: result.error, configured: result.configured !== false },
      origin,
    );
    return;
  }
  json(res, 200, { ok: true, roadmap: result.roadmap }, origin);
}

async function handleMarcos(req, res, origin) {
  if (req.method === "GET") {
    json(res, 200, { configured: experienciaRoadmapConfigured() }, origin);
    return;
  }
  if (req.method !== "POST") {
    json(res, 405, { error: "Method not allowed" }, origin);
    return;
  }
  const auth = authorize(req);
  if (!auth.ok) {
    json(res, auth.status, { error: auth.error }, origin);
    return;
  }
  let body = req.body;
  if (typeof body === "string") body = JSON.parse(body || "{}");
  if (!body || typeof body !== "object") body = {};
  const result = await generateSkillMarcos({
    skill: body.skill ?? body.skills?.[0],
  });
  if (!result.ok) {
    json(
      res,
      result.configured === false ? 503 : 502,
      { error: result.error, configured: result.configured !== false },
      origin,
    );
    return;
  }
  json(
    res,
    200,
    {
      ok: true,
      marcos: result.marcos,
      skillId: result.skillId,
      generatedAt: result.generatedAt,
    },
    origin,
  );
}

async function handleLicao(req, res, origin) {
  if (req.method !== "POST") {
    json(res, 405, { error: "Method not allowed" }, origin);
    return;
  }
  const auth = authorize(req);
  if (!auth.ok) {
    json(res, auth.status, { error: auth.error }, origin);
    return;
  }
  let body = req.body;
  if (typeof body === "string") body = JSON.parse(body || "{}");
  const result = await generateLesson({ subject: body?.subject, seen: body?.seen });
  if (!result.ok) {
    json(res, result.configured === false ? 503 : 502, { error: result.error }, origin);
    return;
  }
  json(res, 200, { ok: true, lesson: result.lesson }, origin);
}

/**
 * Uma única Serverless Function para toda a Experiência (limite Hobby = 12).
 * GET|PUT /api/experiencia · PUT|DELETE /api/experiencia/:id
 * GET|POST roadmap|marcos · POST licao · GET|POST catalog (+ ?item=slug|sync)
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

  const id = skillId(req);

  try {
    if (id === "catalog") {
      await handleCatalog(req, res, origin);
      return;
    }
    if (id === "roadmap") {
      await handleRoadmap(req, res, origin);
      return;
    }
    if (id === "marcos") {
      await handleMarcos(req, res, origin);
      return;
    }
    if (id === "licao") {
      await handleLicao(req, res, origin);
      return;
    }
  } catch (e) {
    json(res, 500, { error: e.message || "Erro interno" }, origin);
    return;
  }

  const auth = authorize(req);
  if (!auth.ok) {
    json(res, auth.status, { error: auth.error }, origin);
    return;
  }

  if (!process.env.TASKS_DATABASE_URL) {
    json(
      res,
      503,
      {
        error: "TASKS_DATABASE_URL em falta. Projecto Neon separado do financeiro.",
        missing: "TASKS_DATABASE_URL",
      },
      origin,
    );
    return;
  }

  try {
    const sql = getTasksSql();
    await ensureTasksSchema(sql);

    if (!id) {
      if (req.method === "GET") {
        const skills = await listExperienceSkills(sql);
        json(res, 200, { skills }, origin);
        return;
      }
      if (req.method === "PUT") {
        let body = req.body;
        if (typeof body === "string") body = JSON.parse(body || "{}");
        const skills = body?.skills;
        if (!Array.isArray(skills)) {
          json(res, 400, { error: "Payload inválido: falta skills[]." }, origin);
          return;
        }
        try {
          const saved = await upsertExperienceSkillsBatch(sql, skills);
          json(res, 200, { ok: true, skills: saved }, origin);
        } catch (e) {
          json(res, 400, { error: e.message || "Skills inválidas." }, origin);
        }
        return;
      }
      json(res, 405, { error: "Method not allowed" }, origin);
      return;
    }

    if (req.method === "PUT") {
      let body = req.body;
      if (typeof body === "string") body = JSON.parse(body || "{}");
      const payload = { ...(body?.skill ?? body ?? {}), id };
      try {
        const skill = await upsertExperienceSkill(sql, payload);
        json(res, 200, { ok: true, skill }, origin);
      } catch (e) {
        json(res, 400, { error: e.message || "Skill inválida." }, origin);
      }
      return;
    }

    if (req.method === "DELETE") {
      const r = await deleteExperienceSkill(sql, id);
      if (!r.deleted) {
        json(res, 404, { error: "Skill não encontrada.", id }, origin);
        return;
      }
      json(res, 200, { ok: true, id }, origin);
      return;
    }

    json(res, 405, { error: "Method not allowed" }, origin);
  } catch (e) {
    json(res, 500, { error: e.message || "Erro interno" }, origin);
  }
}
