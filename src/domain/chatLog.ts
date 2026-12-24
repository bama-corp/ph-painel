/** Guarda a conversa do Auto neste aparelho, para não se perder ao mudar de página. */

export const CHAT_FINANCE_KEY = "ph-auto-conversa-v1";
export const CHAT_TASKS_KEY = "ph-auto-tarefas-conversa-v1";
export const CHAT_PROJECTS_KEY = "ph-auto-projectos-conversa-v1";
export const CHAT_EXPERIENCIA_KEY = "ph-auto-experiencia-conversa-v1";
const KEEP = 60;

type Msg = {
  id: string;
  kind: string;
  text: string;
  status?: string;
  title?: string;
  body?: string;
  proposal?: unknown;
  clarifyOptions?: unknown;
};

/** Uma proposta antiga não volta confirmável: os números já podem ser outros. */
export function loadChat<T extends Msg>(key: string, welcome: T, storage: Storage = localStorage): T[] {
  try {
    const list = JSON.parse(storage.getItem(key) ?? "[]") as T[];
    if (!Array.isArray(list)) return [welcome];
    const rest = list
      .filter((m) => m && typeof m.id === "string" && typeof m.text === "string" && m.kind !== "welcome")
      .map((m) =>
        m.status === "pending" || m.status === "clarify"
          ? {
              ...m,
              kind: "status",
              status: "skipped",
              text: `${m.text}\n\n(ficou por confirmar)`,
              title: undefined,
              body: undefined,
              proposal: undefined,
              clarifyOptions: undefined,
            }
          : m,
      );
    return [welcome, ...rest];
  } catch {
    return [welcome];
  }
}

export function saveChat(key: string, msgs: Msg[], storage: Storage = localStorage) {
  try {
    const rest = msgs.filter((m) => m.kind !== "welcome").slice(-KEEP);
    if (rest.length) storage.setItem(key, JSON.stringify(rest));
    else storage.removeItem(key);
  } catch {
    /* sem espaço: a conversa fica só no ecrã */
  }
}
