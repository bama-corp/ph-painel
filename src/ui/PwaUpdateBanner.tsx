import { useEffect, useState } from "react";
import { setupPwa } from "../pwa";

/** Linha discreta quando há versão nova da PWA. */
export function PwaUpdateBanner() {
  const [reload, setReload] = useState<(() => void) | null>(null);

  useEffect(() => {
    setupPwa((doReload) => setReload(() => doReload));
  }, []);

  if (!reload) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-[var(--app-bottom-nav)] z-[60] border-t border-ink/15 bg-paper/95 px-4 py-3 backdrop-blur-sm sm:bottom-0 sm:px-8"
      role="status"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink/70">Há uma versão nova do painel.</p>
        <button
          type="button"
          className="border border-ink/20 px-3 py-1.5 text-[0.72rem] uppercase tracking-[0.12em] text-ink hover:border-ink hover:bg-ink hover:text-paper"
          onClick={() => reload()}
        >
          Actualizar app
        </button>
      </div>
    </div>
  );
}
