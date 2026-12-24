import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanLesson, generateLesson, normalizeSubject } from "./licoes.mjs";

const RAW = {
  title: "Present perfect",
  idea: "Liga o passado ao presente.",
  example: "I have lived here since 2020.",
  question: "Qual está certa?",
  correct: "I have worked here for two years.",
  wrong: ["I work here since two years.", "I am working here since two years."],
  why: "Começou antes e continua.",
};

describe("cleanLesson", () => {
  it("a resposta certa acompanha a posição sorteada", () => {
    for (const r of [0, 0.5, 0.99]) {
      const l = cleanLesson(RAW, () => r);
      expect(l.options).toHaveLength(3);
      expect(l.options[l.correct]).toBe(RAW.correct);
    }
  });

  it("recusa lições incompletas ou com opções repetidas", () => {
    expect(cleanLesson({ ...RAW, idea: " " })).toBeNull();
    expect(cleanLesson({ ...RAW, wrong: ["uma só"] })).toBeNull();
    expect(cleanLesson({ ...RAW, wrong: [RAW.correct.toUpperCase(), "outra"] })).toBeNull();
    expect(cleanLesson(null)).toBeNull();
  });
});

describe("generateLesson", () => {
  let key;
  beforeEach(() => {
    key = process.env.GROQ_API_KEY;
    process.env.GROQ_API_KEY = "teste";
  });
  afterEach(() => {
    if (key === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = key;
  });

  it("manda o nível e as lições já dadas", async () => {
    let prompt = "";
    const r = await generateLesson(
      { subject: { kind: "skill", name: "TypeScript", level: 2, goal: "Publicar" }, seen: ["Generics"] },
      async (args) => {
        prompt = args.prompt;
        return { object: RAW };
      },
    );
    expect(r.ok).toBe(true);
    expect(prompt).toContain("2 de 5");
    expect(prompt).toContain("- Generics");
  });

  it("não chama a IA sem assunto nem sem chave", async () => {
    const run = async () => {
      throw new Error("não devia chamar");
    };
    expect((await generateLesson({}, run)).error).toMatch(/assunto/);
    delete process.env.GROQ_API_KEY;
    expect((await generateLesson({ subject: { name: "x" } }, run)).configured).toBe(false);
  });

  it("uma falha da IA dá uma mensagem que se percebe", async () => {
    const r = await generateLesson({ subject: { name: "x" } }, async () => {
      throw new Error("429 rate limit org_123");
    });
    expect(r.ok).toBe(false);
    expect(r.error).not.toContain("org_123");
  });
});

it("normalizeSubject limita o nível e só o usa em competências", () => {
  expect(normalizeSubject({ kind: "skill", name: "A", level: 9 }).level).toBe(5);
  expect(normalizeSubject({ kind: "area", name: "A", level: 3 }).level).toBeNull();
  expect(normalizeSubject({ name: "" })).toBeNull();
});
