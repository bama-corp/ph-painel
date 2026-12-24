import { WHOLE_PREFS, type Prefs } from "./cloudPrefs";
import type { AppState } from "./types";

/**
 * Junta duas versões do estado financeiro a partir da última versão comum («base»).
 * Só mudou num lado → fica essa. Mudou nos dois → junta campo a campo e, no mesmo campo,
 * ganha este aparelho. Um registo apagado só volta se o outro lado o tiver alterado.
 */

type Row = { id: string } & Record<string, unknown>;

/** Campos que a migração recalcula sozinha: não contam como alteração do utilizador. */
const DERIVED = new Set(["schemaVersion", "asOf", "exportedAt"]);

/** Igualdade profunda; a ordem das chaves e os `undefined` não contam (o JSONB perde ambos). */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => sameData(v, b[i]));
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (!sameData(x[k], y[k])) return false;
  }
  return true;
}

export function sameState(a: AppState, b: AppState): boolean {
  if (a === b) return true;
  const x = a as unknown as Record<string, unknown>;
  const y = b as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (!DERIVED.has(k) && !sameData(x[k], y[k])) return false;
  }
  return true;
}

function isRows(v: unknown): v is Row[] {
  return (
    Array.isArray(v) &&
    v.every((r) => r !== null && typeof r === "object" && typeof (r as Row).id === "string")
  );
}

function isTexts(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string");
}

function mergeRow(base: Row | undefined, local: Row, remote: Row): Row {
  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const v = mergeValue(base?.[k], local[k], remote[k]);
    if (v !== undefined) out[k] = v;
  }
  return out as Row;
}

function mergeRows(base: Row[], local: Row[], remote: Row[]): Row[] {
  const baseById = new Map(base.map((r) => [r.id, r]));
  const localIds = new Set(local.map((r) => r.id));
  const remoteById = new Map(remote.map((r) => [r.id, r]));
  const out: Row[] = [];
  for (const row of local) {
    const other = remoteById.get(row.id);
    const before = baseById.get(row.id);
    if (other) out.push(sameData(row, other) ? row : mergeRow(before, row, other));
    // Apagado no outro lado: só fica se aqui foi criado ou alterado.
    else if (!before || !sameData(row, before)) out.push(row);
  }
  // De trás para a frente, para cada registo novo ficar na posição que tem no outro lado.
  for (let i = remote.length - 1; i >= 0; i--) {
    const row = remote[i]!;
    if (localIds.has(row.id)) continue;
    const before = baseById.get(row.id);
    if (before && sameData(row, before)) continue;
    const next = remote[i + 1];
    const at = next ? out.findIndex((r) => r.id === next.id) : -1;
    if (at >= 0) out.splice(at, 0, row);
    else out.push(row);
  }
  return out;
}

function mergeTexts(base: string[], local: string[], remote: string[]): string[] {
  const was = new Set(base);
  const here = new Set(local);
  const there = new Set(remote);
  return [...new Set([...local, ...remote])].filter((v) =>
    was.has(v) ? here.has(v) && there.has(v) : true,
  );
}

function mergeValue(base: unknown, local: unknown, remote: unknown): unknown {
  if (sameData(local, remote)) return local;
  if (sameData(local, base)) return remote;
  if (sameData(remote, base)) return local;
  if (isRows(local) && isRows(remote)) return mergeRows(isRows(base) ? base : [], local, remote);
  if (isTexts(local) && isTexts(remote)) {
    return mergeTexts(isTexts(base) ? base : [], local, remote);
  }
  return local;
}

function isMap(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Cada preferência junta-se à parte; as que são mapas, entrada a entrada. */
export function mergePrefs(base: Prefs = {}, local: Prefs = {}, remote: Prefs = {}): Prefs {
  const out: Prefs = {};
  for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const [b, l, r] = [base[k], local[k], remote[k]];
    const v =
      isMap(l) && isMap(r) && !WHOLE_PREFS.has(k)
        ? mergeRow((isMap(b) ? b : undefined) as Row | undefined, l as Row, r as Row)
        : mergeValue(b, l, r);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function mergeState(base: AppState, local: AppState, remote: AppState): AppState {
  const b = base as unknown as Record<string, unknown>;
  const l = local as unknown as Record<string, unknown>;
  const r = remote as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(r), ...Object.keys(l)])) {
    if (DERIVED.has(k)) {
      out[k] = l[k];
      continue;
    }
    if (k === "prefs") {
      out[k] = mergePrefs(base.prefs, local.prefs, remote.prefs);
      continue;
    }
    const v = mergeValue(b[k], l[k], r[k]);
    if (v !== undefined) out[k] = v;
  }
  // As percentagens somam 100: nunca se misturam, e o método acompanha-as.
  const mine = !sameData(local.rules, base.rules);
  out.rules = mine ? local.rules : remote.rules;
  out.budgetMethodId = mine ? local.budgetMethodId : remote.budgetMethodId;
  return out as unknown as AppState;
}
