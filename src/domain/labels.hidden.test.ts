import { describe, expect, it } from "vitest";
import {
  isCompanyHidden,
  navLinksFor,
  redirectIfHiddenCompany,
  visibleCompanies,
} from "./labels";
import { seedState } from "./seed";
import { COMPANIES } from "./types";

describe("empresas ocultas (UI)", () => {
  it("visibleCompanies: 0 ocultas → activas", () => {
    const s = seedState();
    expect(visibleCompanies(s)).toEqual([...COMPANIES]);
  });

  it("visibleCompanies: 1 oculta", () => {
    const s = { ...seedState(), hiddenCompanyIds: ["picasso"] };
    expect(visibleCompanies(s)).toEqual(["cw", "rove", "ph"]);
    expect(isCompanyHidden(s, "picasso")).toBe(true);
    expect(isCompanyHidden(s, "cw")).toBe(false);
  });

  it("visibleCompanies: todas ocultas", () => {
    const s = { ...seedState(), hiddenCompanyIds: [...COMPANIES] };
    expect(visibleCompanies(s)).toEqual([]);
  });

  it("navLinksFor omite paths de empresas ocultas e mantém Eu/Contas/Bancos", () => {
    const s = { ...seedState(), hiddenCompanyIds: ["picasso", "ph"] };
    const links = navLinksFor(s);
    const tos = links.map((l) => l.to);
    expect(tos).toContain("/eu");
    expect(tos).toContain("/contas");
    expect(tos).toContain("/bancos");
    expect(tos).toContain("/pds");
    expect(tos).toContain("/plural");
    expect(tos).not.toContain("/picasso");
    expect(tos).not.toContain("/ph");
    expect(tos).not.toContain("/caderno");
  });

  it("redirectIfHiddenCompany só quando a rota é empresa oculta", () => {
    const s = { ...seedState(), hiddenCompanyIds: ["picasso"] };
    expect(redirectIfHiddenCompany("/picasso", s)).toBe("/eu");
    expect(redirectIfHiddenCompany("/pds", s)).toBeNull();
    expect(redirectIfHiddenCompany("/contas", s)).toBeNull();
  });

  it("estado sem hiddenCompanyIds trata como vazio", () => {
    const s = seedState();
    expect(visibleCompanies({ ...s, hiddenCompanyIds: [] })).toEqual([...COMPANIES]);
    expect(navLinksFor(s).some((l) => l.to === "/picasso")).toBe(true);
  });
});
