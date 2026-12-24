import { describe, expect, it } from "vitest";
import { applyPartyPayment, liquidityOf, partyOf } from "./engine";
import {
  applyEditMovement,
  filterMovements,
  insertMovementAt,
  matchesText,
  removeMovementAt,
  settleParty,
} from "./ledgerEdit";
import { seedState } from "./seed";
import type { AppState, Movement } from "./types";

const HOJE = "2026-12-23";
const conta = seedState().accounts.find((a) => a.entityId === "pessoal")!.id;

function estado(): AppState {
  const s = seedState();
  return {
    ...s,
    movements: [],
    accounts: s.accounts.map((a) => (a.id === conta ? { ...a, opening: 10_000 } : a)),
    parties: [
      { id: "ana", entityId: "pessoal", name: "Ana", side: "pagar", opening: 500, ownership: "own" },
    ],
  };
}
const gasto = (id: string, amount: number, at = "2026-12-01", note = ""): Movement => ({
  id,
  at,
  kind: "despesa",
  amount,
  from: { type: "liquidity", id: conta },
  to: { type: "world" },
  entityId: "pessoal",
  envelopeId: "operacional",
  note,
});

describe("corrigir o registo", () => {
  it("muda valor, data e nota no mesmo sítio e recalcula o saldo", () => {
    const s = { ...estado(), movements: [gasto("b", 100), gasto("a", 200)] };
    const r = applyEditMovement(s, "b", { amount: 80, at: "2026-12-05", note: "luz" }, HOJE);
    if (!r.ok) throw new Error(r.reason);
    expect(r.state.movements.map((m) => m.id)).toEqual(["b", "a"]);
    expect(r.state.movements[0]).toMatchObject({ amount: 80, at: "2026-12-05", note: "luz" });
    expect(liquidityOf(r.state, conta)).toBe(9_720);
  });

  it("recusa valor inválido sem mexer no estado", () => {
    const s = { ...estado(), movements: [gasto("a", 200)] };
    expect(applyEditMovement(s, "a", { amount: 900 }, HOJE).ok).toBe(false);
    expect(applyEditMovement(s, "a", { amount: 0 }, HOJE).ok).toBe(false);
    expect(applyEditMovement(s, "nada", { amount: 5 }, HOJE).ok).toBe(false);
  });

  it("corrige uma despesa antiga sem bolso, mas não tira o bolso a quem o tem", () => {
    const antiga = { ...gasto("a", 101), envelopeId: undefined };
    const s = { ...estado(), movements: [antiga, gasto("b", 5)] };
    const r = applyEditMovement(s, "a", { amount: 777, envelopeId: undefined }, HOJE);
    expect(r.ok && r.state.movements[0]!.amount).toBe(777);
    expect(applyEditMovement(s, "b", { envelopeId: undefined }, HOJE).ok).toBe(false);
  });

  it("apagar e anular repõe tudo igual", () => {
    const s = { ...estado(), movements: [gasto("b", 1), gasto("a", 2)] };
    const t = removeMovementAt(s, "a")!;
    expect(insertMovementAt(t.state, t.movement, t.index, HOJE)).toEqual(s);
  });
});

describe("dívidas saldadas", () => {
  function paga() {
    const r = applyPartyPayment(estado(), { partyId: "ana", accountId: conta, amount: 500, id: "p1", at: HOJE });
    if (!r.ok) throw new Error(r.reason);
    return settleParty(r.state, "ana", HOJE);
  }

  it("ficam no histórico com o total pago", () => {
    const s = paga();
    expect(s.parties).toHaveLength(0);
    expect(s.settledParties?.[0]).toMatchObject({ id: "ana", paid: 500, at: HOJE });
  });

  it("voltam se o pagamento for apagado ou reduzido, e saldam ao anular", () => {
    const s = paga();
    const t = removeMovementAt(s, "p1")!;
    expect(partyOf(t.state, "ana")).toBe(500);
    expect(t.state.settledParties).toHaveLength(0);
    expect(insertMovementAt(t.state, t.movement, t.index, HOJE).settledParties).toHaveLength(1);
    const e = applyEditMovement(s, "p1", { amount: 300 }, HOJE);
    if (!e.ok) throw new Error(e.reason);
    expect(partyOf(e.state, "ana")).toBe(200);
  });
});

describe("procurar", () => {
  it("ignora acentos e exige todas as palavras", () => {
    expect(matchesText("alimentacao dez", "Alimentação de Dezembro")).toBe(true);
    expect(matchesText("alimentacao jan", "Alimentação de Dezembro")).toBe(false);
  });

  it("combina texto, mês e grupo", () => {
    const list = [gasto("a", 100, "2026-12-01", "luz"), gasto("b", 100, "2026-11-01", "luz")];
    const got = filterMovements(list, { query: "LUZ", month: "2026-12", group: "despesas" }, () => "");
    expect(got.map((m) => m.id)).toEqual(["a"]);
    expect(filterMovements(list, { query: "", month: "", group: "entradas" }, () => "")).toEqual([]);
  });
});
