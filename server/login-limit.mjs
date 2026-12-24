/**
 * Entrada no painel com limite de tentativas: 8 falhadas por ligação em 15 minutos.
 * As funções da Vercel não partilham memória, por isso a contagem fica no Postgres; sem BD,
 * conta em memória, para nunca ficares fechado do lado de fora por uma falha da BD.
 */
import { createHash } from "node:crypto";
import {
  authConfigured,
  authProfile,
  createSessionToken,
  sessionCookieHeader,
  verifyCredentials,
} from "./auth.mjs";

export const MAX_ATTEMPTS = 8;
export const WINDOW_MIN = 15;
/** Travão geral, para quem muda de endereço a cada tentativa. */
const MAX_ATTEMPTS_TOTAL = 200;
const EVERYONE = "*";

const memory = new Map();

/** Conta em memória (desenvolvimento e falha da BD). */
export const memoryStore = {
  async hit(key) {
    const now = Date.now();
    const cur = memory.get(key);
    const next =
      cur && now - cur.since < WINDOW_MIN * 60_000
        ? { since: cur.since, count: cur.count + 1 }
        : { since: now, count: 1 };
    memory.set(key, next);
    return next.count;
  },
  async clear(key) {
    memory.delete(key);
  },
};

let tableReady = null;

export function sqlStore(sql) {
  tableReady ??= sql`
    CREATE TABLE IF NOT EXISTS ph_login_attempts (
      key TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      since TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `.catch((e) => {
    tableReady = null;
    throw e;
  });
  return {
    async hit(key) {
      await tableReady;
      // Conta e lê no mesmo comando: pedidos em paralelo não passam todos pelo limite.
      const rows = await sql`
        INSERT INTO ph_login_attempts AS a (key, attempts, since)
        VALUES (${key}, 1, now())
        ON CONFLICT (key) DO UPDATE SET
          attempts = CASE WHEN a.since < now() - make_interval(mins => ${WINDOW_MIN}::int)
            THEN 1 ELSE a.attempts + 1 END,
          since = CASE WHEN a.since < now() - make_interval(mins => ${WINDOW_MIN}::int)
            THEN now() ELSE a.since END
        RETURNING attempts
      `;
      return Number(rows[0]?.attempts ?? 1);
    },
    async clear(key) {
      await sql`DELETE FROM ph_login_attempts WHERE key = ${key}`;
    },
  };
}

function clientKey(req) {
  const fwd = req.headers?.["x-real-ip"] || req.headers?.["x-forwarded-for"] || "";
  const ip = String(fwd).split(",")[0].trim() || req.socket?.remoteAddress || "local";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

async function hit(store, key) {
  try {
    return await store.hit(key);
  } catch (e) {
    console.error("limite de entrada:", e.message || e);
    return memoryStore.hit(key);
  }
}

/** @returns {Promise<{ status: number, body: object, headers?: Record<string, string> }>} */
export async function attemptLogin(req, body, store) {
  if (!authConfigured()) {
    return { status: 503, body: { error: "Auth não configurada no servidor (AUTH_*)." } };
  }
  const key = clientKey(req);
  const [mine, everyone] = await Promise.all([hit(store, key), hit(store, EVERYONE)]);
  if (mine > MAX_ATTEMPTS || everyone > MAX_ATTEMPTS_TOTAL) {
    return {
      status: 429,
      body: { error: `Demasiadas tentativas. Espera ${WINDOW_MIN} minutos e tenta outra vez.` },
      headers: { "Retry-After": String(WINDOW_MIN * 60) },
    };
  }
  const login = String(body?.login ?? body?.email ?? body?.username ?? "").trim();
  const result = verifyCredentials(login, String(body?.password ?? ""));
  if (!result.ok) return { status: 401, body: { error: result.reason } };

  await store.clear(key).catch(() => {});
  const profile = authProfile();
  return {
    status: 200,
    body: { ok: true, user: { name: profile.name, email: profile.email } },
    headers: { "Set-Cookie": sessionCookieHeader(createSessionToken(result.user)) },
  };
}
