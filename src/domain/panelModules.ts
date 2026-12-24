/** Módulos do painel — troca rápida mesmo já dentro de outro menu. */

export type PanelModuleId = "financas" | "tarefas" | "projectos" | "experiencia" | "caderno";

export type PanelModule = {
  id: PanelModuleId;
  label: string;
  to: string;
};

export const PANEL_MODULES: PanelModule[] = [
  { id: "financas", label: "Finanças", to: "/eu" },
  { id: "tarefas", label: "Tarefas", to: "/tarefas" },
  { id: "projectos", label: "Projectos", to: "/projectos" },
  { id: "experiencia", label: "Experiência", to: "/experiencia" },
  { id: "caderno", label: "Caderno", to: "/caderno" },
];

const FINANCE_PREFIXES = [
  "/eu",
  "/definicao",
  "/orcamento",
  "/contas",
  "/bancos",
  "/pds",
  "/plural",
  "/picasso",
  "/ph",
  "/e/",
  "/analytics",
  "/movimentos",
  "/decisao",
  "/cw",
  "/rove",
] as const;

const LAST_KEY = "ph-module-last";
let memoryLast: Partial<Record<PanelModuleId, string>> = {};

export function isFinancePath(pathname: string): boolean {
  const p = pathname.replace(/\/$/, "") || "/";
  if (p === "/eu") return true;
  return FINANCE_PREFIXES.some((x) => (x.endsWith("/") ? p.startsWith(x) : p === x || p.startsWith(`${x}/`)));
}

export function moduleFromPath(pathname: string): PanelModuleId | null {
  const p = pathname.replace(/\/$/, "") || "/";
  if (p.startsWith("/tarefas")) return "tarefas";
  if (p.startsWith("/projectos")) return "projectos";
  if (p.startsWith("/experiencia")) return "experiencia";
  if (p.startsWith("/caderno")) return "caderno";
  if (isFinancePath(p)) return "financas";
  return null;
}

function readLast(): Partial<Record<PanelModuleId, string>> {
  try {
    if (typeof sessionStorage === "undefined") return memoryLast;
    const raw = sessionStorage.getItem(LAST_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Record<PanelModuleId, string>>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return memoryLast;
  }
}

function writeLast(next: Partial<Record<PanelModuleId, string>>) {
  memoryLast = next;
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(LAST_KEY, JSON.stringify(next));
    }
  } catch {
    /* private mode */
  }
}

/** Limpa o histórico de atalhos (testes). */
export function resetModuleLastPaths() {
  memoryLast = {};
  try {
    if (typeof sessionStorage !== "undefined") sessionStorage.removeItem(LAST_KEY);
  } catch {
    /* ignore */
  }
}

/** Guarda a última página de cada módulo, para o atalho voltar ao sítio. */
export function rememberModulePath(pathname: string, search = "") {
  const id = moduleFromPath(pathname);
  if (!id) return;
  const href = `${pathname}${search || ""}`;
  writeLast({ ...readLast(), [id]: href });
}

export function moduleHref(id: PanelModuleId): string {
  const fallback = PANEL_MODULES.find((m) => m.id === id)?.to ?? "/";
  const saved = readLast()[id];
  if (!saved) return fallback;
  const path = saved.split("?")[0] ?? saved;
  return moduleFromPath(path) === id ? saved : fallback;
}
