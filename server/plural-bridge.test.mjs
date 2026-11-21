import { describe, expect, it } from "vitest";
import {
  appendPluralPayment,
  mergePreservedPluralPayments,
} from "./plural-bridge.mjs";

function baseState() {
  return {
    schemaVersion: 26,
    accounts: [{ id: "rove-caixa", entityId: "rove", name: "Caixa", kind: "caixa", opening: 0 }],
    movements: [],
    roveClients: [
      {
        id: "plural-12",
        name: "Maria",
        product: "netflix",
        price: 5000,
        dueDay: 15,
        status: "em_atraso",
        lastPayment: null,
        nextPayment: null,
      },
    ],
    declared: { roveRevenue: 0, roveProfit: 0, salary: 0, cwRevenueJuly: 0 },
  };
}

describe("appendPluralPayment", () => {
  it("cria receita em rove-caixa e actualiza lastPayment", () => {
    const { state, recorded } = appendPluralPayment(baseState(), {
      amount: 5000,
      clientId: 12,
      clientName: "Maria",
      at: "2026-11-21",
      servico: "netflix",
    });
    expect(recorded).toBe(true);
    expect(state.movements).toHaveLength(1);
    expect(state.movements[0].kind).toBe("receita");
    expect(state.movements[0].entityId).toBe("rove");
    expect(state.movements[0].to).toEqual({ type: "liquidity", id: "rove-caixa" });
    expect(state.movements[0].clientId).toBe("plural-12");
    expect(state.movements[0].amount).toBe(5000);
    expect(state.roveClients[0].lastPayment).toBe("2026-11-21");
    expect(state.roveClients[0].status).toBe("ativo");
  });

  it("é idempotente no mesmo cliente+dia+valor", () => {
    const first = appendPluralPayment(baseState(), {
      amount: 5000,
      clientId: 12,
      clientName: "Maria",
      at: "2026-11-21",
    });
    const second = appendPluralPayment(first.state, {
      amount: 5000,
      clientId: 12,
      clientName: "Maria",
      at: "2026-11-21",
    });
    expect(second.recorded).toBe(false);
    expect(second.state.movements).toHaveLength(1);
  });
});

describe("mergePreservedPluralPayments", () => {
  it("reintroduz plural-pay em falta no PUT stale", () => {
    const existing = {
      movements: [
        {
          id: "plural-pay-12-20261121-500000",
          kind: "receita",
          amount: 5000,
          entityId: "rove",
        },
        { id: "m-local", kind: "despesa", amount: 100, entityId: "pessoal" },
      ],
    };
    const incoming = {
      movements: [{ id: "m-local", kind: "despesa", amount: 100, entityId: "pessoal" }],
    };
    const merged = mergePreservedPluralPayments(incoming, existing);
    expect(merged.movements.map((m) => m.id)).toEqual([
      "plural-pay-12-20261121-500000",
      "m-local",
    ]);
  });
});
