import { describe, expect, it } from "vitest";
import { mergeState, sameData, sameState } from "./mergeState";
import { seedState } from "./seed";
import type { AppState, Movement } from "./types";

const mov = (id: string, amount = 100, note = ""): Movement => ({
  id,
  at: "2026-12-20",
  kind: "despesa",
  amount,
  from: { type: "liquidity", id: "bai" },
  to: { type: "world" },
  entityId: "pessoal",
  note,
});

const base = (): AppState => ({ ...seedState(), movements: [mov("a"), mov("b")] });
const ids = (s: AppState) => s.movements.map((m) => m.id).sort();

describe("juntar alterações de dois aparelhos", () => {
  it("fica com os movimentos registados nos dois lados", () => {
    const b = base();
    const local = { ...b, movements: [...b.movements, mov("iphone")] };
    const remote = { ...b, movements: [...b.movements, mov("pc")] };
    expect(ids(mergeState(b, local, remote))).toEqual(["a", "b", "iphone", "pc"]);
  });

  it("mantém os mais recentes em cima", () => {
    const b = base();
    const local = { ...b, movements: [mov("iphone"), ...b.movements] };
    const remote = { ...b, movements: [mov("pc2"), mov("pc1"), ...b.movements] };
    expect(mergeState(b, local, remote).movements.map((m) => m.id)).toEqual([
      "iphone",
      "pc2",
      "pc1",
      "a",
      "b",
    ]);
  });

  it("respeita o que foi apagado em qualquer lado", () => {
    const b = base();
    const local = { ...b, movements: [mov("a")] };
    const remote = { ...b, movements: [mov("b"), mov("pc")] };
    expect(ids(mergeState(b, local, remote))).toEqual(["pc"]);
  });

  it("não apaga um registo que o outro lado alterou", () => {
    const b = base();
    const local = { ...b, movements: [mov("a")] };
    const remote = { ...b, movements: [mov("a"), mov("b", 250)] };
    expect(mergeState(b, local, remote).movements.find((m) => m.id === "b")?.amount).toBe(250);
  });

  it("junta campos diferentes do mesmo registo; no mesmo campo ganha este aparelho", () => {
    const b = base();
    const local = { ...b, movements: [mov("a", 100, "nota"), mov("b", 1)] };
    const remote = { ...b, movements: [mov("a", 300), mov("b", 2)] };
    const m = mergeState(b, local, remote).movements;
    expect(m.find((x) => x.id === "a")).toMatchObject({ amount: 300, note: "nota" });
    expect(m.find((x) => x.id === "b")?.amount).toBe(1);
  });

  it("nunca mistura percentagens", () => {
    const b = base();
    const mine = { obrigacoes: 50, reserva: 20, investimento: 10, despesas: 10, lazer: 10 };
    const theirs = { obrigacoes: 20, reserva: 20, investimento: 20, despesas: 20, lazer: 20 };
    const out = mergeState(
      b,
      { ...b, rules: mine, budgetMethodId: "custom" },
      { ...b, rules: theirs, budgetMethodId: "outro" },
    );
    expect(out.rules).toEqual(mine);
    expect(out.budgetMethodId).toBe("custom");
  });

  it("listas de ids juntam-se e um id retirado não volta", () => {
    const b = { ...base(), removedPartyIds: ["x", "y"] };
    const out = mergeState(
      b,
      { ...b, removedPartyIds: ["x", "y", "aqui"] },
      { ...b, removedPartyIds: ["y", "ali"] },
    );
    expect([...out.removedPartyIds].sort()).toEqual(["ali", "aqui", "y"]);
  });

  it("sem alterações locais fica igual ao remoto", () => {
    const b = base();
    const remote = { ...b, movements: [mov("pc")], month: "2027-01" };
    expect(sameState(mergeState(b, b, remote), remote)).toBe(true);
  });

  it("compara sem ligar à ordem das chaves nem a undefined", () => {
    expect(sameData({ a: 1, b: undefined, c: [1] }, { c: [1], a: 1 })).toBe(true);
    expect(sameData([1, 2], [2, 1])).toBe(false);
    expect(sameState({ ...base(), asOf: "2020-01-01" }, { ...base(), asOf: "2026-12-23" })).toBe(true);
  });
});
