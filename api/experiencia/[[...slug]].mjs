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

/** GET|PUT /api/experiencia · PUT|DELETE /api/experiencia/:id · GET|POST …/roadmap|marcos */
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

  // Catálogo: api/experiencia/catalog.mjs (não passa por aqui)
  if (id === "catalog") {
    json(res, 404, { error: "Usa /api/experiencia/catalog" }, origin);
    return;
  }

  if (id === "roadmap") {
    try {
      await handleRoadmap(req, res, origin);
    } catch (e) {
      json(res, 500, { error: e.message || "Erro interno" }, origin);
    }
    return;
  }
  if (id === "marcos") {
    try {
      if (req.method === "GET") {
        json(res, 200, { configured: experienciaRoadmapConfigured() }, origin);
        return;
      }
      if (req.method !== "POST") {
        json(res, 405, { error: "Method not allowed" }, origin);
        return;
      }
      const authMarcos = authorize(req);
      if (!authMarcos.ok) {
        json(res, authMarcos.status, { error: authMarcos.error }, origin);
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
    } catch (e) {
      json(res, 500, { error: e.message || "Erro interno" }, origin);
    }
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

    if (id === "roadmap" || id === "marcos" || id === "sync") {
      json(res, 404, { error: `Rota Experiência em falta: ${id}` }, origin);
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
