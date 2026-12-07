import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  activeProjectCount,
  entityFromProjectsPath,
  isProjectsNavSegment,
  projectNavFor,
  projectsPathFor,
} from "../domain/projects";
import { useProjects } from "../domain/projectsStore";
import { useStore } from "../domain/store";
import { Mark } from "./Page";

export function ProjectosShell({ children }: { children?: ReactNode }) {
  const { projects, syncStatus, syncError, pushNow } = useProjects();
  const { state } = useStore();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const navRef = useRef<HTMLElement>(null);
  const projectNav = projectNavFor(state);
  const visibleCompanyLabels = projectNav
    .filter((l) => l.entityId !== "all" && l.entityId !== "pessoal")
    .map((l) => l.label);

  /** No detalhe, destacar o âmbito do projecto no menu. */
  const detailNavPath = useMemo(() => {
    const seg = pathname.replace(/^\/projectos\/?/, "").split("/")[0];
    if (!seg || isProjectsNavSegment(seg)) return null;
    const project = projects.find((p) => p.id === seg);
    return project ? projectsPathFor(project.entityId) : null;
  }, [pathname, projects]);

  const detailProject = useMemo(() => {
    const seg = pathname.replace(/^\/projectos\/?/, "").split("/")[0];
    if (!seg || isProjectsNavSegment(seg)) return null;
    return projects.find((p) => p.id === seg) ?? null;
  }, [pathname, projects]);

  useEffect(() => {
    const active = navRef.current?.querySelector(".nav-link-active, .app-seg-active");
    active?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [pathname]);

  useEffect(() => {
    const seg = pathname.replace(/^\/projectos\/?/, "").split("/")[0];
    if (!seg || !isProjectsNavSegment(seg, state)) return;
    const entity = entityFromProjectsPath(seg, state);
    if (!entity || entity === "all" || entity === "pessoal") return;
    const hidden = (state.hiddenCompanyIds ?? []).includes(entity);
    const archived = (state.companies ?? []).find((c) => c.id === entity)?.archived;
    if (hidden || archived) {
      navigate(projectsPathFor("all", state), { replace: true });
    }
  }, [pathname, state, navigate]);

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

  const syncHot =
    syncStatus === "error" || syncStatus === "local" || syncStatus === "offline";

  const mobileTitle =
    detailProject?.name ??
    projectNav.find((l) =>
      l.end ? pathname === l.to || pathname === `${l.to}/` : pathname.startsWith(l.to),
    )?.label ??
    "Projectos";

  return (
    <div className="min-h-screen">
      <header className="app-shell-header projectos-app-header px-4 pt-5 sm:px-12 sm:pt-8 lg:px-16">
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
            <span className="eyebrow mb-1.5">Projectos</span>
          </div>

          <div className="flex items-center justify-between gap-3 sm:hidden">
            <div className="min-w-0">
              <p className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">Projectos</p>
              <h1 className="truncate font-display text-[1.45rem] font-semibold tracking-tight text-ink">
                {mobileTitle}
              </h1>
            </div>
            <button
              type="button"
              title={syncError || "Forçar sync"}
              onClick={() => void pushNow()}
              className={`min-h-10 shrink-0 text-[0.7rem] tracking-wide ${
                syncHot ? "text-rust" : "text-ink/40"
              }`}
            >
              {syncLabel}
            </button>
          </div>

          <nav
            ref={navRef}
            className="app-seg-row mt-4 sm:shell-nav sm:mt-5"
            aria-label="Âmbito dos projectos"
          >
            {projectNav.map((l) => {
              const n = activeProjectCount(projects, l.entityId);
              const active = detailNavPath === l.to;
              return (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.end}
                  className={({ isActive }) =>
                    [
                      "app-seg sm:nav-link",
                      isActive || active ? "app-seg-active sm:nav-link-active" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")
                  }
                >
                  {l.label}
                  {n > 0 ? (
                    <span className="ml-1 num text-[0.65rem] opacity-60">{n}</span>
                  ) : null}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="mx-auto mt-4 hidden max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 sm:mt-6 sm:flex">
          <span className="hidden sm:inline-block">
            <Mark tone="ink" />
          </span>
          <span className="sep-line hidden min-w-[3rem] flex-1 sm:block" />
          <p className="app-shell-lede text-[0.75rem] leading-snug text-ink/45 sm:text-[0.78rem]">
            Contentores de trabalho por âmbito — Minhas
            {visibleCompanyLabels.length ? ` + ${visibleCompanyLabels.join(", ")}` : ""}.
            Ligados às Tarefas.
          </p>
          <button
            type="button"
            title={syncError || "Forçar gravação dos projectos na BD"}
            onClick={() => void pushNow()}
            className={`text-[0.72rem] tracking-wide ${
              syncHot ? "text-rust" : "text-ink/40 hover:text-ink"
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

      <main className="app-shell-main px-4 pb-32 pt-4 sm:px-12 sm:pb-24 sm:pt-10 lg:px-16">
        <div className="mx-auto max-w-7xl">{children ?? <Outlet />}</div>
      </main>
    </div>
  );
}
