import {
  Children,
  isValidElement,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { addedIndex, clampPage, pageCount, pageOfIndex, pageSlots } from "../domain/pager";

type PagerOptions = {
  /** Quando muda (filtro, separador…), volta à página 1. */
  resetKey?: string;
  /** Item que tem de estar à vista: abre a página dele. */
  focusKey?: string | null;
};

/**
 * Estado de uma lista paginada. Se entrar um item novo, abre a página dele,
 * para que o que acabaste de acrescentar ou mover não pareça ter desaparecido.
 */
export function usePager<T extends HTMLElement = HTMLDivElement>(
  keys: string[],
  size: number,
  { resetKey = "", focusKey = null }: PagerOptions = {},
) {
  const [wanted, setWanted] = useState(() =>
    focusKey ? pageOfIndex(keys.indexOf(focusKey), size) : 1,
  );
  const topRef = useRef<T>(null);
  const moved = useRef(false);
  const prev = useRef({ keys, resetKey, focusKey });
  const signature = keys.join("|");

  useLayoutEffect(() => {
    const before = prev.current;
    prev.current = { keys, resetKey, focusKey };
    const focusAt = focusKey ? keys.indexOf(focusKey) : -1;
    const focusIsNew =
      focusAt >= 0 && (before.focusKey !== focusKey || before.keys.indexOf(focusKey!) !== focusAt);
    if (focusIsNew) {
      setWanted(pageOfIndex(focusAt, size));
      return;
    }
    if (before.resetKey !== resetKey) {
      setWanted(1);
      return;
    }
    const added = addedIndex(before.keys, keys);
    if (added >= 0) setWanted(pageOfIndex(added, size));
    // `signature` representa `keys`, que é um array novo a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, resetKey, focusKey, size]);

  const pages = pageCount(keys.length, size);
  const page = clampPage(wanted, pages);
  const start = (page - 1) * size;

  // Só depois de um clique: se o topo da lista ficou para trás, volta a ele.
  useLayoutEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const top = topRef.current;
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: "start" });
  }, [page]);

  function go(next: number) {
    const target = clampPage(next, pages);
    if (target === page) return;
    moved.current = true;
    setWanted(target);
  }

  return { page, pages, start, end: start + size, go, topRef: topRef as RefObject<T> };
}

/** 1 · 2 · 3 — não aparece quando cabe tudo numa página. */
export function Pager({
  page,
  pages,
  onPage,
  total,
  size,
  label = "Páginas da lista",
  compact = false,
  disabled = false,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
  /** Sem total conhecido, o intervalo não se mostra. */
  total?: number;
  size?: number;
  label?: string;
  /** Colunas estreitas: só os números. */
  compact?: boolean;
  disabled?: boolean;
}) {
  if (pages <= 1) return null;
  const from = size ? (page - 1) * size + 1 : 0;
  return (
    <nav className={compact ? "pager pager-compact" : "pager"} aria-label={label}>
      <div className="pager-list">
        {compact ? null : (
          <button
            type="button"
            className="pager-btn"
            aria-label="Página anterior"
            disabled={disabled || page <= 1}
            onClick={() => onPage(page - 1)}
          >
            ‹
          </button>
        )}
        {pageSlots(page, pages).map((n, i) =>
          n === null ? (
            <span key={`gap-${i}`} className="pager-gap" aria-hidden>
              …
            </span>
          ) : (
            <button
              key={n}
              type="button"
              className={n === page ? "pager-btn pager-btn-on" : "pager-btn"}
              aria-label={`Página ${n} de ${pages}`}
              aria-current={n === page ? "page" : undefined}
              disabled={disabled}
              onClick={() => onPage(n)}
            >
              {n}
            </button>
          ),
        )}
        {compact ? null : (
          <button
            type="button"
            className="pager-btn"
            aria-label="Página seguinte"
            disabled={disabled || page >= pages}
            onClick={() => onPage(page + 1)}
          >
            ›
          </button>
        )}
      </div>
      {!compact && total && size ? (
        <p className="pager-range">
          {from}–{Math.min(total, from + size - 1)} de {total}
        </p>
      ) : null}
    </nav>
  );
}

/** `Children.toArray` prefixa as keys (`.$id`, `.0:$id`); aqui volta-se ao id. */
function childKey(child: ReactNode, i: number): string {
  if (!isValidElement(child) || child.key == null) return String(i);
  return String(child.key).replace(/^[^$]*\$/, "");
}

/** `<ul>` que se parte em páginas. Cada filho é um item e precisa de `key`. */
export function PagedList({
  children,
  size = 8,
  className,
  resetKey,
  focusKey,
  compact,
  label,
  onPageChange,
}: PagerOptions & {
  children: ReactNode;
  size?: number;
  className?: string;
  compact?: boolean;
  label?: string;
  onPageChange?: () => void;
}) {
  const items = Children.toArray(children);
  const { page, pages, start, end, go, topRef } = usePager(items.map(childKey), size, {
    resetKey,
    focusKey,
  });
  return (
    <div ref={topRef} className="min-w-0 scroll-mt-6">
      <ul className={className}>{items.slice(start, end)}</ul>
      <Pager
        page={page}
        pages={pages}
        total={items.length}
        size={size}
        compact={compact}
        label={label}
        onPage={(n) => {
          onPageChange?.();
          go(n);
        }}
      />
    </div>
  );
}
