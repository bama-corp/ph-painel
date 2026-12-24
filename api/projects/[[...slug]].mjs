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
import { generateProjectStructureOptions } from "../../server/projectStructure.mjs";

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

/** Segmentos após /api/projects/ (Vercel pode mandar slug string "id/estrutura"). */
function projectSlugParts(req) {
  const slug = req.query?.slug;
  if (Array.isArray(slug)) return slug.map(String).filter(Boolean);
  if (typeof slug === "string" && slug.trim()) {
    return slug.split("/").filter(Boolean);
  }
  const path = String(req.url || "").split("?")[0];
  const sub = path.match(/\/api\/projects\/(.+)$/);
  return sub ? sub[1].split("/").filter(Boolean) : [];
}

function projectId(req) {
  const parts = projectSlugParts(req);
  const first = parts[0] ?? "";
  if (first) return first === "__list" ? "" : decodeURIComponent(first);
  const q = req.query?.id;
  if (typeof q === "string" && q) return q;
  if (Array.isArray(q) && q[0]) return String(q[0]);
  return "";
}

async function resolveProject(sql, pid, body) {
  const projects = await listProjects(sql);
  let project = projects.find((p) => p.id === pid);
  const fromBody = body?.project;
  if (!project && fromBody && String(fromBody.id) === pid) {
    project = await upsertProject(sql, { ...fromBody, id: pid });
  }
  return project;
}

function isEstruturaRequest(req) {
  const parts = projectSlugParts(req);
  if (parts[0] === "estrutura") return true;
  if (parts.length >= 2 && parts[1] === "estrutura") return true;
  return /\/api\/projects\/[^/]+\/estrutura\/?$/i.test(String(req.url || "").split("?")[0]);
}

function estruturaProjectIdFromPath(req) {
  const parts = projectSlugParts(req);
  if (parts.length >= 2 && parts[1] === "estrutura") {
    return decodeURIComponent(parts[0]);
  }
  if (parts[0] === "estrutura") {
    const q = req.query?.id;
    if (typeof q === "string" && q.trim()) return q.trim();
    if (Array.isArray(q) && q[0]) return String(q[0]).trim();
  }
  const path = String(req.url || "").split("?")[0];
  const m = path.match(/\/api\/projects\/([^/]+)\/estrutura\/?$/i);
  return m ? decodeURIComponent(m[1]) : "";
}

async function handleEstrutura(req, res, origin, sql) {
  if (!isEstruturaRequest(req)) return false;
  if (req.method !== "POST") {
    json(res, 405, { error: "Use POST para gerar estrutura." }, origin);
    return true;
  }
  let body = req.body;
  if (typeof body === "string") body = JSON.parse(body || "{}");
  const pid =
    estruturaProjectIdFromPath(req) ||
    String(body?.id ?? body?.projectId ?? body?.project?.id ?? "").trim();
  if (!pid) {
    json(res, 400, { error: "Falta o id do projecto no pedido." }, origin);
    return true;
  }
  const project = await resolveProject(sql, pid, body);
  if (!project) {
    json(res, 404, { error: "Projecto não encontrado." }, origin);
    return true;
  }
  const result = await generateProjectStructureOptions({
    project,
    hint: body?.hint,
  });
  if (!result.ok) {
    json(res, result.configured === false ? 503 : 502, { error: result.error }, origin);
    return true;
  }
  json(
    res,
    200,
    {
      ok: true,
      source: result.source,
      options: result.options,
      structure: result.structure ?? result.options?.[0]?.structure,
      warning: result.warning,
    },
    origin,
  );
  return true;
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

  const id = projectId(req);

  try {
    const sql = getTasksSql();
    await ensureTasksSchema(sql);

    if (await handleEstrutura(req, res, origin, sql)) return;

    if (id === "estrutura") {
      json(res, 405, { error: "Use POST /api/projects/estrutura com id no corpo." }, origin);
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
