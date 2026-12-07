import { describe, expect, it } from "vitest";
import {
  activeCompanies,
  applyAddCompany,
  applyArchiveCompany,
  applyRestoreCompany,
  applyUpdateCompany,
  SEED_COMPANIES,
} from "./companies";
import { navLinksFor, visibleCompanies } from "./labels";
import { migrate } from "./persist";
import { seedState } from "./seed";
import { SCHEMA_VERSION, type AppState } from "./types";

describe("CRUD empresas", () => {
  it("migrate preenche companies a partir do seed quando falta", () => {
    const base = seedState();
    const legacy = { ...base, schemaVersion: 29 } as AppState;
    delete (legacy as { companies?: unknown }).companies;

    const next = migrate(legacy);
    expect(next.schemaVersion).toBe(SCHEMA_VERSION);
    expect(next.companies.map((c) => c.id)).toEqual(SEED_COMPANIES.map((c) => c.id));
  });

  it("addCompany cria registo + conta caixa", () => {
    const s = seedState();
    const r = applyAddCompany(s, { short: "Nova Lda", full: "Nova Sociedade" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const c = r.state.companies.find((x) => x.id === r.id);
    expect(c?.short).toBe("Nova Lda");
    expect(c?.full).toBe("Nova Sociedade");
    expect(c?.path).toBe(`/e/${r.id}`);
    expect(c?.archived).toBeFalsy();
    const acct = r.state.accounts.find((a) => a.id === `${r.id}-caixa`);
    expect(acct?.entityId).toBe(r.id);
    expect(acct?.kind).toBe("caixa");
    expect(acct?.opening).toBe(0);
    expect(navLinksFor(r.state).some((l) => l.to === c!.path)).toBe(true);
  });

  it("updateCompany renomeia sem mudar id/path", () => {
    const s = seedState();
    const pathBefore = s.companies.find((c) => c.id === "picasso")!.path;
    const r = applyUpdateCompany(s, "picasso", { short: "Picasso", full: "Picasso Cafe" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const c = r.state.companies.find((x) => x.id === "picasso")!;
    expect(c.short).toBe("Picasso");
    expect(c.full).toBe("Picasso Cafe");
    expect(c.id).toBe("picasso");
    expect(c.path).toBe(pathBefore);
  });

  it("archive sem transferTo falha se houver saldo", () => {
    const s = seedState();
    const r = applyArchiveCompany(s, "ph");
    expect(r.ok).toBe(false);
  });

  it("archive transfere saldo e grava archivedSaldo; restore repõe", () => {
    const s = seedState();
    const archived = applyArchiveCompany(s, "ph", { transferTo: "picasso" });
    expect(archived.ok).toBe(true);
    if (!archived.ok) return;
    expect(activeCompanies(archived.state).some((c) => c.id === "ph")).toBe(false);
    expect(visibleCompanies(archived.state)).not.toContain("ph");
    expect(navLinksFor(archived.state).some((l) => l.to === "/ph")).toBe(false);
    expect(
      archived.state.movements.some(
        (m) => m.kind === "interempresa" && m.note?.includes("Arquivo «PH»"),
      ),
    ).toBe(true);
    const ph = archived.state.companies.find((c) => c.id === "ph")!;
    expect(ph.archivedSaldo).toBeGreaterThan(0);
    expect(ph.archivedSaldoTo).toBe("picasso");

    const bare = applyRestoreCompany(archived.state, "ph", { amount: 0 });
    expect(bare.ok).toBe(true);
    if (!bare.ok) return;
    expect(activeCompanies(bare.state).some((c) => c.id === "ph")).toBe(true);

    const restored = applyRestoreCompany(archived.state, "ph", {
      amount: ph.archivedSaldo,
      transferFrom: "picasso",
    });
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(activeCompanies(restored.state).some((c) => c.id === "ph")).toBe(true);
    expect(navLinksFor(restored.state).some((l) => l.to === "/ph")).toBe(true);
    expect(
      restored.state.movements.some(
        (m) => m.kind === "interempresa" && m.note?.includes("Reactivação «PH»"),
      ),
    ).toBe(true);
    const after = restored.state.companies.find((c) => c.id === "ph")!;
    expect(after.archivedSaldo).toBeUndefined();
    expect(after.archived).toBeFalsy();
  });

  it("restore com saldo exige origem", () => {
    const s = seedState();
    const archived = applyArchiveCompany(s, "ph", { transferTo: "picasso" });
    expect(archived.ok).toBe(true);
    if (!archived.ok) return;
    const ph = archived.state.companies.find((c) => c.id === "ph")!;
    const r = applyRestoreCompany(archived.state, "ph", { amount: ph.archivedSaldo });
    expect(r.ok).toBe(false);
  });

  it("addCompany rejeita short vazio", () => {
    const r = applyAddCompany(seedState(), { short: "  " });
    expect(r.ok).toBe(false);
  });
});
