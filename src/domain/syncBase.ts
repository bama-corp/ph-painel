import { STORAGE_KEY } from "./persist";
import type { AppState } from "./types";

/** Última versão que este aparelho sabe estar na nuvem. É a base para juntar alterações. */
export type SyncBase = { at: string; state: AppState };

const BASE_KEY = `${STORAGE_KEY}-base`;
const BASE_AT_KEY = `${STORAGE_KEY}-base-at`;
const REPLACED_KEY = `${STORAGE_KEY}-antes-da-nuvem`;

export function readSyncBase(): SyncBase | null {
  try {
    const raw = localStorage.getItem(BASE_KEY);
    if (!raw) return null;
    const b = JSON.parse(raw) as SyncBase;
    return b?.state?.accounts ? { at: String(b.at ?? ""), state: b.state } : null;
  } catch {
    return null;
  }
}

/**
 * Grava a base deste separador ao lado do estado local. Dois separadores partilham o
 * localStorage; o estado e a base têm de vir sempre do mesmo.
 */
export function writeSyncBase(base: SyncBase | null) {
  try {
    if (!base) {
      localStorage.removeItem(BASE_KEY);
      localStorage.removeItem(BASE_AT_KEY);
      return;
    }
    if (localStorage.getItem(BASE_AT_KEY) === base.at && localStorage.getItem(BASE_KEY)) return;
    localStorage.setItem(BASE_KEY, JSON.stringify(base));
    localStorage.setItem(BASE_AT_KEY, base.at);
  } catch {
    // Sem espaço: melhor sem base (fica a da nuvem) do que uma base errada.
    localStorage.removeItem(BASE_KEY);
    localStorage.removeItem(BASE_AT_KEY);
  }
}

/** Sem base comum não dá para juntar: guarda-se o que cá estava antes de o trocar. */
export function keepReplaced(state: AppState) {
  try {
    localStorage.setItem(REPLACED_KEY, JSON.stringify(state));
  } catch {
    /* quota — best effort */
  }
}
