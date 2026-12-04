import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { activeSkills, archivedSkills, isStaleSkill } from "../domain/experiencia";
import { useExperiencia } from "../domain/experienciaStore";
import { Mark } from "./Page";

export const EXPERIENCIA_NAV = [
  { to: "/experiencia", label: "Skills", end: true },
  { to: "/experiencia/roadmap", label: "Roadmap", end: true },
  { to: "/experiencia/biblioteca", label: "Biblioteca", end: true },
  { to: "/experiencia/arquivo", label: "Arquivo", end: true },
] as const;

export function ExperienciaShell({ children }: { children?: ReactNode }) {
  const { state, syncStatus, syncError, pushNow } = useExperiencia();
  const { pathname } = useLocation();
  const navRef = useRef<HTMLElement>(null);

  const activeN = useMemo(() => activeSkills(state).length, [state]);
  const staleN = useMemo(
    () => activeSkills(state).filter((s) => isStaleSkill(s)).length,
    [state],
  );
  const archivedN = useMemo(() => archivedSkills(state).length, [state]);

  useEffect(() => {
    const active = navRef.current?.querySelector(".nav-link-active");
    active?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [pathname]);

  const syncLabel =
    syncStatus === "synced"
      ? "Neon · sync"
      : syncStatus === "saving"
        ? "A gravar…"
        : syncStatus === "loading"
          ? "A carregar…"
          : syncStatus === "local"
            ? "Só local"
            : syncStatus === "offline"
              ? "Offline"
              : "Erro sync";

  return (
    <div className="min-h-screen">
      <header className="app-shell-header px-4 pt-5 sm:px-12 sm:pt-8 lg:px-16">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
            <NavLink
              to="/"
              className="brand inline-flex items-end gap-0.5 text-[1.85rem] text-ink transition-opacity hover:opacity-70 sm:-ml-0.5 sm:gap-1 sm:text-[2.35rem]"
              title="Voltar ao hub"
            >
              <span>PH</span>
              <img
                src="/logo.png?v=3"
                alt=""
                width={48}
                height={48}
                className="-ml-0.5 mb-[0.08em] h-[1.05em] w-auto shrink-0 select-none"
                decoding="async"
              />
            </NavLink>
            <span className="eyebrow mb-1.5">Experiência</span>
          </div>

          <nav
            ref={navRef}
            className="shell-nav mt-4 sm:mt-5"
            aria-label="Secções da Experiência"
          >
            {EXPERIENCIA_NAV.map((l) => {
              const count =
                l.to === "/experiencia"
                  ? activeN
                  : l.to === "/experiencia/arquivo"
                    ? archivedN
                    : l.to === "/experiencia/roadmap"
                      ? staleN
                      : 0;
              return (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.end}
                  className={({ isActive }) =>
                    isActive ? "nav-link nav-link-active" : "nav-link"
                  }
                >
                  {l.label}
                  {count > 0 ? (
                    <span className="ml-1.5 num text-[0.65rem] text-ink/35">{count}</span>
                  ) : null}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="mx-auto mt-4 flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 sm:mt-6">
          <span className="hidden sm:inline-block">
            <Mark tone="moss" />
          </span>
          <span className="sep-line hidden min-w-[3rem] flex-1 sm:block" />
          <p className="app-shell-lede text-[0.75rem] leading-snug text-ink/45 sm:text-[0.78rem]">
            Skills, práticas e roadmaps LLM. Separado das Hub Skills e das Finanças.
          </p>
          <button
            type="button"
            title={syncError || "Forçar sync Experiência"}
            onClick={() => void pushNow()}
            className={`text-[0.72rem] tracking-wide ${
              syncStatus === "error" || syncStatus === "local" || syncStatus === "offline"
                ? "text-rust"
                : "text-ink/40 hover:text-ink"
            }`}
          >
            {syncLabel}
          </button>
          <span className="hidden sm:inline-block">
            <Mark tone="soft" />
          </span>
        </div>
        {syncError ? (
          <p className="mx-auto mt-2 max-w-7xl text-sm text-rust" role="status">
            Sync: {syncError}
          </p>
        ) : null}
      </header>

      <main className="app-shell-main px-4 pb-32 pt-5 sm:px-12 sm:pb-24 sm:pt-10 lg:px-16">
        <div className="mx-auto max-w-7xl">{children ?? <Outlet />}</div>
      </main>
    </div>
  );
}
