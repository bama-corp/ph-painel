import { KIND_LABEL } from "./engine";
import { kz } from "./money";
import { STORAGE_KEY } from "./persist";
import type { AppState, Movement } from "./types";

export const OFFLINE_META_KEY = "ph-painel-v3-offline-meta";
export const OFFLINE_LOG_KEY = "ph-painel-v3-offline-log";

const LOG_MAX = 40;

export type OfflineOccurrence = {
  id: string;
  at: string;
  label: string;
  detail?: string;
  movementId?: string;
  kind?: Movement["kind"];
  amount?: number;
};

export type OfflineMeta = {
  lastWriteAt: string | null;
  lastOccurrence: OfflineOccurrence | null;
  bytes: number;
  movements: number;
  schemaVersion: number | null;
};

function safeParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function summarizeMovement(m: Movement): OfflineOccurrence {
  const kindLabel = KIND_LABEL[m.kind] ?? m.kind;
  const label = `${kindLabel} · ${kz(m.amount)}`;
  const detail = [m.note?.trim(), m.at ? `data ${m.at}` : ""]
    .filter(Boolean)
    .join(" · ");
  return {
    id: `occ-${m.id}`,
    at: new Date().toISOString(),
    label,
    detail: detail || undefined,
    movementId: m.id,
    kind: m.kind,
    amount: m.amount,
  };
}

export function readOfflineMeta(): OfflineMeta {
  const meta = safeParse<Partial<OfflineMeta>>(localStorage.getItem(OFFLINE_META_KEY));
  const raw = localStorage.getItem(STORAGE_KEY);
  return {
    lastWriteAt: typeof meta?.lastWriteAt === "string" ? meta.lastWriteAt : null,
    lastOccurrence:
      meta?.lastOccurrence && typeof meta.lastOccurrence === "object"
        ? (meta.lastOccurrence as OfflineOccurrence)
        : null,
    bytes: raw ? new Blob([raw]).size : 0,
    movements:
      typeof meta?.movements === "number"
        ? meta.movements
        : (() => {
            const s = safeParse<AppState>(raw);
            return s?.movements?.length ?? 0;
          })(),
    schemaVersion:
      typeof meta?.schemaVersion === "number"
        ? meta.schemaVersion
        : safeParse<AppState>(raw)?.schemaVersion ?? null,
  };
}

export function readOfflineLog(): OfflineOccurrence[] {
  const list = safeParse<OfflineOccurrence[]>(localStorage.getItem(OFFLINE_LOG_KEY));
  return Array.isArray(list) ? list : [];
}

/** Grava o blob local + meta. Opcionalmente regista uma ocorrência (ex. movimento). */
export function writeOfflineSnapshot(
  state: AppState,
  occurrence?: OfflineOccurrence | null,
): OfflineMeta {
  const json = JSON.stringify(state);
  localStorage.setItem(STORAGE_KEY, json);
  const at = new Date().toISOString();
  const nextOcc = occurrence ?? readOfflineMeta().lastOccurrence;
  const meta: OfflineMeta = {
    lastWriteAt: at,
    lastOccurrence: nextOcc,
    bytes: new Blob([json]).size,
    movements: state.movements.length,
    schemaVersion: state.schemaVersion,
  };
  localStorage.setItem(OFFLINE_META_KEY, JSON.stringify(meta));

  if (occurrence) {
    const prev = readOfflineLog();
    const log = [occurrence, ...prev.filter((x) => x.id !== occurrence.id)].slice(0, LOG_MAX);
    localStorage.setItem(OFFLINE_LOG_KEY, JSON.stringify(log));
  }

  return meta;
}

export function formatOfflineWhen(iso: string | null): string {
  if (!iso) return "ainda sem gravação local";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-PT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatOfflineBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}
