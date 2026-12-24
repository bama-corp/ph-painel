import {
  authorize,
  corsHeaders,
  deleteProject,
  ensureTasksSchema,
  getTasksSql,
  listProjects,
  upsertProject,
  upsertProjectsBatch,
} from "../../server/db.mjs";
import { generateProjectStructure } from "../../server/projectStructure.mjs";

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

function projectId(req) {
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
  const m = url.match(/\/api\/projects\/([^/?#]+)/);
  const id = m ? decodeURIComponent(m[1]) : "";
  return id === "__list" ? "" : id;
}

/** GET|PUT /api/projects · PUT|DELETE /api/projects/:id */
export default async function handler(req, res) {
  const origin = getOrigin(req);
  if (req.method === "OPTIONS") {
    const headers = corsHeaders(origin);
    res.statusCode = 204;
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    res.end();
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

  const slugParts = Array.isArray(req.query?.slug) ? req.query.slug.map(String) : [];
  const id = projectId(req);

  try {
    const sql = getTasksSql();
    await ensureTasksSchema(sql);

    if (slugParts[1] === "estrutura" && slugParts[0] && req.method === "POST") {
      const pid = slugParts[0];
      let body = req.body;
      if (typeof body === "string") body = JSON.parse(body || "{}");
      const projects = await listProjects(sql);
      const project = projects.find((p) => p.id === pid);
      if (!project) {
        json(res, 404, { error: "Projecto não encontrado." }, origin);
        return;
      }
      const result = await generateProjectStructure({
        project,
        hint: body?.hint,
      });
      if (!result.ok) {
        json(res, result.configured === false ? 503 : 502, { error: result.error }, origin);
        return;
      }
      json(
        res,
        200,
        {
          ok: true,
          source: result.source,
          structure: result.structure,
          warning: result.warning,
        },
        origin,
      );
      return;
    }

    if (!id) {
      if (req.method === "GET") {
        const projects = await listProjects(sql);
        json(res, 200, { projects }, origin);
        return;
      }
      if (req.method === "PUT") {
        let body = req.body;
        if (typeof body === "string") body = JSON.parse(body || "{}");
        const projects = body?.projects;
        if (!Array.isArray(projects)) {
          json(res, 400, { error: "Payload inválido: falta projects[]." }, origin);
          return;
        }
        try {
          const saved = await upsertProjectsBatch(sql, projects);
          json(res, 200, { ok: true, projects: saved }, origin);
        } catch (e) {
          json(res, 400, { error: e.message || "Projectos inválidos." }, origin);
        }
        return;
      }
      json(res, 405, { error: "Method not allowed" }, origin);
      return;
    }

    if (req.method === "PUT") {
      let body = req.body;
      if (typeof body === "string") body = JSON.parse(body || "{}");
      const payload = { ...(body?.project ?? body ?? {}), id };
      try {
        const project = await upsertProject(sql, payload);
        json(res, 200, { ok: true, project }, origin);
      } catch (e) {
        json(res, 400, { error: e.message || "Projecto inválido." }, origin);
      }
      return;
    }

    if (req.method === "DELETE") {
      const r = await deleteProject(sql, id);
      if (!r.deleted) {
        json(res, 404, { error: "Projecto não encontrado.", id }, origin);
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
