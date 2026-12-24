import { afterEach, describe, expect, it } from "vitest";
import { getSnapshot, putSnapshot, saveClientState } from "./db.mjs";
import { isSealed, openVault, sealVault } from "./vault-crypto.mjs";

/** Uma linha em memória que responde às quatro consultas de db.mjs. */
function fakeSql() {
  const db = { row: null, tick: Date.parse("2026-12-23T10:00:00.000Z") };
  const sql = async (parts, ...v) => {
    const q = parts.join("?");
    const write = (version, json) => {
      db.tick += 1000;
      db.row = {
        id: "default",
        schema_version: version,
        payload: JSON.parse(json),
        updated_at: new Date(db.tick),
      };
      return [db.row];
    };
    if (q.includes("SELECT")) return db.row ? [db.row] : [];
    if (q.includes("UPDATE ph_snapshots")) {
      const same = db.row && db.row.updated_at.toISOString() === new Date(v[3]).toISOString();
      return same ? write(v[0], v[1]) : [];
    }
    if (q.includes("DO NOTHING")) return db.row ? [] : write(v[1], v[2]);
    return write(v[1], v[2]);
  };
  return { sql, db };
}

const st = (x = {}) => ({ accounts: [], rules: {}, movements: [], bankVault: [], ...x });
const legacy = (incoming) => incoming;
const vault = [{ id: "b", name: "Banco", items: [{ id: "1", nip: "0000" }] }];
const ENV = ["VAULT_SECRET", "AUTH_SECRET", "VAULT_ENCRYPT", "VERCEL_ENV"];

afterEach(() => ENV.forEach((k) => delete process.env[k]));

describe("gravar o snapshot sem passar por cima de outro aparelho", () => {
  it("aceita quem parte da última versão e recusa quem parte de uma antiga", async () => {
    const { sql } = fakeSql();
    const first = await saveClientState(sql, { state: st(), baseUpdatedAt: null }, legacy);
    expect(first.status).toBe(200);
    const base = first.body.updatedAt;
    const pc = await saveClientState(sql, { state: st({ month: "pc" }), baseUpdatedAt: base }, legacy);
    expect(pc.status).toBe(200);
    const phone = await saveClientState(sql, { state: st({ month: "tel" }), baseUpdatedAt: base }, legacy);
    expect(phone.status).toBe(409);
    expect(phone.body.state.month).toBe("pc");
    expect(phone.body.updatedAt).toBe(pc.body.updatedAt);
  });

  it("recusa versão desconhecida e primeira gravação quando já há dados", async () => {
    const { sql } = fakeSql();
    await saveClientState(sql, { state: st(), baseUpdatedAt: null }, legacy);
    for (const baseUpdatedAt of ["", null]) {
      expect((await saveClientState(sql, { state: st(), baseUpdatedAt }, legacy)).status).toBe(409);
    }
  });

  it("um cliente antigo continua a gravar", async () => {
    const { sql } = fakeSql();
    await saveClientState(sql, { state: st() }, legacy);
    expect((await saveClientState(sql, { state: st({ month: "x" }) }, legacy)).status).toBe(200);
  });
});

describe("cofre cifrado", () => {
  it("só cifra em produção e volta igual", () => {
    process.env.AUTH_SECRET = "segredo";
    expect(sealVault(vault)).toBe(vault);
    process.env.VAULT_ENCRYPT = "1";
    const s = sealVault(vault);
    expect(isSealed(s)).toBe(true);
    expect(JSON.stringify(s)).not.toContain("Banco");
    expect(openVault(s)).toEqual(vault);
  });

  it("com outra chave sai vazio e gravar não o destrói", async () => {
    const { sql, db } = fakeSql();
    process.env.AUTH_SECRET = "certa";
    process.env.VAULT_ENCRYPT = "1";
    await putSnapshot(sql, st({ bankVault: vault }), 33);
    process.env.AUTH_SECRET = "errada";
    expect((await getSnapshot(sql)).payload.bankVault).toEqual([]);
    await putSnapshot(sql, st({ month: "novo" }), 33);
    expect(db.row.payload.month).toBe("novo");
    process.env.AUTH_SECRET = "certa";
    expect((await getSnapshot(sql)).payload.bankVault).toEqual(vault);
  });
});
