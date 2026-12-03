import { authorize, corsHeaders } from "../../server/db.mjs";
import {
  experienciaRoadmapConfigured,
  generatePortfolioRoadmap,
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

/**
 * GET  /api/experiencia/roadmap — { configured }
 * POST /api/experiencia/roadmap — { skills } → { roadmap }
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

  // GET só revela boolean — sem auth (evita falso «GROQ em falta» por 401).
  if (req.method === "GET") {
    json(res, 200, { configured: experienciaRoadmapConfigured() }, origin);
    return;
  }

  const auth = authorize(req);
  if (!auth.ok) {
    json(res, auth.status, { error: auth.error }, origin);
    return;
  }

  if (req.method !== "POST") {
    json(res, 405, { error: "Method not allowed" }, origin);
    return;
  }

  try {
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
  } catch (e) {
    json(res, 500, { error: e.message || "Erro interno" }, origin);
  }
}
