import { useEffect, useMemo, useRef, type ReactNode } from "react";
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
import { TasksBrief } from "./TasksBrief";
import { useEventReminders } from "./useEventReminders";
import { CalendarAlertStrip } from "./CalendarUpcoming";
import { isEventTask } from "../domain/tasks";
import { TarefasAssistenteFab } from "../pages/TarefasAssistente";
import { CadernoFab } from "./CadernoFab";
import { ModuleSwitch } from "./ModuleSwitch";

const TOOLS_WITH_BRIEF = ["calendario", "rotina", "alertas"];

const TOOL_NAV = [TASK_CALENDAR_NAV, TASK_ROUTINE_NAV, TASK_ALERTS_NAV, TASK_SYSTEM_NAV] as const;

export function TasksShell({ children }: { children?: ReactNode }) {
  const { tasks, syncStatus, syncError, pushNow } = useTasks();
  const { state } = useStore();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const navRef = useRef<HTMLElement>(null);
  const taskNav = taskNavFor(state);
  const seg = pathname.replace(/^\/tarefas\/?/, "").split("/")[0] ?? "";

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

  const calendarEvents = useMemo(() => tasks.filter(isEventTask), [tasks]);
  useEventReminders(tasks);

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
            <button
              type="button"
              title={syncError || "Gravar agora"}
              onClick={() => void pushNow()}
              className={`mb-1 ml-auto text-sm ${syncHot ? "text-rust" : "text-ink/75 hover:text-ink"}`}
            >
              {syncLabel}
            </button>
          </div>

          {/* Mobile app bar */}
          <div className="flex items-center justify-between gap-3 sm:hidden">
            <div>
              <p className="text-[0.8rem] text-ink/65">Tarefas</p>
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
              className={`min-h-10 shrink-0 text-[0.82rem] tracking-wide ${
                syncHot ? "text-rust" : "text-ink/65"
              }`}
            >
              {syncLabel}
            </button>
          </div>

          <ModuleSwitch />

          {/* Âmbito — pills no mobile, nav-link no desktop */}
          <nav
            ref={navRef}
            className="app-seg-row mt-3 sm:shell-nav sm:mt-4"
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
                    <span className="ml-1 num text-[0.8rem] opacity-60">{n}</span>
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
        {/* A lista de tarefas põe o seu próprio ponto de situação, por baixo da linha de escrever. */}
        {TOOLS_WITH_BRIEF.includes(seg) ? (
          <div className="mx-auto max-w-7xl">
            <TasksBrief scope="pessoal" />
          </div>
        ) : null}
        {seg !== "calendario" && calendarEvents.length > 0 ? (
          <div className="mx-auto mb-4 max-w-7xl">
            <CalendarAlertStrip tasks={calendarEvents} financeState={state} />
          </div>
        ) : null}
        {children ?? <Outlet />}
      </main>

      <CadernoFab fabClassName="assistente-fab-tarefas" />
      <TarefasAssistenteFab />
    </div>
  );
}
