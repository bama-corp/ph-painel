import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  authorize,
  corsHeaders,
  deleteExperienceSkill,
  deleteProject,
  deleteRoutine,
  deleteTask,
  ensureSchema,
  ensureTasksSchema,
  getSnapshot,
  getSql,
  getTasksSql,
  listExperienceSkills,
  listProjects,
  listRoutines,
  listTasks,
  saveClientState,
  upsertExperienceSkill,
  upsertExperienceSkillsBatch,
  upsertProject,
  upsertProjectsBatch,
  upsertRoutine,
  upsertRoutinesBatch,
  upsertTask,
  upsertTasksBatch,
} from "./db.mjs";
import {
  authConfigured,
  authProfile,
  sessionCookieHeader,
  readSession,
} from "./auth.mjs";
import { attemptLogin, memoryStore, sqlStore } from "./login-limit.mjs";
import { deliverReminders, savingRoutines, savingTasks, tomorrowReminders } from "./reminders.mjs";
import {
  authorizeNotify,
  buildTasksDigest,
  buildTestNotify,
  notifyChannelsConfigured,
  sendNotify,
} from "./notify.mjs";
import {
  fetchFromPlural,
  pluralLinked,
  authorizePluralHook,
  syncPluralIntoNeon,
  mergePreservedPluralPayments,
} from "./plural-bridge.mjs";
import {
  assistLlmConfigured,
  buildAssistCatalog,
  interpretWithLlm,
} from "./assist-llm.mjs";
import {
  experienciaRoadmapConfigured,
  generatePortfolioRoadmap,
  generateSkillMarcos,
} from "./experiencia-roadmap.mjs";
import { generateLesson } from "./licoes.mjs";
import {
  getCatalogPages,
  getOfficialRoadmap,
  syncCatalogList,
  syncOfficialRoadmap,
} from "./roadmap-sh-catalog.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    // Sobrescreve só se a var ainda não existir ou estiver vazia — evita .env
    // bloqueado por GROQ_API_KEY="" herdado do processo pai (Vite).
    const cur = process.env[k];
    if (cur === undefined || String(cur).trim() === "") process.env[k] = v;
  }
}

loadEnvFile(resolve(root, ".env"));

const PORT = Number(process.env.PH_API_PORT || 8788);

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return null;
  return JSON.parse(raw);
}

function send(res, status, body, origin, extraHeaders = {}) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    ...corsHeaders(origin),
    ...extraHeaders,
  };
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function tasksDbMissing(res, origin) {
  send(
    res,
    503,
    {
      error: "TASKS_DATABASE_URL em falta no .env. Usa um projecto Neon separado do financeiro.",
      missing: "TASKS_DATABASE_URL",
    },
    origin,
  );
}

async function handleState(req, res, origin) {
  const sql = getSql();
  await ensureSchema(sql);

  if (req.method === "GET") {
    const row = await getSnapshot(sql);
    if (!row) {
      send(res, 404, { error: "Sem snapshot na BD.", empty: true }, origin);
      return;
    }
    send(
      res,
      200,
      {
        id: row.id,
        schemaVersion: row.schema_version,
        updatedAt: row.updated_at,
        state: row.payload,
      },
      origin,
    );
    return;
  }

  if (req.method === "PUT") {
    const body = await readBody(req);
    const r = await saveClientState(sql, body, mergePreservedPluralPayments);
    send(res, r.status, r.body, origin);
    return;
  }

  send(res, 405, { error: "Method not allowed" }, origin);
}

async function handleTasksCollection(req, res, origin) {
  if (!process.env.TASKS_DATABASE_URL) {
    tasksDbMissing(res, origin);
    return;
  }
  const sql = getTasksSql();
  await ensureTasksSchema(sql);

  if (req.method === "GET") {
    const tasks = await listTasks(sql);
    send(res, 200, { tasks }, origin);
    return;
  }

  if (req.method === "PUT") {
    const body = await readBody(req);
    const tasks = body?.tasks;
    if (!Array.isArray(tasks)) {
      send(res, 400, { error: "Payload inválido: falta tasks[]." }, origin);
      return;
    }
    try {
      const saved = await savingTasks(sql, tasks, () => upsertTasksBatch(sql, tasks));
      send(res, 200, { ok: true, tasks: saved }, origin);
    } catch (e) {
      send(res, 400, { error: e.message || "Tarefas inválidas." }, origin);
    }
    return;
  }

  send(res, 405, { error: "Method not allowed" }, origin);
}

