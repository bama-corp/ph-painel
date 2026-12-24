/**
 * Coisas que viviam só neste browser (checklist, publicações feitas, atalhos, roadmaps…).
 * Cada módulo continua a ler e a gravar no localStorage; o StoreProvider copia-as para
 * `state.prefs`, que segue para a nuvem com o resto e junta-se entre aparelhos.
 */

export type Prefs = Record<string, unknown>;

export const PREF_CHECKLIST = "ph-definicao-checklist-v1";
export const PREF_ROADMAP = "ph-experiencia-roadmap-v1";
export const PREF_ROUTINE_HISTORY = "ph-rotinas-historico-v1";
export const PREF_LESSONS = "ph-licoes-v1";

export const CLOUD_PREF_KEYS = [
  PREF_CHECKLIST,
  PREF_ROADMAP,
  PREF_ROUTINE_HISTORY,
  PREF_LESSONS,
  "ph-experiencia-skill-roadmaps-v1",
  "ph-experiencia-areas-v1",
  "ph-postagem-done-v1",
  "ph-hub-skills-v1",
  "ph-tarefas-review-done-v1",
  "ph-tarefas-weekly-done-v1",
] as const;

/** Um plano gerado não se mistura com outro: fica um dos dois, inteiro. */
export const WHOLE_PREFS = new Set<string>([PREF_ROADMAP]);

/** Alguém gravou uma preferência neste aparelho. */
export const PREFS_SAVED_EVENT = "ph-prefs-gravadas";
/** Chegaram preferências da nuvem: as páginas abertas devem reler. */
export const PREFS_ARRIVED_EVENT = "ph-prefs-chegaram";

export function notifyPrefsSaved() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PREFS_SAVED_EVENT));
}

export function onPrefsArrived(fn: () => void): () => void {
  window.addEventListener(PREFS_ARRIVED_EVENT, fn);
  return () => window.removeEventListener(PREFS_ARRIVED_EVENT, fn);
}

export function readPrefs(storage: Storage = localStorage): Prefs {
  const out: Prefs = {};
  for (const key of CLOUD_PREF_KEYS) {
    try {
      const raw = storage.getItem(key);
      if (raw) out[key] = JSON.parse(raw) as unknown;
    } catch {
      /* valor estragado: ignora */
    }
  }
  return out;
}

/** Devolve true se alguma coisa mudou neste aparelho. */
export function writePrefs(prefs: Prefs | undefined, storage: Storage = localStorage): boolean {
  let changed = false;
  for (const key of CLOUD_PREF_KEYS) {
    const value = prefs?.[key];
    const next = value === undefined || value === null ? null : JSON.stringify(value);
    if (storage.getItem(key) === next) continue;
    if (next === null) storage.removeItem(key);
    else storage.setItem(key, next);
    changed = true;
  }
  return changed;
}
