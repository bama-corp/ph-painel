/**
 * Núcleo partilhado: ler/escrever snapshot no Neon.
 * Usado pela API local e pelas funções Vercel.
 */
import { neon } from "@neondatabase/serverless";
import { authConfigured, readSession } from "./auth.mjs";
import {
  normalizePriority,
  normalizeProjectPhases,
  normalizeProjectPlan,
} from "./projectSchema.mjs";
import { isSealed, openVault, sealVault } from "./vault-crypto.mjs";

export function getSql(databaseUrl = process.env.DATABASE_URL) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL em falta.");
  }
  return neon(databaseUrl);
}

/** BD Neon das Tarefas — projecto/branch separado do financeiro. */
export function getTasksSql(databaseUrl = process.env.TASKS_DATABASE_URL) {
  if (!databaseUrl) {
    throw new Error(
      "TASKS_DATABASE_URL em falta. Cria um projecto Neon para Tarefas e mete a URL pooled no .env.",
    );
  }
  return neon(databaseUrl);
}

export async function ensureSchema(sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS ph_snapshots (
      id TEXT PRIMARY KEY DEFAULT 'default',
      schema_version INTEGER NOT NULL DEFAULT 4,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
}

/** Evita dezenas de round-trips DDL em cada pedido (Neon serverless). */
let tasksSchemaPromise = null;

export async function ensureTasksSchema(sql) {
  if (tasksSchemaPromise) return tasksSchemaPromise;
  tasksSchemaPromise = (async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS ph_tasks (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        title TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL,
        quadrant TEXT NOT NULL DEFAULT '',
        focus_today BOOLEAN NOT NULL DEFAULT false,
        at TEXT NOT NULL,
        due TEXT NOT NULL DEFAULT '',
        timebox_min INTEGER NOT NULL DEFAULT 0,
        day_block TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE ph_tasks ADD COLUMN IF NOT EXISTS timebox_min INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE ph_tasks ADD COLUMN IF NOT EXISTS day_block TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_tasks ADD COLUMN IF NOT EXISTS routine_id TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_tasks ADD COLUMN IF NOT EXISTS subtasks JSONB NOT NULL DEFAULT '[]'::jsonb`;
    await sql`ALTER TABLE ph_tasks ADD COLUMN IF NOT EXISTS bundle TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_tasks ADD COLUMN IF NOT EXISTS area TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_tasks ADD COLUMN IF NOT EXISTS project_id TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_tasks ADD COLUMN IF NOT EXISTS skill_id TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_tasks ADD COLUMN IF NOT EXISTS phase_id TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_tasks ADD COLUMN IF NOT EXISTS repeat_rule TEXT NOT NULL DEFAULT ''`;
    await sql`CREATE INDEX IF NOT EXISTS ph_tasks_entity_idx ON ph_tasks (entity_id)`;
    await sql`CREATE INDEX IF NOT EXISTS ph_tasks_bundle_idx ON ph_tasks (bundle)`;
    await sql`CREATE INDEX IF NOT EXISTS ph_tasks_area_idx ON ph_tasks (area)`;
    await sql`CREATE INDEX IF NOT EXISTS ph_tasks_skill_idx ON ph_tasks (skill_id)`;

    await sql`
      CREATE TABLE IF NOT EXISTS ph_routines (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        title TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        weekday SMALLINT NOT NULL,
        timebox_min INTEGER NOT NULL DEFAULT 0,
        day_block TEXT NOT NULL DEFAULT '',
        focus_today BOOLEAN NOT NULL DEFAULT false,
        active BOOLEAN NOT NULL DEFAULT true,
        sort_order INTEGER NOT NULL DEFAULT 0,
        last_spawn_ymd TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE ph_routines ADD COLUMN IF NOT EXISTS area TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_routines ADD COLUMN IF NOT EXISTS starts_at TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_routines ADD COLUMN IF NOT EXISTS done_ymd TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_routines ADD COLUMN IF NOT EXISTS spawn BOOLEAN NOT NULL DEFAULT true`;
    await sql`CREATE INDEX IF NOT EXISTS ph_routines_entity_idx ON ph_routines (entity_id)`;
    await sql`CREATE INDEX IF NOT EXISTS ph_routines_weekday_idx ON ph_routines (weekday)`;

    await sql`
      CREATE TABLE IF NOT EXISTS ph_projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'activo',
        due TEXT NOT NULL DEFAULT '',
        entity_id TEXT NOT NULL DEFAULT 'pessoal',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE ph_projects ADD COLUMN IF NOT EXISTS skill_id TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_projects ADD COLUMN IF NOT EXISTS phases JSONB NOT NULL DEFAULT '[]'::jsonb`;
    await sql`ALTER TABLE ph_projects ADD COLUMN IF NOT EXISTS catalog_slug TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_projects ADD COLUMN IF NOT EXISTS starts_at TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_projects ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE ph_projects ADD COLUMN IF NOT EXISTS priority SMALLINT`;
    await sql`ALTER TABLE ph_projects ADD COLUMN IF NOT EXISTS plan JSONB NOT NULL DEFAULT '{}'::jsonb`;
    await sql`ALTER TABLE ph_projects ADD COLUMN IF NOT EXISTS schema_version SMALLINT NOT NULL DEFAULT 2`;
    await sql`CREATE INDEX IF NOT EXISTS ph_projects_status_idx ON ph_projects (status)`;
    await sql`CREATE INDEX IF NOT EXISTS ph_projects_entity_idx ON ph_projects (entity_id)`;

    await sql`
      CREATE TABLE IF NOT EXISTS ph_experience_skills (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        area TEXT NOT NULL DEFAULT 'geral',
        level SMALLINT NOT NULL DEFAULT 1,
        goal TEXT NOT NULL DEFAULT '',
        active BOOLEAN NOT NULL DEFAULT true,
        created_at TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_practiced_at TEXT,
        logs JSONB NOT NULL DEFAULT '[]'::jsonb
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS ph_experience_active_idx ON ph_experience_skills (active)`;
    await sql`ALTER TABLE ph_experience_skills ADD COLUMN IF NOT EXISTS roadmap_source JSONB`;
    await sql`ALTER TABLE ph_experience_skills ADD COLUMN IF NOT EXISTS goal_target_level SMALLINT`;
    await sql`ALTER TABLE ph_experience_skills ADD COLUMN IF NOT EXISTS goal_achieved_at TEXT`;

    await sql`
      CREATE TABLE IF NOT EXISTS ph_experience_catalog_items (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        short_title TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        url TEXT NOT NULL DEFAULT '',
        updated_at_src TEXT,
        synced_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS ph_experience_catalog_kind_idx ON ph_experience_catalog_items (kind)`;

    await sql`
      CREATE TABLE IF NOT EXISTS ph_experience_catalog_roadmaps (
        slug TEXT PRIMARY KEY,
        title TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        url TEXT NOT NULL DEFAULT '',
        topics JSONB NOT NULL DEFAULT '[]'::jsonb,
        synced_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ph_experience_catalog_meta (
        id TEXT PRIMARY KEY DEFAULT 'default',
        list_synced_at TIMESTAMPTZ,
        item_count INTEGER NOT NULL DEFAULT 0
      )
    `;
  })().catch((err) => {
    tasksSchemaPromise = null;
    throw err;
  });
  return tasksSchemaPromise;
}

// Aceita também as empresas criadas no painel: o id delas é um slug do nome.
export const isEntityId = (v) => /^[a-z0-9][a-z0-9-]{0,59}$/.test(v);
const TASK_QUADRANTS = new Set(["", "fazer", "agendar", "delegar", "eliminar"]);
const TASK_DAY_BLOCKS = new Set(["", "manha", "tarde", "noite"]);
const TASK_REPEATS = new Set(["diaria", "semanal", "mensal"]);
const TASK_AREAS = new Set([
  "",
  "academico",
  "tecnologia",
  "profissional",
  "negocios",
  "financas",
  "ingles",
  "ia",
  "projeto",
  "saude",
  "espiritualidade",
  "pessoal",
  "revisao",
]);

/** @returns {{ ok: true, task: object } | { ok: false, error: string }} */
export function validateTaskInput(raw, { requireId = true } = {}) {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Tarefa inválida." };
  const id = String(raw.id ?? "").trim();
  if (requireId && !id) return { ok: false, error: "id obrigatório." };
  const title = String(raw.title ?? "").trim();
  if (!title) return { ok: false, error: "title obrigatório." };
  const entityId = String(raw.entityId ?? raw.entity_id ?? "").trim();
  if (!isEntityId(entityId)) return { ok: false, error: "entityId inválido." };
  let status = String(raw.status ?? "inbox");
  if (status === "aberta" || status === "a_fazer") status = "para_fazer";
  if (status === "em_curso") status = "executar";
  if (
    !["inbox", "para_fazer", "planejar", "executar", "revisar", "ajustar", "feita"].includes(status)
  ) {
    return { ok: false, error: "status inválido." };
  }
  const quadrant = String(raw.quadrant ?? "");
  if (!TASK_QUADRANTS.has(quadrant)) return { ok: false, error: "quadrant inválido." };
  const dayBlock = String(raw.dayBlock ?? raw.day_block ?? "");
  if (!TASK_DAY_BLOCKS.has(dayBlock)) return { ok: false, error: "dayBlock inválido." };
  let timeboxMin = Number(raw.timeboxMin ?? raw.timebox_min ?? 0);
  if (!Number.isFinite(timeboxMin) || timeboxMin < 0) timeboxMin = 0;
  timeboxMin = Math.min(480, Math.round(timeboxMin));
  const routineId = String(raw.routineId ?? raw.routine_id ?? "").trim();
  const bundle = String(raw.bundle ?? "").trim().slice(0, 64);
  const area = String(raw.area ?? "").trim();
  if (!TASK_AREAS.has(area)) return { ok: false, error: "area inválida." };
  const projectId = String(raw.projectId ?? raw.project_id ?? "").trim().slice(0, 80);
  const phaseId = String(raw.phaseId ?? raw.phase_id ?? "").trim().slice(0, 80);
  const skillId = String(raw.skillId ?? raw.skill_id ?? "").trim().slice(0, 80);
  const subtasks = normalizeSubtasksInput(raw.subtasks);
  const repeat = TASK_REPEATS.has(raw.repeat) ? raw.repeat : "";
  return {
    ok: true,
    task: {
      id: id || undefined,
      entityId,
      title,
      note: String(raw.note ?? ""),
      status,
      quadrant,
      focusToday: Boolean(raw.focusToday ?? raw.focus_today),
      at: String(raw.at || new Date().toISOString().slice(0, 10)),
      due: String(raw.due ?? ""),
      timeboxMin,
      dayBlock,
      routineId,
      bundle,
      area,
      projectId,
      phaseId,
      skillId,
      subtasks,
      repeat,
    },
  };
}

function normalizeSubtasksInput(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const title = String(item.title ?? "").trim();
    if (!title) continue;
    const id = String(item.id ?? "").trim() || `s-${out.length}`;
    out.push({ id, title, done: Boolean(item.done) });
    if (out.length >= 40) break;
  }
  return out;
}

export async function listTasks(sql) {
  const rows = await sql`
    SELECT id, entity_id, title, note, status, quadrant, focus_today, at, due,
           timebox_min, day_block, routine_id, bundle, area, project_id, phase_id, skill_id, subtasks, repeat_rule, updated_at
    FROM ph_tasks
    ORDER BY at DESC, id DESC
  `;
  return rows.map(rowToTask);
}

/** Só o que o lembrete precisa. */
export async function listEvents(sql) {
  return sql`SELECT id, title, note, status, due FROM ph_tasks WHERE bundle = 'eventos'`;
}

function rowToTask(row) {
  return {
    id: row.id,
    entityId: row.entity_id,
    title: row.title,
    note: row.note ?? "",
    status: row.status,
    quadrant: row.quadrant ?? "",
    focusToday: Boolean(row.focus_today),
    at: row.at,
    due: row.due ?? "",
    timeboxMin: Number(row.timebox_min ?? 0),
    dayBlock: row.day_block ?? "",
    routineId: row.routine_id ?? "",
    bundle: row.bundle ?? "",
    area: row.area ?? "",
    projectId: row.project_id ?? "",
    phaseId: row.phase_id ?? "",
    skillId: row.skill_id ?? "",
    subtasks: normalizeSubtasksInput(row.subtasks),
    repeat: row.repeat_rule ?? "",
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at ?? ""),
  };
}

export async function upsertTask(sql, raw) {
  const v = validateTaskInput(raw, { requireId: true });
  if (!v.ok) throw new Error(v.error);
  const t = v.task;
  const subtasksJson = JSON.stringify(t.subtasks ?? []);
  const rows = await sql`
    INSERT INTO ph_tasks (
      id, entity_id, title, note, status, quadrant, focus_today, at, due,
      timebox_min, day_block, routine_id, bundle, area, project_id, phase_id, skill_id, subtasks, repeat_rule, updated_at
    ) VALUES (
      ${t.id},
      ${t.entityId},
      ${t.title},
      ${t.note},
      ${t.status},
      ${t.quadrant},
      ${t.focusToday},
      ${t.at},
      ${t.due},
      ${t.timeboxMin},
      ${t.dayBlock},
      ${t.routineId},
      ${t.bundle || ""},
      ${t.area || ""},
      ${t.projectId || ""},
      ${t.phaseId || ""},
      ${t.skillId || ""},
      ${subtasksJson}::jsonb,
      ${t.repeat || ""},
      now()
    )
    ON CONFLICT (id) DO UPDATE SET
      entity_id = EXCLUDED.entity_id,
      title = EXCLUDED.title,
      note = EXCLUDED.note,
      status = EXCLUDED.status,
      quadrant = EXCLUDED.quadrant,
      focus_today = EXCLUDED.focus_today,
      at = EXCLUDED.at,
      due = EXCLUDED.due,
      timebox_min = EXCLUDED.timebox_min,
      day_block = EXCLUDED.day_block,
      routine_id = EXCLUDED.routine_id,
      bundle = EXCLUDED.bundle,
      area = EXCLUDED.area,
      project_id = EXCLUDED.project_id,
      phase_id = EXCLUDED.phase_id,
      skill_id = EXCLUDED.skill_id,
      subtasks = EXCLUDED.subtasks,
      repeat_rule = EXCLUDED.repeat_rule,
      updated_at = now()
    RETURNING id, entity_id, title, note, status, quadrant, focus_today, at, due,
              timebox_min, day_block, routine_id, bundle, area, project_id, phase_id, skill_id, subtasks, repeat_rule, updated_at
  `;
  return rowToTask(rows[0]);
}

/** Upsert em lote — sem DELETE total. */
export async function upsertTasksBatch(sql, tasks) {
  if (!Array.isArray(tasks)) throw new Error("tasks deve ser um array.");
  const saved = [];
  for (const raw of tasks) {
    const v = validateTaskInput(raw, { requireId: true });
    if (!v.ok) throw new Error(v.error);
    saved.push(await upsertTask(sql, v.task));
  }
  return saved;
}

export async function deleteTask(sql, id) {
  const tid = String(id || "").trim();
  if (!tid) throw new Error("id obrigatório.");
  const rows = await sql`
    DELETE FROM ph_tasks WHERE id = ${tid}
    RETURNING id
  `;
  return { deleted: rows.length > 0, id: tid };
}

/** @deprecated Preferir upsertTasksBatch — sem wipe. */
export async function replaceAllTasks(sql, tasks) {
  return upsertTasksBatch(sql, tasks);
}

const isoOf = (v) => (v instanceof Date ? v.toISOString() : String(v ?? ""));

async function readSnapshotRow(sql, id) {
  const rows = await sql`
    SELECT id, schema_version, payload, updated_at
    FROM ph_snapshots
    WHERE id = ${id}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

/** O cofre sai em claro; se esta chave não o abrir, sai vazio (e nunca é regravado por cima). */
export async function getSnapshot(sql, id = "default") {
  const row = await readSnapshotRow(sql, id);
  if (!row) return null;
  return {
    ...row,
    updated_at: isoOf(row.updated_at),
    payload: { ...row.payload, bankVault: openVault(row.payload?.bankVault) ?? [] },
  };
}

/**
 * Grava o snapshot. Com `base` (updated_at de que o cliente partiu; `null` = nenhum) só grava
 * se ninguém tiver gravado entretanto; senão devolve `null`.
 */
export async function putSnapshot(sql, payload, schemaVersion, id = "default", base = undefined) {
  const current = (await readSnapshotRow(sql, id))?.payload?.bankVault;
  const locked = isSealed(current) && openVault(current) === null;
  const json = JSON.stringify({
    ...payload,
    bankVault: locked ? current : sealVault(payload.bankVault),
  });
  let rows;
  if (base === undefined) {
    rows = await sql`
      INSERT INTO ph_snapshots (id, schema_version, payload, updated_at)
      VALUES (${id}, ${schemaVersion}, ${json}::jsonb, now())
      ON CONFLICT (id) DO UPDATE SET
        schema_version = EXCLUDED.schema_version,
        payload = EXCLUDED.payload,
        updated_at = now()
      RETURNING id, schema_version, updated_at
    `;
  } else if (base === null) {
    rows = await sql`
      INSERT INTO ph_snapshots (id, schema_version, payload, updated_at)
      VALUES (${id}, ${schemaVersion}, ${json}::jsonb, now())
      ON CONFLICT (id) DO NOTHING
      RETURNING id, schema_version, updated_at
    `;
  } else {
    // O JS só guarda milissegundos; o Postgres tem microssegundos.
    rows = await sql`
      UPDATE ph_snapshots
      SET schema_version = ${schemaVersion}, payload = ${json}::jsonb, updated_at = now()
      WHERE id = ${id} AND date_trunc('milliseconds', updated_at) = ${base}::timestamptz
      RETURNING id, schema_version, updated_at
    `;
  }
  return rows[0] ? { ...rows[0], updated_at: isoOf(rows[0].updated_at) } : null;
}

/** PUT /api/state, partilhado pela API local e pela Vercel. */
export async function saveClientState(sql, body, mergeLegacy) {
  let state = body?.state ?? body;
  if (!state?.accounts || !state?.rules) {
    return { status: 400, body: { error: "Payload inválido: falta accounts/rules." } };
  }
  const versioned = body?.state && "baseUpdatedAt" in body;
  let base;
  if (versioned) {
    const raw = body.baseUpdatedAt;
    // Data ilegível conta como versão desconhecida: nunca coincide, logo junta.
    base = raw === null ? null : Number.isNaN(Date.parse(raw)) ? "1970-01-01T00:00:00.000Z" : raw;
  } else {
    // Cliente antigo: não sabe de que versão partiu.
    const existing = await getSnapshot(sql);
    if (existing?.payload) state = mergeLegacy(state, existing.payload);
  }
  const schemaVersion = Number(state.schemaVersion ?? body?.schemaVersion ?? 4);
  const saved = await putSnapshot(sql, state, schemaVersion, "default", base);
  if (!saved) {
    const row = await getSnapshot(sql);
    if (!row) return { status: 500, body: { error: "O snapshot desapareceu da BD." } };
    return {
      status: 409,
      body: { error: "Outro aparelho gravou entretanto.", state: row.payload, updatedAt: row.updated_at },
    };
  }
  return {
    status: 200,
    body: { ok: true, id: saved.id, schemaVersion: saved.schema_version, updatedAt: saved.updated_at },
  };
}

export function corsHeaders(origin) {
  const allow = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean)
    : ["http://localhost:5173", "http://127.0.0.1:5173"];
  const ok =
    !origin ||
    allow.includes(origin) ||
    allow.includes("*") ||
    /^https:\/\/.*\.vercel\.app$/.test(origin ?? "");
  const allowedOrigin = ok ? origin || allow[0] : allow[0];
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, PUT, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

/**
 * Autorização:
 * 1) Bearer PH_API_KEY (cron / scripts)
 * 2) Cookie de sessão (login)
 * 3) Se auth de utilizador NÃO está configurada e não há PH_API_KEY → aberto (dev legado)
 */
export function authorize(req) {
  const key = (process.env.PH_API_KEY || "").trim();
  const header = req.headers?.authorization || req.headers?.Authorization || "";
  const token = String(header).replace(/^Bearer\s+/i, "").trim();
  if (key && token && token === key) return { ok: true, via: "api-key" };

  if (authConfigured()) {
    const session = readSession(req);
    if (session.ok) return { ok: true, via: "session", user: session.user };
    return { ok: false, status: 401, error: "Não autorizado. Faz login." };
  }

  if (key) {
    return { ok: false, status: 401, error: "Não autorizado." };
  }
  return { ok: true, via: "open" };
}

/** HH:mm ou vazio. */
function normalizeClock(raw) {
  const s = String(raw ?? "").trim();
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return "";
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return "";
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

/** 0=segunda … 6=domingo */
/** @returns {{ ok: true, routine: object } | { ok: false, error: string }} */
export function validateRoutineInput(raw, { requireId = true } = {}) {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Rotina inválida." };
  const id = String(raw.id ?? "").trim();
  if (requireId && !id) return { ok: false, error: "id obrigatório." };
  const title = String(raw.title ?? "").trim();
  if (!title) return { ok: false, error: "title obrigatório." };
  const entityId = String(raw.entityId ?? raw.entity_id ?? "").trim();
  if (!isEntityId(entityId)) return { ok: false, error: "entityId inválido." };
  let weekday = Number(raw.weekday);
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    return { ok: false, error: "weekday inválido (0–6)." };
  }
  const dayBlock = String(raw.dayBlock ?? raw.day_block ?? "");
  if (!TASK_DAY_BLOCKS.has(dayBlock)) return { ok: false, error: "dayBlock inválido." };
  let timeboxMin = Number(raw.timeboxMin ?? raw.timebox_min ?? 0);
  if (!Number.isFinite(timeboxMin) || timeboxMin < 0) timeboxMin = 0;
  timeboxMin = Math.min(480, Math.round(timeboxMin));
  let sortOrder = Number(raw.sortOrder ?? raw.sort_order ?? 0);
  if (!Number.isFinite(sortOrder)) sortOrder = 0;
  const area = String(raw.area ?? "").trim();
  if (!TASK_AREAS.has(area)) return { ok: false, error: "area inválida." };
  const startsAt = normalizeClock(raw.startsAt ?? raw.starts_at);
  const doneRaw = String(raw.doneYmd ?? raw.done_ymd ?? "").trim();
  const doneYmd = /^\d{4}-\d{2}-\d{2}$/.test(doneRaw) ? doneRaw : "";
  return {
    ok: true,
    routine: {
      id: id || undefined,
      entityId,
      title,
      note: String(raw.note ?? ""),
      weekday,
      startsAt,
      timeboxMin,
      dayBlock,
      focusToday: Boolean(raw.focusToday ?? raw.focus_today),
      active: raw.active === undefined ? true : Boolean(raw.active),
      sortOrder: Math.round(sortOrder),
      lastSpawnYmd: String(raw.lastSpawnYmd ?? raw.last_spawn_ymd ?? ""),
      doneYmd,
      area,
      spawn: raw.spawn === undefined ? true : Boolean(raw.spawn),
    },
  };
}

function rowToRoutine(row) {
  return {
    id: row.id,
    entityId: row.entity_id,
    title: row.title,
    note: row.note ?? "",
    weekday: Number(row.weekday),
    startsAt: row.starts_at ?? "",
    timeboxMin: Number(row.timebox_min ?? 0),
    dayBlock: row.day_block ?? "",
    focusToday: Boolean(row.focus_today),
    active: Boolean(row.active),
    sortOrder: Number(row.sort_order ?? 0),
    lastSpawnYmd: row.last_spawn_ymd ?? "",
    doneYmd: row.done_ymd ?? "",
    area: row.area ?? "",
    spawn: row.spawn !== false,
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at ?? ""),
  };
}

export async function listRoutines(sql) {
  const rows = await sql`
    SELECT id, entity_id, title, note, weekday, starts_at, timebox_min, day_block,
           focus_today, active, sort_order, last_spawn_ymd, done_ymd, area, spawn, updated_at
    FROM ph_routines
    ORDER BY weekday ASC, sort_order ASC, title ASC, id ASC
  `;
  return rows.map(rowToRoutine);
}

export async function upsertRoutine(sql, raw) {
  const v = validateRoutineInput(raw, { requireId: true });
  if (!v.ok) throw new Error(v.error);
  const r = v.routine;
  const rows = await sql`
    INSERT INTO ph_routines (
      id, entity_id, title, note, weekday, starts_at, timebox_min, day_block,
      focus_today, active, sort_order, last_spawn_ymd, done_ymd, area, spawn, updated_at
    ) VALUES (
      ${r.id},
      ${r.entityId},
      ${r.title},
      ${r.note},
      ${r.weekday},
      ${r.startsAt || ""},
      ${r.timeboxMin},
      ${r.dayBlock},
      ${r.focusToday},
      ${r.active},
      ${r.sortOrder},
      ${r.lastSpawnYmd},
      ${r.doneYmd || ""},
      ${r.area || ""},
      ${r.spawn !== false},
      now()
    )
    ON CONFLICT (id) DO UPDATE SET
      entity_id = EXCLUDED.entity_id,
      title = EXCLUDED.title,
      note = EXCLUDED.note,
      weekday = EXCLUDED.weekday,
      starts_at = EXCLUDED.starts_at,
      timebox_min = EXCLUDED.timebox_min,
      day_block = EXCLUDED.day_block,
      focus_today = EXCLUDED.focus_today,
      active = EXCLUDED.active,
      sort_order = EXCLUDED.sort_order,
      last_spawn_ymd = EXCLUDED.last_spawn_ymd,
      done_ymd = EXCLUDED.done_ymd,
      area = EXCLUDED.area,
      spawn = EXCLUDED.spawn,
      updated_at = now()
    RETURNING id, entity_id, title, note, weekday, starts_at, timebox_min, day_block,
              focus_today, active, sort_order, last_spawn_ymd, done_ymd, area, spawn, updated_at
  `;
  return rowToRoutine(rows[0]);
}

export async function upsertRoutinesBatch(sql, routines) {
  if (!Array.isArray(routines)) throw new Error("routines deve ser um array.");
  const saved = [];
  for (const raw of routines) {
    const v = validateRoutineInput(raw, { requireId: true });
    if (!v.ok) throw new Error(v.error);
    saved.push(await upsertRoutine(sql, v.routine));
  }
  return saved;
}

export async function deleteRoutine(sql, id) {
  const rid = String(id || "").trim();
  if (!rid) throw new Error("id obrigatório.");
  const rows = await sql`
    DELETE FROM ph_routines WHERE id = ${rid}
    RETURNING id
  `;
  return { deleted: rows.length > 0, id: rid };
}

const PROJECT_STATUSES = new Set(["activo", "parado", "fechado"]);

function normalizeProjectDue(raw) {
  const s = String(raw ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

/** @returns {{ ok: true, project: object } | { ok: false, error: string }} */
export function validateProjectInput(raw, { requireId = true } = {}) {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Projecto inválido." };
  const id = String(raw.id ?? "").trim();
  if (requireId && !id) return { ok: false, error: "id obrigatório." };
  const name = String(raw.name ?? "").trim();
  if (!name) return { ok: false, error: "name obrigatório." };
  const status = String(raw.status ?? "activo");
  if (!PROJECT_STATUSES.has(status)) return { ok: false, error: "status inválido." };
  const entityId = String(raw.entityId ?? raw.entity_id ?? "pessoal").trim();
  if (!isEntityId(entityId)) return { ok: false, error: "entityId inválido." };
  return {
    ok: true,
    project: {
      id: id || undefined,
      name,
      note: String(raw.note ?? ""),
      status,
      due: normalizeProjectDue(raw.due),
      entityId,
      skillId: String(raw.skillId ?? raw.skill_id ?? "").trim(),
      phases: normalizeProjectPhases(raw.phases),
      catalogSlug: String(raw.catalogSlug ?? raw.catalog_slug ?? "").trim(),
      startsAt: normalizeProjectDue(raw.startsAt ?? raw.starts_at),
      category: String(raw.category ?? "").trim().slice(0, 60),
      priority: normalizePriority(raw.priority),
      plan: normalizeProjectPlan(raw.plan),
      version: 2,
    },
  };
}

function rowToProject(row) {
  return {
    id: row.id,
    name: row.name,
    note: row.note ?? "",
    status: row.status,
    due: row.due ?? "",
    entityId: row.entity_id,
    skillId: row.skill_id ?? "",
    phases: normalizeProjectPhases(row.phases),
    catalogSlug: row.catalog_slug ?? "",
    startsAt: row.starts_at ?? "",
    category: row.category ?? "",
    priority: row.priority == null ? null : normalizePriority(row.priority),
    plan: normalizeProjectPlan(row.plan),
    version: row.schema_version === 2 ? 2 : 2,
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at ?? ""),
  };
}

export async function listProjects(sql) {
  const rows = await sql`
    SELECT id, name, note, status, due, entity_id, skill_id, phases, catalog_slug,
           starts_at, category, priority, plan, schema_version, updated_at
    FROM ph_projects
    ORDER BY name ASC, id ASC
  `;
  return rows.map(rowToProject);
}

export async function upsertProject(sql, raw) {
  const v = validateProjectInput(raw, { requireId: true });
  if (!v.ok) throw new Error(v.error);
  const p = v.project;
  const phasesJson = JSON.stringify(p.phases);
  const planJson = JSON.stringify(p.plan ?? {});
  const rows = await sql`
    INSERT INTO ph_projects (
      id, name, note, status, due, entity_id, skill_id, phases, catalog_slug,
      starts_at, category, priority, plan, schema_version, updated_at
    )
    VALUES (
      ${p.id},
      ${p.name},
      ${p.note},
      ${p.status},
      ${p.due},
      ${p.entityId},
      ${p.skillId},
      ${phasesJson}::jsonb,
      ${p.catalogSlug},
      ${p.startsAt ?? ""},
      ${p.category ?? ""},
      ${p.priority},
      ${planJson}::jsonb,
      2,
      now()
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      note = EXCLUDED.note,
      status = EXCLUDED.status,
      due = EXCLUDED.due,
      entity_id = EXCLUDED.entity_id,
      skill_id = EXCLUDED.skill_id,
      phases = EXCLUDED.phases,
      catalog_slug = EXCLUDED.catalog_slug,
      starts_at = EXCLUDED.starts_at,
      category = EXCLUDED.category,
      priority = EXCLUDED.priority,
      plan = EXCLUDED.plan,
      schema_version = EXCLUDED.schema_version,
      updated_at = now()
    RETURNING id, name, note, status, due, entity_id, skill_id, phases, catalog_slug,
              starts_at, category, priority, plan, schema_version, updated_at
  `;
  return rowToProject(rows[0]);
}

export async function upsertProjectsBatch(sql, projects) {
  if (!Array.isArray(projects)) throw new Error("projects deve ser um array.");
  const saved = [];
  for (const raw of projects) {
    const v = validateProjectInput(raw, { requireId: true });
    if (!v.ok) throw new Error(v.error);
    saved.push(await upsertProject(sql, v.project));
  }
  return saved;
}

export async function deleteProject(sql, id) {
  const pid = String(id || "").trim();
  if (!pid) throw new Error("id obrigatório.");
  const rows = await sql`
    DELETE FROM ph_projects WHERE id = ${pid}
    RETURNING id
  `;
  return { deleted: rows.length > 0, id: pid };
}

function normalizeExperienceLogs(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const note = String(item.note ?? "").trim() || "Prática";
    const at = String(item.at ?? "").trim() || new Date().toISOString().slice(0, 10);
    const minutes = Math.max(0, Math.round(Number(item.minutes) || 0));
    const id = String(item.id ?? "").trim() || `log-${out.length}`;
    const levelAfter = item.levelAfter !== undefined ? Number(item.levelAfter) : undefined;
    const log = { id, at, minutes, note };
    if (levelAfter !== undefined && Number.isFinite(levelAfter)) {
      log.levelAfter = Math.min(5, Math.max(1, Math.round(levelAfter)));
    }
    out.push(log);
    if (out.length >= 100) break;
  }
  return out;
}

/** @returns {{ ok: true, skill: object } | { ok: false, error: string }} */
export function validateExperienceSkillInput(raw, { requireId = true } = {}) {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Skill inválida." };
  const id = String(raw.id ?? "").trim();
  if (requireId && !id) return { ok: false, error: "id obrigatório." };
  const name = String(raw.name ?? "").trim();
  if (!name) return { ok: false, error: "name obrigatório." };
  let level = Math.round(Number(raw.level) || 1);
  if (level < 1) level = 1;
  if (level > 5) level = 5;
  const today = new Date().toISOString().slice(0, 10);
  const createdAt = String(raw.createdAt ?? raw.created_at ?? today).trim() || today;
  const updatedAt =
    String(raw.updatedAt ?? raw.updated_at ?? "").trim() || new Date().toISOString();
  const lastRaw = raw.lastPracticedAt ?? raw.last_practiced_at;
  const srcRaw = raw.roadmapSource ?? raw.roadmap_source;
  let roadmapSource = null;
  if (srcRaw && typeof srcRaw === "object") {
    const kind = srcRaw.kind;
    if (kind === "roadmap" || kind === "project" || kind === "guide") {
      const slug = String(srcRaw.slug ?? srcRaw.id ?? "").trim();
      const title = String(srcRaw.title ?? "").trim();
      if (slug && title) {
        roadmapSource = {
          kind,
          slug,
          title,
          url: String(srcRaw.url ?? "").trim(),
        };
      }
    }
  }
  return {
    ok: true,
    skill: {
      id: id || undefined,
      name,
      area: String(raw.area ?? "geral").trim() || "geral",
      level,
      goal: String(raw.goal ?? "").trim(),
      goalTargetLevel: (() => {
        const rawT = raw.goalTargetLevel ?? raw.goal_target_level;
        if (rawT === null || rawT === undefined || rawT === "") return null;
        let t = Math.round(Number(rawT) || 0);
        if (t < 1 || t > 5) return null;
        return t;
      })(),
      goalAchievedAt: (() => {
        const a = raw.goalAchievedAt ?? raw.goal_achieved_at;
        return a ? String(a) : null;
      })(),
      roadmapSource,
      active: raw.active !== false,
      createdAt,
      updatedAt,
      lastPracticedAt: lastRaw ? String(lastRaw) : null,
      logs: normalizeExperienceLogs(raw.logs),
    },
  };
}

function rowToExperienceSkill(row) {
  return {
    id: row.id,
    name: row.name,
    area: row.area ?? "geral",
    level: Number(row.level ?? 1),
    goal: row.goal ?? "",
    goalTargetLevel:
      row.goal_target_level === null || row.goal_target_level === undefined
        ? null
        : Number(row.goal_target_level),
    goalAchievedAt: row.goal_achieved_at ?? null,
    roadmapSource: row.roadmap_source ?? null,
    active: row.active !== false,
    createdAt: row.created_at ?? "",
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at ?? ""),
    lastPracticedAt: row.last_practiced_at ?? null,
    logs: normalizeExperienceLogs(row.logs),
  };
}

export async function listExperienceSkills(sql) {
  const rows = await sql`
    SELECT id, name, area, level, goal, goal_target_level, goal_achieved_at, roadmap_source, active, created_at, updated_at, last_practiced_at, logs
    FROM ph_experience_skills
    ORDER BY name ASC, id ASC
  `;
  return rows.map(rowToExperienceSkill);
}

export async function upsertExperienceSkill(sql, raw) {
  const v = validateExperienceSkillInput(raw, { requireId: true });
  if (!v.ok) throw new Error(v.error);
  const s = v.skill;
  const logsJson = JSON.stringify(s.logs ?? []);
  const sourceJson = s.roadmapSource ? JSON.stringify(s.roadmapSource) : null;
  const rows = await sql`
    INSERT INTO ph_experience_skills (
      id, name, area, level, goal, goal_target_level, goal_achieved_at, roadmap_source, active, created_at, updated_at, last_practiced_at, logs
    ) VALUES (
      ${s.id},
      ${s.name},
      ${s.area},
      ${s.level},
      ${s.goal},
      ${s.goalTargetLevel},
      ${s.goalAchievedAt},
      ${sourceJson}::jsonb,
      ${s.active},
      ${s.createdAt},
      now(),
      ${s.lastPracticedAt},
      ${logsJson}::jsonb
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      area = EXCLUDED.area,
      level = EXCLUDED.level,
      goal = EXCLUDED.goal,
      goal_target_level = EXCLUDED.goal_target_level,
      goal_achieved_at = EXCLUDED.goal_achieved_at,
      roadmap_source = EXCLUDED.roadmap_source,
      active = EXCLUDED.active,
      created_at = EXCLUDED.created_at,
      updated_at = now(),
      last_practiced_at = EXCLUDED.last_practiced_at,
      logs = EXCLUDED.logs
    RETURNING id, name, area, level, goal, goal_target_level, goal_achieved_at, roadmap_source, active, created_at, updated_at, last_practiced_at, logs
  `;
  return rowToExperienceSkill(rows[0]);
}

export async function upsertExperienceSkillsBatch(sql, skills) {
  if (!Array.isArray(skills)) throw new Error("skills deve ser um array.");
  const saved = [];
  for (const raw of skills) {
    const v = validateExperienceSkillInput(raw, { requireId: true });
    if (!v.ok) throw new Error(v.error);
    saved.push(await upsertExperienceSkill(sql, v.skill));
  }
  return saved;
}

export async function deleteExperienceSkill(sql, id) {
  const sid = String(id || "").trim();
  if (!sid) throw new Error("id obrigatório.");
  const rows = await sql`
    DELETE FROM ph_experience_skills WHERE id = ${sid}
    RETURNING id
  `;
  return { deleted: rows.length > 0, id: sid };
}

function rowToCatalogItem(row) {
  return {
    kind: row.kind,
    id: row.id,
    title: row.title ?? "",
    shortTitle: row.short_title || row.title || "",
    description: row.description ?? "",
    url: row.url ?? "",
    updatedAt: row.updated_at_src ?? null,
  };
}

export async function countCatalogItems(sql) {
  const rows = await sql`SELECT COUNT(*)::int AS n FROM ph_experience_catalog_items`;
  return Number(rows[0]?.n ?? 0);
}

/**
 * @param {{ kind?: string, q?: string, limit?: number, offset?: number }} [opts]
 * @returns {Promise<{ items: object[], hasMore: boolean }>}
 */
export async function listCatalogItems(sql, { kind = "", q = "", limit = 48, offset = 0 } = {}) {
  const kindFilter = kind === "roadmap" || kind === "project" || kind === "guide" ? kind : "";
  const qTrim = String(q || "").trim().toLowerCase();
  const take = Math.min(200, Math.max(1, Number(limit) || 48));
  const skip = Math.max(0, Number(offset) || 0);
  const fetchN = take + 1;
  let rows;
  if (kindFilter && qTrim) {
    const like = `%${qTrim}%`;
    rows = await sql`
      SELECT id, kind, title, short_title, description, url, updated_at_src
      FROM ph_experience_catalog_items
      WHERE kind = ${kindFilter}
        AND (
          LOWER(title) LIKE ${like}
          OR LOWER(description) LIKE ${like}
          OR LOWER(id) LIKE ${like}
        )
      ORDER BY title ASC, id ASC
      LIMIT ${fetchN} OFFSET ${skip}
    `;
  } else if (kindFilter) {
    rows = await sql`
      SELECT id, kind, title, short_title, description, url, updated_at_src
      FROM ph_experience_catalog_items
      WHERE kind = ${kindFilter}
      ORDER BY title ASC, id ASC
      LIMIT ${fetchN} OFFSET ${skip}
    `;
  } else if (qTrim) {
    const like = `%${qTrim}%`;
    rows = await sql`
      SELECT id, kind, title, short_title, description, url, updated_at_src
      FROM ph_experience_catalog_items
      WHERE LOWER(title) LIKE ${like}
        OR LOWER(description) LIKE ${like}
        OR LOWER(id) LIKE ${like}
      ORDER BY title ASC, id ASC
      LIMIT ${fetchN} OFFSET ${skip}
    `;
  } else {
    rows = await sql`
      SELECT id, kind, title, short_title, description, url, updated_at_src
      FROM ph_experience_catalog_items
      ORDER BY title ASC, id ASC
      LIMIT ${fetchN} OFFSET ${skip}
    `;
  }
  const hasMore = rows.length > take;
  const slice = hasMore ? rows.slice(0, take) : rows;
  return { items: slice.map(rowToCatalogItem), hasMore };
}

export async function catalogCounts(sql) {
  const rows = await sql`
    SELECT kind, COUNT(*)::int AS n
    FROM ph_experience_catalog_items
    GROUP BY kind
  `;
  const out = { roadmap: 0, project: 0, guide: 0, total: 0 };
  for (const r of rows) {
    if (r.kind === "roadmap" || r.kind === "project" || r.kind === "guide") {
      out[r.kind] = Number(r.n || 0);
      out.total += Number(r.n || 0);
    }
  }
  return out;
}

export async function getCatalogMeta(sql) {
  const rows = await sql`
    SELECT id, list_synced_at, item_count
    FROM ph_experience_catalog_meta
    WHERE id = 'default'
    LIMIT 1
  `;
  if (!rows[0]) return { listSyncedAt: null, itemCount: 0 };
  const at = rows[0].list_synced_at;
  return {
    listSyncedAt:
      at instanceof Date ? at.toISOString() : at ? String(at) : null,
    itemCount: Number(rows[0].item_count ?? 0),
  };
}

/** @param {object[]} items normalized catalog items */
export async function replaceCatalogItems(sql, items) {
  if (!Array.isArray(items)) throw new Error("items deve ser um array.");
  const seen = new Set();
  const clean = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const id = String(raw.id || "").trim();
    const kind = raw.kind;
    const title = String(raw.title || "").trim();
    if (!id || !title || seen.has(id)) continue;
    if (kind !== "roadmap" && kind !== "project" && kind !== "guide") continue;
    seen.add(id);
    clean.push({
      id,
      kind,
      title,
      shortTitle: String(raw.shortTitle || title).trim(),
      description: String(raw.description || "").trim(),
      url: String(raw.url || "").trim(),
      updatedAt: raw.updatedAt ? String(raw.updatedAt) : null,
    });
  }

  // Replace atómico: limpa e reinsere em lotes (evita N round-trips e corridas)
  await sql`DELETE FROM ph_experience_catalog_items`;
  const chunkSize = 80;
  for (let i = 0; i < clean.length; i += chunkSize) {
    const chunk = clean.slice(i, i + chunkSize).map((item) => ({
      id: item.id,
      kind: item.kind,
      title: item.title,
      short_title: item.shortTitle,
      description: item.description,
      url: item.url,
      updated_at_src: item.updatedAt,
    }));
    if (chunk.length === 0) continue;
    await sql`INSERT INTO ph_experience_catalog_items ${sql(chunk)}`;
  }

  const count = await countCatalogItems(sql);
  await sql`
    INSERT INTO ph_experience_catalog_meta (id, list_synced_at, item_count)
    VALUES ('default', now(), ${count})
    ON CONFLICT (id) DO UPDATE SET
      list_synced_at = EXCLUDED.list_synced_at,
      item_count = EXCLUDED.item_count
  `;
  return { itemCount: count };
}

export async function getCatalogRoadmap(sql, slug) {
  const id = String(slug || "").trim();
  if (!id) return null;
  const rows = await sql`
    SELECT slug, title, description, url, topics, synced_at
    FROM ph_experience_catalog_roadmaps
    WHERE slug = ${id}
    LIMIT 1
  `;
  if (!rows[0]) return null;
  const r = rows[0];
  const topics = Array.isArray(r.topics) ? r.topics : [];
  return {
    slug: r.slug,
    title: r.title || r.slug,
    description: r.description || "",
    url: r.url || "",
    topics,
    syncedAt:
      r.synced_at instanceof Date
        ? r.synced_at.toISOString()
        : r.synced_at
          ? String(r.synced_at)
          : null,
  };
}

export async function upsertCatalogRoadmap(sql, detail) {
  const slug = String(detail?.slug || "").trim();
  if (!slug) throw new Error("slug obrigatório.");
  const topicsJson = JSON.stringify(Array.isArray(detail.topics) ? detail.topics : []);
  await sql`
    INSERT INTO ph_experience_catalog_roadmaps (
      slug, title, description, url, topics, synced_at
    ) VALUES (
      ${slug},
      ${String(detail.title || slug).trim()},
      ${String(detail.description || "").trim()},
      ${String(detail.url || "").trim()},
      ${topicsJson}::jsonb,
      now()
    )
    ON CONFLICT (slug) DO UPDATE SET
      title = EXCLUDED.title,
      description = EXCLUDED.description,
      url = EXCLUDED.url,
      topics = EXCLUDED.topics,
      synced_at = now()
  `;
  return getCatalogRoadmap(sql, slug);
}