async function handleTaskItem(req, res, origin, id) {
  if (!process.env.TASKS_DATABASE_URL) {
    tasksDbMissing(res, origin);
    return;
  }
  const sql = getTasksSql();
  await ensureTasksSchema(sql);

  if (req.method === "PUT") {
    const body = await readBody(req);
    const payload = { ...(body?.task ?? body ?? {}), id };
    try {
      const task = await savingTasks(sql, [payload], () => upsertTask(sql, payload));
      send(res, 200, { ok: true, task }, origin);
    } catch (e) {
      send(res, 400, { error: e.message || "Tarefa inválida." }, origin);
    }
    return;
  }

  if (req.method === "DELETE") {
    const r = await savingTasks(sql, [{ id }], () => deleteTask(sql, id));
    if (!r.deleted) {
      send(res, 404, { error: "Tarefa não encontrada.", id }, origin);
      return;
    }
    send(res, 200, { ok: true, id }, origin);
    return;
  }

  send(res, 405, { error: "Method not allowed" }, origin);
}

async function handleRoutinesCollection(req, res, origin) {
  if (!process.env.TASKS_DATABASE_URL) {
    tasksDbMissing(res, origin);
    return;
  }
  const sql = getTasksSql();
  await ensureTasksSchema(sql);

  if (req.method === "GET") {
    const routines = await listRoutines(sql);
    send(res, 200, { routines }, origin);
    return;
  }

  if (req.method === "PUT") {
    const body = await readBody(req);
    const routines = body?.routines;
    if (!Array.isArray(routines)) {
      send(res, 400, { error: "Payload inválido: falta routines[]." }, origin);
      return;
    }
    try {
      const saved = await savingRoutines(sql, () => upsertRoutinesBatch(sql, routines));
      send(res, 200, { ok: true, routines: saved }, origin);
    } catch (e) {
      send(res, 400, { error: e.message || "Rotinas inválidas." }, origin);
    }
    return;
  }

  send(res, 405, { error: "Method not allowed" }, origin);
}

async function handleRoutineItem(req, res, origin, id) {
  if (!process.env.TASKS_DATABASE_URL) {
    tasksDbMissing(res, origin);
    return;
  }
  const sql = getTasksSql();
  await ensureTasksSchema(sql);

  if (req.method === "PUT") {
    const body = await readBody(req);
    const payload = { ...(body?.routine ?? body ?? {}), id };
    try {
      const routine = await savingRoutines(sql, () => upsertRoutine(sql, payload));
      send(res, 200, { ok: true, routine }, origin);
    } catch (e) {
      send(res, 400, { error: e.message || "Rotina inválida." }, origin);
    }
    return;
  }

  if (req.method === "DELETE") {
    const r = await savingRoutines(sql, () => deleteRoutine(sql, id));
    if (!r.deleted) {
      send(res, 404, { error: "Rotina não encontrada.", id }, origin);
      return;
    }
    send(res, 200, { ok: true, id }, origin);
    return;
  }

  send(res, 405, { error: "Method not allowed" }, origin);
}

async function handleProjectsCollection(req, res, origin) {
  if (!process.env.TASKS_DATABASE_URL) {
    tasksDbMissing(res, origin);
    return;
  }
  const sql = getTasksSql();
  await ensureTasksSchema(sql);

  if (req.method === "GET") {
    const projects = await listProjects(sql);
    send(res, 200, { projects }, origin);
    return;
  }

  if (req.method === "PUT") {
    const body = await readBody(req);
    const projects = body?.projects;
    if (!Array.isArray(projects)) {
      send(res, 400, { error: "Payload inválido: falta projects[]." }, origin);
      return;
    }
    try {
      const saved = await upsertProjectsBatch(sql, projects);
      send(res, 200, { ok: true, projects: saved }, origin);
    } catch (e) {
      send(res, 400, { error: e.message || "Projectos inválidos." }, origin);
    }
    return;
  }

  send(res, 405, { error: "Method not allowed" }, origin);
}

