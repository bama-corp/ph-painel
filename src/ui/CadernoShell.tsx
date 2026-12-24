import { type ReactNode } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../domain/authStore";
import { useStore } from "../domain/store";
import { CadernoFab } from "./CadernoFab";
import { ModuleSwitch } from "./ModuleSwitch";
import { useConfirm } from "./ConfirmDialog";

export function CadernoShell({ children }: { children?: ReactNode }) {
  const { reset, syncStatus, syncError, pushNow } = useStore();
  const { user, logout, configured } = useAuth();
  const navigate = useNavigate();
  const confirm = useConfirm();

  async function onLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  const syncLabel =
    syncStatus === "synced"
      ? "Guardado"
      : syncStatus === "saving"
        ? "A gravar…"
        : syncStatus === "loading" || syncStatus === "idle"
          ? "A carregar…"
          : syncStatus === "offline"
            ? "Offline"
            : "Erro a guardar";

  const syncHot = syncStatus === "error" || syncStatus === "offline";

  return (
    <div className="min-h-screen">
      <header className="app-shell-header px-4 pt-5 sm:px-12 sm:pt-8 lg:px-16">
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
            <span className="eyebrow mb-1.5">Painel</span>
            <div className="mb-1 ml-auto flex flex-wrap items-center justify-end gap-x-5 gap-y-1 text-sm text-ink/75">
              <button
                type="button"
                onClick={() => {
                  void confirm({
                    eyebrow: "Caderno",
                    title: "Repor o seed?",
                    body: "Volta ao snapshot de 19/08/2026. Os dados deste browser são apagados e a base é actualizada. Exporta o JSON no Caderno se quiseres guardar.",
                    confirmLabel: "Repor",
                  }).then((ok) => {
                    if (ok) reset();
                  });
                }}
                className="underline underline-offset-4 hover:text-rust"
              >
                Repor seed
              </button>
              <button
                type="button"
                title={syncError || "Gravar agora"}
                onClick={() => void pushNow()}
                className={syncHot ? "text-rust" : "hover:text-ink"}
              >
                {syncLabel}
              </button>
              {configured && user ? (
                <button type="button" onClick={() => void onLogout()} className="hover:text-ink" title={user.email}>
                  Sair
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 sm:hidden">
            <div className="min-w-0">
              <p className="text-[0.8rem] text-ink/65">Painel</p>
              <h1 className="truncate font-display text-[1.45rem] font-semibold tracking-tight text-ink">
                Caderno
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
        </div>
      </header>

      <main className="app-shell-main px-4 pb-32 pt-4 sm:px-12 sm:pb-24 sm:pt-8 lg:px-16">
        <div className="mx-auto max-w-7xl">{children ?? <Outlet />}</div>
      </main>

      <CadernoFab />
    </div>
  );
}
