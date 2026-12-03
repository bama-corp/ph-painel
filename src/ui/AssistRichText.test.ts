import { describe, expect, it } from "vitest";
import { parseAssistBlocks } from "./AssistRichText";

describe("parseAssistBlocks", () => {
  it("reconhece negrito, tabela e bars", () => {
    const raw = [
      "## Situação",
      "Caixa **forte**.",
      "",
      "| Métrica | Valor |",
      "| --- | ---: |",
      "| **Liquidez** | 1000 |",
      "",
      "```bars",
      "Liquidez|1000",
      "Gastável|200",
      "```",
    ].join("\n");
    const blocks = parseAssistBlocks(raw);
    expect(blocks.some((b) => b.type === "heading")).toBe(true);
    expect(blocks.some((b) => b.type === "table")).toBe(true);
    expect(blocks.some((b) => b.type === "bars")).toBe(true);
    const bars = blocks.find((b) => b.type === "bars");
    expect(bars?.type === "bars" && bars.items).toHaveLength(2);
  });
});
