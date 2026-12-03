import { describe, expect, it } from "vitest";
import {
  buildExecutiveCards,
  companiesMonthMatrix,
  monthCloseChecklist,
  monthWindow,
  personalFlowSeries,
  shiftMonth,
} from "./analytics";
import { applyAddMovement } from "./engine";
import { seedState } from "./seed";

describe("analytics", () => {
  it("shiftMonth e monthWindow", () => {
    expect(shiftMonth("2026-11", -1)).toBe("2026-10");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthWindow("2026-11", 3)).toEqual(["2026-09", "2026-10", "2026-11"]);
  });

  it("personalFlowSeries inclui entradas do mês", () => {
    let s = seedState();
    s = { ...s, month: "2026-11" };
    const r = applyAddMovement(s, {
      at: "2026-11-05",
      kind: "receita",
      amount: 10_000,
      from: { type: "world" },
      to: { type: "liquidity", id: "bai" },
      entityId: "pessoal",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const series = personalFlowSeries(r.state, 2, "2026-11");
    expect(series).toHaveLength(2);
    expect(series[1]?.month).toBe("2026-11");
    expect(series[1]?.entradas).toBe(10_000);
  });

  it("companiesMonthMatrix tem uma linha por empresa", () => {
    const rows = companiesMonthMatrix(seedState());
    expect(rows.map((r) => r.entityId)).toEqual(["cw", "rove", "picasso", "ph"]);
    expect(rows.every((r) => typeof r.caixa === "number")).toBe(true);
  });

  it("buildExecutiveCards devolve no máximo 12 cartões com status", () => {
    const cards = buildExecutiveCards(seedState());
    expect(cards.length).toBeLessThanOrEqual(12);
    expect(cards.length).toBeGreaterThanOrEqual(10);
    expect(cards.every((c) => ["ok", "warn", "bad"].includes(c.status))).toBe(true);
    expect(cards.some((c) => c.id === "proprio")).toBe(true);
    expect(cards.some((c) => c.id === "mrr")).toBe(true);
    expect(cards.some((c) => c.id.startsWith("lucro-"))).toBe(true);
  });

  it("monthCloseChecklist cobre gaps do fecho", () => {
    const items = monthCloseChecklist(seedState());
    expect(items.map((i) => i.id)).toEqual([
      "alocar",
      "renda",
      "recorrentes",
      "plural-mrr",
      "atraso",
      "cc",
    ]);
  });
});
