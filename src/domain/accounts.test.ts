import { describe, expect, it } from "vitest";
import { applyAddAccount, applyRemoveAccount } from "./accounts";
import { applyAddMovement, liquidityByEntity, liquidityOf, personalOwnLiquidity } from "./engine";
import { formatMoney } from "./money";
import { migrate } from "./persist";
import { seedState } from "./seed";

describe("contas com moeda e aplicativo", () => {
  it("acrescenta uma conta em USD sem a somar ao total em Kz", () => {
    const before = personalOwnLiquidity(seedState());
    const added = applyAddAccount(seedState(), {
      entityId: "pessoal",
      name: "Airtm",
      kind: "aplicativo",
      app: "Airtm",
      currency: "USD",
      opening: 40,
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(liquidityOf(added.state, added.id)).toBe(40);
    expect(personalOwnLiquidity(added.state)).toBe(before);
    expect(liquidityByEntity(added.state, "pessoal")).toBe(liquidityByEntity(seedState(), "pessoal"));
    expect(formatMoney(40, "USD")).toContain("USD");
  });

  it("recusa transferência entre moedas diferentes", () => {
    const added = applyAddAccount(seedState(), {
      entityId: "pessoal",
      name: "PayPay",
      kind: "aplicativo",
      app: "PayPay",
      currency: "USD",
      opening: 20,
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const moved = applyAddMovement(added.state, {
      at: "2026-12-25",
      kind: "transferencia",
      amount: 5,
      from: { type: "liquidity", id: added.id },
      to: { type: "liquidity", id: "bai" },
      entityId: "pessoal",
    });
    expect(moved.ok).toBe(false);
  });

  it("contas antigas ficam em Kz", () => {
    const legacy = seedState();
    legacy.accounts = legacy.accounts.map(({ currency: _c, app: _a, ...a }) => a);
    const next = migrate(legacy);
    expect(next.accounts.every((a) => a.currency === "AOA")).toBe(true);
  });

  it("só remove uma conta nova sem movimentos", () => {
    const added = applyAddAccount(seedState(), {
      entityId: "pessoal",
      name: "VISA",
      kind: "cartao",
      app: "VISA",
      currency: "USD",
      opening: 0,
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const removed = applyRemoveAccount(added.state, added.id);
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(removed.state.accounts.some((a) => a.id === added.id)).toBe(false);
  });
});
