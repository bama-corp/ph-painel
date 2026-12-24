/** Ponte: o assistente confirma algo no sistema → o Caderno oferece anotar. */

import type { NotebookRef } from "./types";

export const CADERNO_REF_EVENT = "ph-caderno-ref";
const KEY = "ph-caderno-pending-ref";

export function rememberCadernoRef(ref: NotebookRef) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(ref));
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CADERNO_REF_EVENT, { detail: ref }));
  }
}

export function peekCadernoRef(): NotebookRef | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as NotebookRef;
    if (!r?.id || !r?.label) return null;
    return r;
  } catch {
    return null;
  }
}

export function clearCadernoRef() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}