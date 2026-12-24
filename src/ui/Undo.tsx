import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

type Offer = { id: number; label: string; undo: () => void };

const UndoContext = createContext<((label: string, undo: () => void) => void) | null>(null);

const SECONDS = 9;

/** `offer("Movimento apagado", () => …)` mostra o aviso com «Anular» durante uns segundos. */
export function useUndo() {
  const offer = useContext(UndoContext);
  if (!offer) throw new Error("useUndo fora do UndoProvider");
  return offer;
}

export function UndoProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<Offer | null>(null);
  const offer = useCallback((label: string, undo: () => void) => {
    setCurrent({ id: Date.now(), label, undo });
  }, []);

  useEffect(() => {
    if (!current) return;
    const t = window.setTimeout(() => setCurrent(null), SECONDS * 1000);
    return () => window.clearTimeout(t);
  }, [current]);

  return (
    <UndoContext.Provider value={offer}>
      {children}
      {current ? (
        <div
          role="status"
          className="fixed inset-x-3 bottom-[calc(0.75rem+var(--app-bottom-nav))] z-[65] mx-auto flex max-w-md items-center justify-between gap-3 bg-ink px-4 py-2 text-sm text-paper shadow-lg"
        >
          <span className="min-w-0 truncate">{current.label}</span>
          <button
            type="button"
            className="min-h-10 shrink-0 px-2 font-semibold underline underline-offset-4"
            onClick={() => {
              current.undo();
              setCurrent(null);
            }}
          >
            Anular
          </button>
        </div>
      ) : null}
    </UndoContext.Provider>
  );
}
