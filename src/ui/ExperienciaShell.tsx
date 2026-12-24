import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { activeSkills, archivedSkills, isStaleSkill } from "../domain/experiencia";
import { useExperiencia } from "../domain/experienciaStore";
import { experienceBrief, longDatePt } from "../domain/briefing";
import { Briefing, useNow } from "./Briefing";
import { ExperienciaAssistenteFab } from "../pages/ExperienciaAssistente";
import { CadernoFab } from "./CadernoFab";
import { ModuleSwitch } from "./ModuleSwitch";

export const EXPERIENCIA_NAV = [
  { to: "/experiencia", label: "Skills", end: true },
  { to: "/experiencia/licoes", label: "Lições", end: true },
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
  const now = useNow();
  const quiet = /\/(biblioteca|arquivo|licoes)\/?$/.test(pathname);
  const brief = useMemo(() => (quiet ? null : experienceBrief(state, now)), [quiet, state, now]);
  const archivedN = useMemo(() => archivedSkills(state).length, [state]);

  useEffect(() => {
    const active = navRef.current?.querySelector(".nav-link-active, .app-seg-active");
    active?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [pathname]);

  const syncLabel =
    syncStatus === "synced"
      ? "Guardado"
      : syncStatus === "saving"
        ? "A gravar…"
        : syncStatus === "loading"
          ? "A carregar…"
          : syncStatus === "local"
            ? "Só local"
            : syncStatus === "offline"
              ? "Offline"
              : "Erro a guardar";

  const syncHot =
    syncStatus === "error" || syncStatus === "local" || syncStatus === "offline";

  const mobileTitle =
    EXPERIENCIA_NAV.find((l) =>
      l.end
        ? pathname === l.to || pathname === `${l.to}/`
        : pathname.startsWith(l.to),
    )?.label ?? "Experiência";

  return (
    <div className="min-h-screen">
      <header className="app-shell-header experiencia-app-header px-4 pt-5 sm:px-12 sm:pt-8 lg:px-16">
        <div className="mx-auto max-w-7xl">
          <div className="hidden flex-wrap items-end gap-x-4 gap-y-2 sm:flex">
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
            <button
              type="button"
              title={syncError || "Gravar agora"}
              onClick={() => void pushNow()}
              className={`mb-1 ml-auto text-sm ${syncHot ? "text-rust" : "text-ink/75 hover:text-ink"}`}
            >
              {syncLabel}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 sm:hidden">
            <div className="min-w-0">
              <p className="text-[0.8rem] text-ink/65">Experiência</p>
              <h1 className="truncate font-display text-[1.45rem] font-semibold tracking-tight text-ink">
                {mobileTitle}
              </h1>
            </div>
            <button
              type="button"
              title={syncError || "Forçar sync"}
              onClick={() => void pushNow()}
              className={`min-h-10 shrink-0 text-[0.82rem] tracking-wide ${
                syncHot ? "text-rust" : "text-ink/65"
              }`}
            >
              {syncLabel}
            </button>
          </div>

          <ModuleSwitch />

          <nav
            ref={navRef}
            className="app-seg-row mt-3 sm:shell-nav sm:mt-4"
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
                    [
                      "app-seg sm:nav-link",
                      isActive ? "app-seg-active sm:nav-link-active" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")
                  }
                >
                  {l.label}
                  {count > 0 ? (
                    <span className="ml-1 num text-[0.8rem] opacity-60">{count}</span>
                  ) : null}
                </NavLink>
              );
            })}
          </nav>
        </div>

        {syncError ? (
          <p className="mx-auto mt-2 max-w-7xl text-sm text-rust" role="status">
            Sync: {syncError}
          </p>
        ) : null}
      </header>

      <main className="app-shell-main experiencia-app-page px-4 pb-32 pt-4 sm:px-12 sm:pb-24 sm:pt-8 lg:px-16">
        <div className="mx-auto max-w-7xl">
          {brief ? <Briefing brief={brief} kicker={longDatePt(now)} /> : null}
          {children ?? <Outlet />}
        </div>
      </main>

      <CadernoFab fabClassName="assistente-fab-experiencia" />
      <ExperienciaAssistenteFab />
    </div>
  );
}
