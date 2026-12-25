/** Rascunho do Caderno — o texto por guardar fica no aparelho até Guardar. */

import type { NotebookRef } from "./types";

export const CADERNO_DRAFT_KEY = "ph-caderno-rascunho-v1";
export const CADERNO_DRAFT_EVENT = "ph-caderno-rascunho";

export type CadernoDraft = {
  text: string;
  title: string;
  body: string;
  refs: NotebookRef[];
  editingId: string | null;
};

export const EMPTY_CADERNO_DRAFT: CadernoDraft = {
  text: "",
  title: "",
  body: "",
  refs: [],
  editingId: null,
};

const REF_KINDS = new Set([
  "page",
  "task",
  "project",
  "routine",
  "skill",
  "party",
  "glossary",
  "link",
  "note",
]);

export function splitDraftText(raw: string): { title: string; body: string } {
  const t = raw.replace(/\r/g, "");
  const nl = t.indexOf("\n");
  if (nl < 0) return { title: t, body: "" };
  return { title: t.slice(0, nl), body: t.slice(nl + 1) };
}

export function composeDraftText(title: string, body: string): string {
  if (title && body) return `${title}\n${body}`;
  return title || body;
}

export function draftFromFab(text: string, refs: NotebookRef[], editingId: string | null): CadernoDraft {
  const split = splitDraftText(text);
  return { text, title: split.title, body: split.body, refs, editingId };
}

export function draftFromPage(
  title: string,
  body: string,
  refs: NotebookRef[],
  editingId: string | null,
): CadernoDraft {
  return { text: composeDraftText(title, body), title, body, refs, editingId };
}

export function draftHasContent(draft: CadernoDraft): boolean {
  return Boolean(draft.text.trim() || draft.title.trim() || draft.body.trim() || draft.refs.length || draft.editingId);
}

export function sameCadernoDraft(a: CadernoDraft, b: CadernoDraft): boolean {
  return (
    a.text === b.text &&
    a.title === b.title &&
    a.body === b.body &&
    a.editingId === b.editingId &&
    JSON.stringify(a.refs) === JSON.stringify(b.refs)
  );
}

function asRefs(raw: unknown): NotebookRef[] {
  if (!Array.isArray(raw)) return [];
  const out: NotebookRef[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const kind = String(r.kind ?? "");
    const id = String(r.id ?? "").trim();
    const label = String(r.label ?? "").trim();
    if (!REF_KINDS.has(kind) || !id || !label) continue;
    const href = typeof r.href === "string" && r.href.trim() ? r.href.trim() : undefined;
    out.push({ kind: kind as NotebookRef["kind"], id, label, href });
  }
  return out;
}

export function parseCadernoDraft(raw: unknown): CadernoDraft {
  if (!raw || typeof raw !== "object") return { ...EMPTY_CADERNO_DRAFT };
  const d = raw as Record<string, unknown>;
  const text = typeof d.text === "string" ? d.text : "";
  const title = typeof d.title === "string" ? d.title : "";
  const body = typeof d.body === "string" ? d.body : "";
  const editingId = typeof d.editingId === "string" && d.editingId.trim() ? d.editingId.trim() : null;
  const refs = asRefs(d.refs);
  if (text) {
    const split = splitDraftText(text);
    return {
      text,
      title: typeof d.title === "string" ? d.title : split.title,
      body: typeof d.body === "string" ? d.body : split.body,
      refs,
      editingId,
    };
  }
  if (title || body) return { text: composeDraftText(title, body), title, body, refs, editingId };
  return { text: "", title: "", body: "", refs, editingId };
}

export function readCadernoDraft(storage: Storage = localStorage): CadernoDraft {
  try {
    return parseCadernoDraft(JSON.parse(storage.getItem(CADERNO_DRAFT_KEY) ?? "null"));
  } catch {
    return { ...EMPTY_CADERNO_DRAFT };
  }
}

export function writeCadernoDraft(draft: CadernoDraft, storage: Storage = localStorage) {
  if (!draftHasContent(draft)) {
    storage.removeItem(CADERNO_DRAFT_KEY);
  } else {
    storage.setItem(CADERNO_DRAFT_KEY, JSON.stringify(draft));
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CADERNO_DRAFT_EVENT));
  }
}

export function clearCadernoDraft(storage: Storage = localStorage) {
  writeCadernoDraft({ ...EMPTY_CADERNO_DRAFT }, storage);
}
