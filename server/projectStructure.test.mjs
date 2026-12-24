import { describe, expect, it } from "vitest";
import {
  cleanStructure,
  generateProjectStructure,
  generateProjectStructureOptions,
  templateStructure,
  templateStructureVariants,
} from "./projectStructure.mjs";

describe("projectStructure", () => {
  it("modelo local tem fases e tarefas", () => {
    const s = templateStructure({ name: "TCC", note: "Entregar em Junho" });
    expect(s.phases.length).toBeGreaterThanOrEqual(3);
    expect(s.phases[0].tasks.length).toBeGreaterThan(0);
  });

  it("sem objectivo, o modelo ancora no nome do projecto", () => {
    const s = templateStructure({ name: "App IPTV Rove+" });
    expect(s.phases[0].title).toContain("App IPTV Rove+");
    expect(s.phases[0].tasks[0]).toContain("App IPTV Rove+");
  });

  it("cleanStructure recusa vazio", () => {
    expect(cleanStructure({ phases: [{ title: "x", tasks: [] }] })).toBeNull();
  });

  it("sem IA devolve modelo", async () => {
    const key = process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEY;
    const r = await generateProjectStructure({ project: { name: "Site" } });
    if (key !== undefined) process.env.GROQ_API_KEY = key;
    expect(r.ok).toBe(true);
    expect(r.source).toBe("modelo");
  });

  it("devolve 5 variantes locais", () => {
    const v = templateStructureVariants({ name: "Portal" });
    expect(v).toHaveLength(5);
    expect(new Set(v.map((x) => x.id)).size).toBe(5);
  });

  it("sem IA devolve 5 opções", async () => {
    const key = process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEY;
    const r = await generateProjectStructureOptions({ project: { name: "App" } });
    if (key !== undefined) process.env.GROQ_API_KEY = key;
    expect(r.ok).toBe(true);
    expect(r.options).toHaveLength(5);
    expect(r.options.every((o) => o.structure?.phases?.length >= 2)).toBe(true);
  });
});