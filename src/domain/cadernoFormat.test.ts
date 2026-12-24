import { describe, expect, it } from "vitest";
import { htmlToMarkdown, markdownToHtml, stripRefLine } from "./cadernoFormat";

describe("cadernoFormat", () => {
  it("esconde marcas no HTML", () => {
    const html = markdownToHtml("## Plano\n\n**feito**");
    expect(html).toContain("<h2>");
    expect(html).toContain("<strong>feito</strong>");
    expect(html).not.toContain("##");
    expect(html).not.toContain("**");
  });

  it("volta de HTML para markdown com lista e tabela", () => {
    const md = htmlToMarkdown(
      "<h2>Plano</h2><ul><li>um</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>",
    );
    expect(md).toContain("## Plano");
    expect(md).toContain("· um");
    expect(md).toContain("| A | B |");
  });

  it("lista com letras", () => {
    const html = markdownToHtml("a. um\nb. dois");
    expect(html).toContain('type="a"');
    expect(htmlToMarkdown('<ol type="a"><li>um</li><li>dois</li></ol>')).toBe("a. um\nb. dois");
  });

  it("tira a linha da referência", () => {
    expect(stripRefLine("Nota\n↗ Contas · Eu\nresto", "Contas · Eu")).toBe("Nota\nresto");
  });
});
