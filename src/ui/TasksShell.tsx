import { useEffect, useRef, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useStore } from "../domain/store";
import {
  entityFromTasksPath,
  openCount,
  TASK_ALERTS_NAV,
  TASK_CALENDAR_NAV,
  taskNavFor,
  TASK_ROUTINE_NAV,
  TASK_SYSTEM_NAV,
  tasksPathFor,
} from "../domain/tasks";
import { useTasks } from "../domain/tasksStore";
import { FloatingPomodoro } from "./FloatingPomodoro";
import { TarefasAssistenteFab } from "../pages/TarefasAssistente";

const TOOL_NAV = [TASK_CALENDAR_NAV, TASK_ROUTINE_NAV, TASK_ALERTS_NAV, TASK_SYSTEM_NAV] as const;

export function TasksShell({ children }: { children?: ReactNode }) {
  const { tasks, syncStatus, syncError, pushNow } = useTasks();
  const { state } = useStore();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const navRef = useRef<HTMLElement>(null);
  const taskNav = taskNavFor(state);
  const visibleCompanyLabels = taskNav
    .filter((l) => l.entityId !== "pessoal")
    .map((l) => l.label);

  useEffect(() => {
    const active = navRef.current?.querySelector(".nav-link-active, .app-seg-active");
    active?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [pathname]);

  useEffect(() => {
    const seg = pathname.replace(/^\/tarefas\/?/, "").split("/")[0];
    if (!seg || ["sistema", "calendario", "alertas", "rotina", "minhas"].includes(seg)) return;
    const entity = entityFromTasksPath(seg, state);
    if (entity === "pessoal") return;
    const hidden = (state.hiddenCompanyIds ?? []).includes(entity);
    const archived = (state.companies ?? []).find((c) => c.id === entity)?.archived;
    if (hidden || archived) {
      navigate(tasksPathFor("pessoal", state), { replace: true });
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

  return (
    <div className="min-h-screen">
      <header className="app-shell-header tasks-app-header px-4 pt-5 sm:px-12 sm:pt-8 lg:px-16">
        <div className="mx-auto max-w-7xl">
          {/* Desktop brand */}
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
            <span className="eyebrow mb-1.5">Tarefas</span>
          </div>

          {/* Mobile app bar */}
          <div className="flex items-center justify-between gap-3 sm:hidden">
            <div>
              <p className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">Tarefas</p>
              <h1 className="font-display text-[1.45rem] font-semibold tracking-tight text-ink">
                {taskNav.find((l) =>
                  l.to === "/tarefas" ? pathname === "/tarefas" || pathname === "/tarefas/" : pathname.startsWith(l.to),
                )?.label ??
                  TOOL_NAV.find((l) => pathname.startsWith(l.to))?.label ??
                  "Minhas"}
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

          {/* Âmbito — pills no mobile, nav-link no desktop */}
          <nav
            ref={navRef}
            className="app-seg-row mt-4 sm:shell-nav sm:mt-5"
            aria-label="Âmbito das tarefas"
          >
            {taskNav.map((l) => {
              const n = openCount(tasks, l.entityId);
              return (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.to === "/tarefas"}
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
                  {n > 0 ? (
                    <span className="ml-1 num text-[0.65rem] opacity-60">{n}</span>
                  ) : null}
                </NavLink>
              );
            })}
          </nav>

          <nav
            className="app-seg-row mt-2 sm:mt-3 sm:flex sm:flex-wrap sm:gap-x-5"
            aria-label="Ferramentas de tarefas"
          >
            {TOOL_NAV.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) =>
                  [
                    "app-seg app-seg-soft sm:nav-link",
                    isActive ? "app-seg-active sm:nav-link-active" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="mx-auto mt-4 hidden max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 sm:mt-6 sm:flex">
          <span className="mark hidden sm:inline-block" aria-hidden />
          <span className="sep-line hidden min-w-[3rem] flex-1 sm:block" />
          <p className="app-shell-lede text-[0.75rem] leading-snug text-ink/45 sm:text-[0.78rem]">
            Minhas{visibleCompanyLabels.length ? ` + ${visibleCompanyLabels.join(", ")}` : ""}.
            BD Neon própria (separada das Finanças).
          </p>
          <button
            type="button"
            title={syncError || "Forçar gravação na BD de tarefas"}
            onClick={() => void pushNow()}
            className={`text-[0.72rem] tracking-wide ${
              syncHot ? "text-rust" : "text-ink/40 hover:text-ink"
            }`}
          >
            {syncLabel}
          </button>
          <span className="mark mark-soft hidden sm:inline-block" aria-hidden />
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
        {children ?? <Outlet />}
      </main>

      <FloatingPomodoro />
      <TarefasAssistenteFab />
    </div>
  );
}
