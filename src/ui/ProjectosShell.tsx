import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { ENTITY } from "../domain/labels";
import {
  activeProjectCount,
  isProjectsNavSegment,
  PROJECT_NAV,
  projectsPathFor,
} from "../domain/projects";
import { useProjects } from "../domain/projectsStore";
import { Mark } from "./Page";

export function ProjectosShell({ children }: { children?: ReactNode }) {
  const { projects, syncStatus, syncError, pushNow } = useProjects();
  const { pathname } = useLocation();
  const navRef = useRef<HTMLElement>(null);

  /** No detalhe, destacar o âmbito do projecto no menu. */
  const detailNavPath = useMemo(() => {
    const seg = pathname.replace(/^\/projectos\/?/, "").split("/")[0];
    if (!seg || isProjectsNavSegment(seg)) return null;
    const project = projects.find((p) => p.id === seg);
    return project ? projectsPathFor(project.entityId) : null;
  }, [pathname, projects]);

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
            <span className="eyebrow mb-1.5">Projectos</span>
          </div>

          <nav
            ref={navRef}
            className="shell-nav mt-4 sm:mt-5"
            aria-label="Âmbito dos projectos"
          >
            {PROJECT_NAV.map((l) => {
              const n = activeProjectCount(projects, l.entityId);
              return (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.end}
                  className={({ isActive }) =>
                    isActive || detailNavPath === l.to
                      ? "nav-link nav-link-active"
                      : "nav-link"
                  }
                >
                  {l.label}
                  {n > 0 ? (
                    <span className="ml-1.5 num text-[0.65rem] text-ink/35">{n}</span>
                  ) : null}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="mx-auto mt-4 flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 sm:mt-6">
          <span className="hidden sm:inline-block">
            <Mark tone="ink" />
          </span>
          <span className="sep-line hidden min-w-[3rem] flex-1 sm:block" />
          <p className="app-shell-lede text-[0.75rem] leading-snug text-ink/45 sm:text-[0.78rem]">
            Contentores de trabalho por âmbito — Minhas + {ENTITY.cw.short}, {ENTITY.rove.short},{" "}
            {ENTITY.picasso.short}, {ENTITY.ph.short}. Ligados às Tarefas.
          </p>
          <button
            type="button"
            title={syncError || "Forçar gravação dos projectos na BD"}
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
            {syncStatus === "error" || syncStatus === "offline" ? (
              <>
                {" "}
                <button
                  type="button"
                  className="border-b border-rust/40 pb-px hover:border-rust"
                  onClick={() => void pushNow()}
                >
                  Tentar outra vez
                </button>
              </>
            ) : null}
          </p>
        ) : null}
      </header>

      <main className="app-shell-main px-4 pb-32 pt-5 sm:px-12 sm:pb-24 sm:pt-10 lg:px-16">
        <div className="mx-auto max-w-7xl">{children ?? <Outlet />}</div>
      </main>
    </div>
  );
}