async function handleProjectEstrutura(req, res, origin, id) {
  if (!process.env.TASKS_DATABASE_URL) {
    tasksDbMissing(res, origin);
    return;
  }
  const { generateProjectStructureOptions } = await import("./projectStructure.mjs");
  const sql = getTasksSql();
  await ensureTasksSchema(sql);
  const body = await readBody(req).catch(() => ({}));
  const projects = await listProjects(sql);
  let project = projects.find((p) => p.id === id);
  if (!project && body?.project && String(body.project.id) === id) {
    const { upsertProject } = await import("./db.mjs");
    project = await upsertProject(sql, { ...body.project, id });
  }
  if (!project) {
    send(res, 404, { error: "Projecto não encontrado." }, origin);
    return;
  }
  const result = await generateProjectStructureOptions({ project, hint: body?.hint });
  if (!result.ok) {
    send(res, result.configured === false ? 503 : 502, { error: result.error }, origin);
    return;
  }
  send(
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
}

async function handleProjectItem(req, res, origin, id) {
  if (!process.env.TASKS_DATABASE_URL) {
    tasksDbMissing(res, origin);
    return;
  }
  const sql = getTasksSql();
  await ensureTasksSchema(sql);

  if (req.method === "PUT") {
    const body = await readBody(req);
    const payload = { ...(body?.project ?? body ?? {}), id };
    try {
      const project = await upsertProject(sql, payload);
      send(res, 200, { ok: true, project }, origin);
    } catch (e) {
      send(res, 400, { error: e.message || "Projecto inválido." }, origin);
    }
    return;
  }

  if (req.method === "DELETE") {
    const r = await deleteProject(sql, id);
    if (!r.deleted) {
      send(res, 404, { error: "Projecto não encontrado.", id }, origin);
      return;
    }
    send(res, 200, { ok: true, id }, origin);
    return;
  }

  send(res, 405, { error: "Method not allowed" }, origin);
}

async function handleExperienciaCollection(req, res, origin) {
  if (!process.env.TASKS_DATABASE_URL) {
    tasksDbMissing(res, origin);
    return;
  }
  const sql = getTasksSql();
  await ensureTasksSchema(sql);

  if (req.method === "GET") {
    const skills = await listExperienceSkills(sql);
    send(res, 200, { skills }, origin);
    return;
  }

  if (req.method === "PUT") {
    const body = await readBody(req);
    const skills = body?.skills;
    if (!Array.isArray(skills)) {
      send(res, 400, { error: "Payload inválido: falta skills[]." }, origin);
      return;
    }
    try {
      const saved = await upsertExperienceSkillsBatch(sql, skills);
      send(res, 200, { ok: true, skills: saved }, origin);
    } catch (e) {
      send(res, 400, { error: e.message || "Skills inválidas." }, origin);
    }
    return;
  }

  send(res, 405, { error: "Method not allowed" }, origin);
}

async function handleExperienciaItem(req, res, origin, id) {
  if (!process.env.TASKS_DATABASE_URL) {
    tasksDbMissing(res, origin);
    return;
  }
  const sql = getTasksSql();
  await ensureTasksSchema(sql);

  if (req.method === "PUT") {
    const body = await readBody(req);
    const payload = { ...(body?.skill ?? body ?? {}), id };
    try {
      const skill = await upsertExperienceSkill(sql, payload);
      send(res, 200, { ok: true, skill }, origin);
    } catch (e) {
      send(res, 400, { error: e.message || "Skill inválida." }, origin);
    }
    return;
  }

  if (req.method === "DELETE") {
    const r = await deleteExperienceSkill(sql, id);
    if (!r.deleted) {
      send(res, 404, { error: "Skill não encontrada.", id }, origin);
      return;
    }
    send(res, 200, { ok: true, id }, origin);
    return;
  }

  send(res, 405, { error: "Method not allowed" }, origin);
}

async function handleNotifyTasks(req, res, origin, url) {
  const auth = authorizeNotify(req);
  if (!auth.ok) {
    send(res, auth.status, { error: auth.error }, origin);
    return;
  }

  const channels = notifyChannelsConfigured();
  if (!channels.any) {
    send(
      res,
      503,
      {
        error:
          "Configura NTFY_TOPIC no .env (ou TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID).",
        channels,
      },
      origin,
    );
    return;
  }

  const dry = url.searchParams.get("dry") === "1";
  const testOnly = url.searchParams.get("test") === "1";

  if (testOnly) {
    const testMsg = buildTestNotify();
    if (dry) {
      send(res, 200, { ok: true, dry: true, text: testMsg.text, notify: testMsg, channels }, origin);
      return;
    }
    const sent = await sendNotify(testMsg.text, {
      title: testMsg.title,
      priority: testMsg.priority,
      tags: testMsg.tags,
      click: testMsg.click,
    });
    if (!sent.ok) {
      send(res, 502, { error: sent.reason, channels }, origin);
      return;
    }
    send(res, 200, { ok: true, via: sent.via, channels }, origin);
    return;
  }

  if (!process.env.TASKS_DATABASE_URL) {
    tasksDbMissing(res, origin);
    return;
  }

  const sql = getTasksSql();
  await ensureTasksSchema(sql);
  const tasks = await listTasks(sql);
  const routines = await listRoutines(sql);
  const digest = buildTasksDigest(tasks, { routines });
  const reminders = tomorrowReminders({ routines, events: tasks.filter((t) => t.bundle === "eventos") });

  if (dry) {
    send(res, 200, { ok: true, dry: true, digest, reminders, channels }, origin);
    return;
  }

  const sent = await sendNotify(digest.text, {
    title: digest.title,
    priority: digest.priority,
    tags: digest.tags,
    click: digest.click,
  });
  if (!sent.ok) {
    send(res, 502, { error: sent.reason, digest, channels }, origin);
    return;
  }
  const reminderReport = await deliverReminders(reminders);
  send(res, 200, { ok: true, via: sent.via, counts: digest.counts, reminders: reminderReport, channels }, origin);
}

const server = createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (req.method === "OPTIONS") {
    res.writeHead(204, corsHeaders(origin));
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://localhost:${PORT}`);

  // Notify tem auth própria (secret/cron) — não passa pelo authorize global
  if (url.pathname === "/api/notify/tasks") {
    if (req.method !== "GET" && req.method !== "POST") {
      send(res, 405, { error: "Method not allowed" }, origin);
      return;
    }
    try {
      await handleNotifyTasks(req, res, origin, url);
    } catch (e) {
      console.error(e);
      send(res, 500, { error: e.message || "Erro interno" }, origin);
    }
    return;
  }

  // Auth pública (login / me / logout)
  if (url.pathname === "/api/auth/me" && req.method === "GET") {
    if (!authConfigured()) {
      send(res, 200, { configured: false, authenticated: true, user: null }, origin);
      return;
    }
    const session = readSession(req);
    if (!session.ok) {
      send(res, 200, { configured: true, authenticated: false, user: null }, origin);
      return;
    }
    const profile = authProfile();
    send(
      res,
      200,
      { configured: true, authenticated: true, user: { name: profile.name, email: profile.email } },
      origin,
    );
    return;
  }
  if (url.pathname === "/api/auth/login" && req.method === "POST") {
    const body = await readBody(req).catch(() => ({}));
    const store = process.env.DATABASE_URL ? sqlStore(getSql()) : memoryStore;
    const r = await attemptLogin(req, body, store);
    send(res, r.status, r.body, origin, r.headers);
    return;
  }
  if (url.pathname === "/api/auth/logout" && req.method === "POST") {
    send(res, 200, { ok: true }, origin, {
      "Set-Cookie": sessionCookieHeader("", { clear: true }),
    });
    return;
  }

  // Plural webhook — auth própria
  if (url.pathname === "/api/plural/hook" && req.method === "POST") {
    const hookAuth = authorizePluralHook(req);
    if (!hookAuth.ok) {
      send(res, hookAuth.status, { error: hookAuth.error }, origin);
      return;
    }
    try {
      const body = await readBody(req).catch(() => ({}));
      const result = await syncPluralIntoNeon({
        event: body?.event || "sync",
        clientId: body?.clientId,
        clientName: body?.clientName,
        amount: body?.amount,
        at: body?.at,
        servico: body?.servico,
      });
      if (!result.ok) {
        send(res, result.status || 502, { error: result.reason }, origin);
        return;
      }
      send(res, 200, result, origin);
    } catch (e) {
      console.error(e);
      send(res, 500, { error: e.message || "Erro interno" }, origin);
    }
    return;
  }

  // Roadmap/marcos GET: só { configured } — antes do authorize global
  if (
    (url.pathname === "/api/experiencia/roadmap" ||
      url.pathname === "/api/experiencia/marcos") &&
    req.method === "GET"
  ) {
    send(res, 200, { configured: experienciaRoadmapConfigured() }, origin);
    return;
  }

  // Catálogo PH — GET público (bootstrap Neon se vazio; lista paginada)
  if (url.pathname === "/api/experiencia/catalog" && req.method === "GET") {
    try {
      const sql = getTasksSql();
      await ensureTasksSchema(sql);
      const kind = (url.searchParams.get("kind") || "").trim();
      const q = (url.searchParams.get("q") || "").trim();
      const limit = Number(url.searchParams.get("limit") || 48) || 48;
      const offset = Number(url.searchParams.get("offset") || 0) || 0;
      const result = await getCatalogPages(sql, { kind, q, bootstrap: true, limit, offset });
      if (!result.ok) {
        send(res, 502, { error: result.error }, origin);
        return;
      }
      send(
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
    } catch (e) {
      send(res, 500, { error: e.message || "Erro interno" }, origin);
    }
    return;
  }
  const catalogRoadmap = url.pathname.match(/^\/api\/experiencia\/catalog\/([^/]+)$/);
  if (catalogRoadmap && req.method === "GET") {
    const sub = decodeURIComponent(catalogRoadmap[1]);
    if (sub === "sync") {
      send(res, 405, { error: "Use POST /api/experiencia/catalog/sync" }, origin);
      return;
    }
    try {
      const sql = getTasksSql();
      await ensureTasksSchema(sql);
      const result = await getOfficialRoadmap(sql, sub);
      if (!result.ok) {
        send(res, 502, { error: result.error }, origin);
        return;
      }
      send(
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
      send(res, 500, { error: e.message || "Erro interno" }, origin);
    }
    return;
  }

  const auth = authorize(req);
  if (!auth.ok) {
    send(res, auth.status, { error: auth.error }, origin);
    return;
  }

  try {
    if (url.pathname === "/api/state") {
      await handleState(req, res, origin);
      return;
    }
    if (url.pathname === "/api/tasks") {
      await handleTasksCollection(req, res, origin);
      return;
    }
    const one = url.pathname.match(/^\/api\/tasks\/([^/]+)$/);
    if (one) {
      await handleTaskItem(req, res, origin, decodeURIComponent(one[1]));
      return;
    }
    if (url.pathname === "/api/routines") {
      await handleRoutinesCollection(req, res, origin);
      return;
    }
    const oneRoutine = url.pathname.match(/^\/api\/routines\/([^/]+)$/);
    if (oneRoutine) {
      await handleRoutineItem(req, res, origin, decodeURIComponent(oneRoutine[1]));
      return;
    }
    if (url.pathname === "/api/projects") {
      await handleProjectsCollection(req, res, origin);
      return;
    }
    if (url.pathname === "/api/projects/estrutura" && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}));
      const pid = String(body?.id ?? body?.projectId ?? body?.project?.id ?? "").trim();
      if (!pid) {
        send(res, 400, { error: "Falta o id do projecto no pedido." }, origin);
        return;
      }
      await handleProjectEstrutura(req, res, origin, pid);
      return;
    }
    const projectEstrutura = url.pathname.match(/^\/api\/projects\/([^/]+)\/estrutura$/);
    if (projectEstrutura && req.method === "POST") {
      await handleProjectEstrutura(req, res, origin, decodeURIComponent(projectEstrutura[1]));
      return;
    }
    const oneProject = url.pathname.match(/^\/api\/projects\/([^/]+)$/);
    if (oneProject) {
      await handleProjectItem(req, res, origin, decodeURIComponent(oneProject[1]));
      return;
    }
    if (url.pathname === "/api/experiencia") {
      await handleExperienciaCollection(req, res, origin);
      return;
    }
    if (url.pathname === "/api/experiencia/catalog/sync" && req.method === "POST") {
      const sql = getTasksSql();
      await ensureTasksSchema(sql);
      const body = await readBody(req).catch(() => ({}));
      const list = await syncCatalogList(sql);
      if (!list.ok) {
        send(res, 502, { error: list.error }, origin);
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
      send(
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

    if (url.pathname === "/api/experiencia/roadmap" && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}));
      const result = await generatePortfolioRoadmap({
        skills: body?.skills,
        mode: body?.mode === "skill" ? "skill" : "portfolio",
      });
      if (!result.ok) {
        send(
          res,
          result.configured === false ? 503 : 502,
          { error: result.error, configured: result.configured !== false },
          origin,
        );
        return;
      }
      send(res, 200, { ok: true, roadmap: result.roadmap }, origin);
      return;
    }
    if (url.pathname === "/api/experiencia/marcos" && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}));
      const result = await generateSkillMarcos({
        skill: body?.skill ?? body?.skills?.[0],
      });
      if (!result.ok) {
        send(
          res,
          result.configured === false ? 503 : 502,
          { error: result.error, configured: result.configured !== false },
          origin,
        );
        return;
      }
      send(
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
      return;
    }
    if (url.pathname === "/api/experiencia/licao" && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}));
      const result = await generateLesson({ subject: body?.subject, seen: body?.seen });
      if (!result.ok) {
        send(res, result.configured === false ? 503 : 502, { error: result.error }, origin);
        return;
      }
      send(res, 200, { ok: true, lesson: result.lesson }, origin);
      return;
    }
    if (
      url.pathname === "/api/experiencia/roadmap" ||
      url.pathname === "/api/experiencia/marcos" ||
      url.pathname === "/api/experiencia/licao"
    ) {
      send(res, 405, { error: "Method not allowed" }, origin);
      return;
    }
    const oneXp = url.pathname.match(/^\/api\/experiencia\/([^/]+)$/);
    if (oneXp) {
      const xpId = decodeURIComponent(oneXp[1]);
      // Rotas reservadas — não são skill ids
      if (xpId === "catalog" || xpId === "roadmap" || xpId === "marcos" || xpId === "sync") {
        send(res, 404, { error: `Rota Experiência em falta: ${xpId}` }, origin);
        return;
      }
      await handleExperienciaItem(req, res, origin, xpId);
      return;
    }
    if (url.pathname === "/api/plural/status" && req.method === "GET") {
      send(res, 200, { linked: pluralLinked() }, origin);
      return;
    }
    if (url.pathname === "/api/plural/summary" && req.method === "GET") {
      if (!pluralLinked()) {
        send(
          res,
          503,
          { error: "PLURAL_API_URL / PLURAL_API_KEY em falta no servidor PH." },
          origin,
        );
        return;
      }
      const r = await fetchFromPlural("/api/ph/summary");
      if (!r.ok) {
        send(res, r.status, { error: r.error }, origin);
        return;
      }
      send(res, 200, r.body, origin);
      return;
    }
    if (url.pathname === "/api/plural/sync" && (req.method === "GET" || req.method === "POST")) {
      if (!pluralLinked()) {
        send(
          res,
          503,
          { error: "PLURAL_API_URL / PLURAL_API_KEY em falta no servidor PH." },
          origin,
        );
        return;
      }
      const result = await syncPluralIntoNeon({ event: "cron" });
      if (!result.ok) {
        send(res, result.status || 502, { error: result.reason }, origin);
        return;
      }
      send(res, 200, result, origin);
      return;
    }
    if (url.pathname === "/api/assist/interpret" && req.method === "GET") {
      send(res, 200, { configured: assistLlmConfigured() }, origin);
      return;
    }
    if (url.pathname === "/api/assist/interpret" && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}));
      const text = String(body?.text || "").trim();
      if (!text) {
        send(res, 400, { error: "text obrigatório" }, origin);
        return;
      }
      const catalog =
        typeof body?.catalog === "string" && body.catalog
          ? body.catalog
          : buildAssistCatalog(body?.state);
      const result = await interpretWithLlm({
        text,
        catalog,
        pendingSummary: body?.pendingSummary || null,
      });
      if (!result.ok) {
        send(
          res,
          result.configured === false ? 503 : 502,
          { error: result.error, configured: result.configured !== false },
          origin,
        );
        return;
      }
      send(res, 200, { ok: true, intent: result.intent }, origin);
      return;
    }
    send(res, 404, { error: "Not found" }, origin);
  } catch (e) {
    console.error(e);
    send(res, 500, { error: e.message || "Erro interno" }, origin);
  }
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.log(`PH API já a correr em http://localhost:${PORT} (porta ocupada).`);
    process.exit(0);
  }
  console.error(err);
  process.exit(1);
});

server.listen(PORT, "127.0.0.1", () => {
  const tasks = process.env.TASKS_DATABASE_URL ? "tasks OK" : "tasks SEM TASKS_DATABASE_URL";
  const plural = pluralLinked() ? "plural OK" : "plural SEM PLURAL_API_*";
  console.log(
    `PH API (Neon) em http://127.0.0.1:${PORT}/api/state · /api/tasks · /api/routines · /api/projects · /api/experiencia · /api/plural · /api/notify/tasks (${tasks}; ${plural})`,
  );
});
