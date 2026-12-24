import { describe, expect, it, beforeEach } from "vitest";
import {
  isFinancePath,
  moduleFromPath,
  moduleHref,
  rememberModulePath,
  resetModuleLastPaths,
} from "./panelModules";

describe("panelModules", () => {
  beforeEach(() => {
    resetModuleLastPaths();
  });

  it("reconhece o módulo a partir da rota", () => {
    expect(moduleFromPath("/eu")).toBe("financas");
    expect(moduleFromPath("/contas")).toBe("financas");
    expect(moduleFromPath("/tarefas/calendario")).toBe("tarefas");
    expect(moduleFromPath("/projectos/p-1")).toBe("projectos");
    expect(moduleFromPath("/experiencia/licoes")).toBe("experiencia");
    expect(moduleFromPath("/caderno")).toBe("caderno");
    expect(moduleFromPath("/")).toBeNull();
  });

  it("não trata o Caderno como Finanças", () => {
    expect(isFinancePath("/caderno")).toBe(false);
    expect(isFinancePath("/eu")).toBe(true);
  });

  it("volta à última página do módulo", () => {
    rememberModulePath("/contas");
    rememberModulePath("/tarefas/rotina");
    expect(moduleHref("financas")).toBe("/contas");
    expect(moduleHref("tarefas")).toBe("/tarefas/rotina");
    expect(moduleHref("projectos")).toBe("/projectos");
  });
});
