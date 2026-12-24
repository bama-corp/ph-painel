import { EXPERIENCIA_KEY } from "./experiencia";
import { exportStateJson, importStateJson } from "./persist";
import { PROJECTS_STORAGE_KEY } from "./projects";
import { ROUTINES_STORAGE_KEY } from "./routines";
import { TASKS_STORAGE_KEY } from "./tasks";
import type { AppState } from "./types";

/** Uma cópia com tudo: finanças (com notas e preferências), tarefas, rotinas, projectos, skills. */

const KIND = "ph-painel-completo";
const BEFORE_IMPORT_KEY = "ph-antes-de-importar-v1";

type Row = { id: string } & Record<string, unknown>;
type ListName = "tarefas" | "rotinas" | "projectos" | "experiencia";

const LISTS: { name: ListName; label: string; key: string; dirty: string; deleted: string }[] = [
  {
    name: "tarefas",
    label: "Tarefas",
    key: TASKS_STORAGE_KEY,
    dirty: "ph-tarefas-dirty-v1",
    deleted: "ph-tarefas-pending-delete-v1",
  },
  {
    name: "rotinas",
    label: "Rotinas",
    key: ROUTINES_STORAGE_KEY,
    dirty: "ph-rotinas-dirty-v1",
    deleted: "ph-rotinas-pending-delete-v1",
  },
  {
    name: "projectos",
    label: "Projectos",
    key: PROJECTS_STORAGE_KEY,
    dirty: "ph-projectos-dirty-v1",
    deleted: "ph-projectos-pending-delete-v1",
  },
  {
    name: "experiencia",
    label: "Skills",
    key: EXPERIENCIA_KEY,
    dirty: "ph-experiencia-dirty-v1",
    deleted: "ph-experiencia-pending-delete-v1",
  },
];

export type Backup = {
  exportedAt: string;
  finance: AppState;
  /** Só existe nas cópias completas. */
  lists: Record<ListName, Row[]> | null;
};

function parse(raw: string | null): unknown {
  try {
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function rowsOf(v: unknown): Row[] {
  const list = Array.isArray(v) ? v : (v as { skills?: unknown } | null)?.skills;
  return Array.isArray(list)
    ? list.filter((r): r is Row => Boolean(r) && typeof (r as Row).id === "string")
    : [];
}

function readList(name: ListName, storage: Storage): Row[] {
  return rowsOf(parse(storage.getItem(LISTS.find((l) => l.name === name)!.key)));
}

export function buildBackupJson(state: AppState, storage: Storage = localStorage): string {
  return JSON.stringify({
    kind: KIND,
    exportedAt: new Date().toISOString(),
    finance: JSON.parse(exportStateJson(state)) as unknown,
    lists: Object.fromEntries(LISTS.map((l) => [l.name, readList(l.name, storage)])),
  });
}

/** Aceita a cópia completa e o ficheiro antigo, que só tinha Finanças. */
export function parseBackup(
  raw: string,
): { ok: true; backup: Backup } | { ok: false; reason: string } {
  const o = parse(raw) as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return { ok: false, reason: "O ficheiro não é uma cópia do painel." };
  const full = o.kind === KIND;
  const r = importStateJson(full ? JSON.stringify(o.finance) : raw);
  if (!r.ok) return { ok: false, reason: r.reason };
  const lists = full ? ((o.lists ?? {}) as Record<string, unknown>) : null;
  return {
    ok: true,
    backup: {
      exportedAt: String((full ? o.exportedAt : (o.exportedAt ?? o.asOf)) ?? ""),
      finance: r.state,
      lists: lists
        ? (Object.fromEntries(LISTS.map((l) => [l.name, rowsOf(lists[l.name])])) as Backup["lists"])
        : null,
    },
  };
}

export type BackupCount = { label: string; now: number; file: number | null };

/** O que há agora e o que vem no ficheiro, para decidir antes de importar. */
export function compareBackup(
  state: AppState,
  backup: Backup,
  storage: Storage = localStorage,
): BackupCount[] {
  const f = backup.finance;
  return [
    { label: "Movimentos", now: state.movements.length, file: f.movements.length },
    { label: "Contas", now: state.accounts.length, file: f.accounts.length },
    { label: "Dívidas e custódias", now: state.parties.length, file: f.parties.length },
    { label: "Notas", now: state.notes.length, file: f.notes.length },
    ...LISTS.map((l) => ({
      label: l.label,
      now: readList(l.name, storage).length,
      file: backup.lists ? backup.lists[l.name].length : null,
    })),
  ];
}

/**
 * Escreve as listas do ficheiro e marca-as para seguirem para a nuvem.
 * `exact` apaga o que não está na cópia (voltar atrás); sem ele, o que só existe aqui fica.
 */
export function restoreLists(
  lists: Record<ListName, Row[]>,
  { exact }: { exact: boolean },
  storage: Storage = localStorage,
) {
  const now = new Date().toISOString();
  for (const l of LISTS) {
    const file = lists[l.name];
    const ids = new Set(file.map((r) => r.id));
    const extra = readList(l.name, storage).filter((r) => !ids.has(r.id));
    const next = [...file.map((r) => ({ ...r, updatedAt: now })), ...(exact ? [] : extra)];
    const pending = rowIds(parse(storage.getItem(l.deleted))).filter((id) => !ids.has(id));
    const dirty = rowIds(parse(storage.getItem(l.dirty)));
    storage.setItem(
      l.key,
      JSON.stringify(l.name === "experiencia" ? { version: 1, skills: next } : next),
    );
    storage.setItem(l.dirty, JSON.stringify([...new Set([...dirty, ...ids])]));
    storage.setItem(
      l.deleted,
      JSON.stringify([...new Set([...pending, ...(exact ? extra.map((r) => r.id) : [])])]),
    );
  }
}

function rowIds(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/** Guarda o estado de agora, para a importação se poder anular mesmo depois de recarregar. */
export function keepBeforeImport(state: AppState, storage: Storage = localStorage): boolean {
  try {
    storage.setItem(BEFORE_IMPORT_KEY, buildBackupJson(state, storage));
    return true;
  } catch {
    return false;
  }
}

export function readBeforeImport(storage: Storage = localStorage): Backup | null {
  const raw = storage.getItem(BEFORE_IMPORT_KEY);
  if (!raw) return null;
  const r = parseBackup(raw);
  return r.ok ? r.backup : null;
}

export function dropBeforeImport(storage: Storage = localStorage) {
  storage.removeItem(BEFORE_IMPORT_KEY);
}

export function downloadBackup(state: AppState) {
  const url = URL.createObjectURL(new Blob([buildBackupJson(state)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `ph-painel-completo-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
