import type { AppState } from "./types";
import { SCHEMA_VERSION } from "./types";
import { migrate } from "./persist";

const API_BASE = (import.meta.env.VITE_PH_API_URL as string | undefined)?.replace(/\/$/, "") || "";
const API_KEY = (import.meta.env.VITE_PH_API_KEY as string | undefined) || "";

function stateUrl() {
  return `${API_BASE}/api/state`;
}

function headers(json = false): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  if (API_KEY) h.Authorization = `Bearer ${API_KEY}`;
  return h;
}

export type RemoteLoad =
  | { ok: true; state: AppState; updatedAt: string; outdated: boolean }
  | { ok: false; empty?: boolean; reason: string };

export type RemotePush =
  | { ok: true; updatedAt: string }
  /** Outro aparelho gravou entretanto: vem a versão dele para juntar. */
  | { ok: false; conflict: true; state: AppState; updatedAt: string; reason: string }
  | { ok: false; conflict?: false; reason: string };

export async function fetchRemoteState(): Promise<RemoteLoad> {
  try {
    const res = await fetch(stateUrl(), { headers: headers(), credentials: "include" });
    if (res.status === 404) {
      const body = (await res.json().catch(() => ({}))) as { empty?: boolean };
      return { ok: false, empty: Boolean(body.empty), reason: "Sem snapshot na BD." };
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, reason: body.error || `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { state: AppState; updatedAt?: string };
    if (!data.state?.accounts) {
      return { ok: false, reason: "Resposta da API sem state válido." };
    }
    return {
      ok: true,
      outdated: Number(data.state.schemaVersion ?? 0) < SCHEMA_VERSION,
      state: migrate(data.state),
      updatedAt: String(data.updatedAt ?? ""),
    };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Falha de rede" };
  }
}

/** `baseUpdatedAt`: versão da nuvem de que esta partiu (`null` = ainda não havia nenhuma). */
export async function pushRemoteState(
  state: AppState,
  baseUpdatedAt: string | null,
): Promise<RemotePush> {
  try {
    const res = await fetch(stateUrl(), {
      method: "PUT",
      headers: headers(true),
      credentials: "include",
      body: JSON.stringify({ state, baseUpdatedAt }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      state?: AppState;
      updatedAt?: string;
    };
    if (res.status === 409 && body.state?.accounts) {
      return {
        ok: false,
        conflict: true,
        state: migrate(body.state),
        updatedAt: String(body.updatedAt ?? ""),
        reason: "Outro aparelho gravou entretanto.",
      };
    }
    if (!res.ok) return { ok: false, reason: body.error || `HTTP ${res.status}` };
    return { ok: true, updatedAt: String(body.updatedAt ?? "") };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Falha de rede" };
  }
}

export function remoteConfigured() {
  // Em dev com proxy Vite, API_BASE pode ser "" e /api funciona via proxy.
  return true;
}
