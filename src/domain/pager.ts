/** Paginação 1 · 2 · 3 das listagens. Só contas; o componente vive em `ui/Pager`. */

export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}

export function clampPage(page: number, pages: number): number {
  return Math.min(Math.max(1, page), Math.max(1, pages));
}

/** Página onde está o índice (a partir de 0). */
export function pageOfIndex(index: number, size: number): number {
  return Math.floor(Math.max(0, index) / size) + 1;
}

/** Números a mostrar, no máximo cinco casas; `null` é a reticência. */
export function pageSlots(page: number, pages: number): (number | null)[] {
  if (pages <= 5) return Array.from({ length: pages }, (_, i) => i + 1);
  if (page <= 2) return [1, 2, 3, null, pages];
  if (page >= pages - 1) return [1, null, pages - 2, pages - 1, pages];
  return [1, null, page, null, pages];
}

/** Índice do único item que entrou na lista; -1 se entrou nenhum ou mais do que um. */
export function addedIndex(before: string[], after: string[]): number {
  if (after.length !== before.length + 1) return -1;
  const known = new Set(before);
  const fresh = after.filter((k) => !known.has(k));
  return fresh.length === 1 ? after.indexOf(fresh[0]!) : -1;
}
