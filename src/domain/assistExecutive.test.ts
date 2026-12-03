import { describe, expect, it } from "vitest";
import {
  answerExecutiveQuestion,
  isExecutiveQuery,
  scoreExecutiveTopic,
} from "./assistExecutive";
import { answerPanelQuestion } from "./assistPanel";
import { seedState } from "./seed";

describe("assistExecutive", () => {
  it("deteta perguntas executivas", () => {
    expect(isExecutiveQuery("Briefing executivo")).toBe(true);
    expect(isExecutiveQuery("Caixa 30/60/90")).toBe(true);
    expect(isExecutiveQuery("Inadimplência")).toBe(true);
    expect(isExecutiveQuery("bolsos")).toBe(false);
  });

  it("score escolhe tópico", () => {
    expect(scoreExecutiveTopic("simular reduzir 10% das despesas")?.topic).toBe("simulacao");
    expect(scoreExecutiveTopic("orçado vs realizado")?.topic).toBe("orcamento");
    expect(scoreExecutiveTopic("o que pagar esta semana")?.topic).toBe("pagar_semana");
  });

  it("briefing usa formato Situação → Ações", () => {
    const text = answerExecutiveQuestion("Briefing executivo", seedState());
    expect(text).toBeTruthy();
    expect(text!).toMatch(/Situação/);
    expect(text!).toMatch(/Evidências/);
    expect(text!).toMatch(/Ações recomendadas/);
    expect(text!).toMatch(/Deseja que eu transforme as ações/);
    expect(text!).toMatch(/Lacunas de dados/);
  });

  it("painel encaminha briefing para o executivo", () => {
    const text = answerPanelQuestion("saúde financeira", seedState());
    expect(text).toMatch(/Situação/);
  });

  it("caixa 30/60/90 menciona proxy", () => {
    const text = answerExecutiveQuestion("Analise o caixa dos próximos 30 60 90 dias", seedState());
    expect(text).toMatch(/30d/);
    expect(text).toMatch(/proxy/i);
  });
});
