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
import { longDatePt, projectsBrief } from "../domain/briefing";
import { useStore } from "../domain/store";
import { useTasks } from "../domain/tasksStore";
import { Briefing, useNow } from "./Briefing";
import { ProjectosAssistenteFab } from "../pages/ProjectosAssistente";
import { CadernoFab } from "./CadernoFab";
import { ModuleSwitch } from "./ModuleSwitch";

export function ProjectosShell({ children }: { children?: ReactNode }) {
  const { projects, syncStatus, syncError, pushNow } = useProjects();
  const { state } = useStore();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const navRef = useRef<HTMLElement>(null);
  const projectNav = projectNavFor(state);
  const { tasks } = useTasks();
  const now = useNow();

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

  /** No detalhe, a próxima acção do projecto já está no topo da página. */
  const brief = useMemo(() => {
    const seg = pathname.replace(/^\/projectos\/?/, "").split("/")[0];
    if (seg && !isProjectsNavSegment(seg, state)) return null;
    return projectsBrief(projects, tasks, entityFromProjectsPath(seg || undefined, state) ?? "all");
  }, [pathname, projects, tasks, state]);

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
              <p className="text-[0.8rem] text-ink/65">Projectos</p>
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
                    <span className="ml-1 num text-[0.8rem] opacity-60">{n}</span>
                  ) : null}
                </NavLink>
              );
            })}
          </nav>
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

      <main className="app-shell-main px-4 pb-32 pt-4 sm:px-12 sm:pb-24 sm:pt-8 lg:px-16">
        <div className="mx-auto max-w-7xl">
          {brief ? <Briefing brief={brief} kicker={longDatePt(now)} /> : null}
          {children ?? <Outlet />}
        </div>
      </main>

      <CadernoFab fabClassName="assistente-fab-projectos" />
      <ProjectosAssistenteFab />
    </div>
  );
}
