/**
 * Tira da lista local o que outro aparelho apagou: já não está na nuvem e aqui não há nada por
 * enviar. Com a nuvem vazia não se tira nada, para uma BD nova não limpar este aparelho.
 */
export function dropDeletedElsewhere<T extends { id: string }>(
  local: T[],
  remote: { id: string }[],
  dirty: ReadonlySet<string>,
): T[] {
  if (!remote.length) return local;
  const there = new Set(remote.map((r) => r.id));
  return local.filter((r) => there.has(r.id) || dirty.has(r.id));
}

/**
 * Aplica a resposta da nuvem. Um registo que mudou enquanto o envio ia a caminho fica como está
 * aqui e continua por enviar; `done` são os que ficaram mesmo gravados.
 */
export function settleSent<T extends { id: string; updatedAt: string }>(
  current: T[],
  sent: T[],
  saved: T[],
): { list: T[]; done: string[] } {
  const sentAt = new Map(sent.map((r) => [r.id, r.updatedAt]));
  const byId = new Map(saved.map((r) => [r.id, r]));
  const changed = new Set(
    current.filter((r) => sentAt.has(r.id) && sentAt.get(r.id) !== r.updatedAt).map((r) => r.id),
  );
  return {
    list: current.map((r) => (sentAt.has(r.id) && !changed.has(r.id) ? (byId.get(r.id) ?? r) : r)),
    done: sent.map((r) => r.id).filter((id) => !changed.has(id)),
  };
}

/** Quantos registos estão por enviar, segundo as marcas que cada módulo guarda. */
export function pendingCount(prefix: string, storage: Storage = localStorage): number {
  let n = 0;
  for (const suffix of ["dirty-v1", "pending-delete-v1"]) {
    try {
      const v = JSON.parse(storage.getItem(`${prefix}-${suffix}`) ?? "[]") as unknown;
      if (Array.isArray(v)) n += v.length;
    } catch {
      /* ignora */
    }
  }
  return n;
}
