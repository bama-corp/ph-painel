import { useEffect } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  moduleFromPath,
  moduleHref,
  PANEL_MODULES,
  rememberModulePath,
} from "../domain/panelModules";

/** Atalhos para os outros módulos, visíveis dentro de qualquer menu. */
export function ModuleSwitch() {
  const { pathname, search } = useLocation();
  const current = moduleFromPath(pathname);

  useEffect(() => {
    rememberModulePath(pathname, search);
  }, [pathname, search]);

  return (
    <nav className="module-switch" aria-label="Módulos do painel">
      {PANEL_MODULES.map((m) => {
        const active = current === m.id;
        return (
          <NavLink
            key={m.id}
            to={active ? `${pathname}${search}` : moduleHref(m.id)}
            className={`module-switch-link${active ? " is-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            {m.label}
          </NavLink>
        );
      })}
    </nav>
  );
}
