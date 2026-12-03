import { describe, expect, it } from "vitest";
import { coerceMarcoSuggestions } from "./experienciaMarcos";

describe("experienciaMarcos", () => {
  it("exige 4 títulos válidos", () => {
    expect(coerceMarcoSuggestions({ marcos: [{ title: "A", why: "x" }] })).toBeNull();
    const ok = coerceMarcoSuggestions({
      marcos: [
        { title: "Marco A", why: "rápido" },
        { title: "Marco B", why: "médio" },
        { title: "Marco C", why: "" },
        { title: "Marco D", why: "ambicioso" },
        { title: "Extra", why: "ignorar" },
      ],
    });
    expect(ok).toHaveLength(4);
    expect(ok?.[2]?.why).toBe("Próximo passo");
    expect(ok?.[3]?.title).toBe("Marco D");
  });
});
