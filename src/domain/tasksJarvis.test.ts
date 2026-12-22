import { describe, expect, it } from "vitest";
import { createTask } from "./tasks";
import {
  answerTasksJarvis,
  buildDailyPlan,
  capacityMin,
  formatFirstAction,
  isTasksJarvisQuery,
  scoreTasksJarvisTopic,
} from "./tasksJarvis";
import { interpretTasksChat } from "./tasksAssist";
import { todayYmd } from "./tasksReview";

const day = new Date("2026-12-23T12:00:00"); // quarta — negócios

function t(
  title: string,
  extra: Partial<Parameters<typeof createTask>[0]> = {},
) {
  return createTask({
    entityId: extra.entityId ?? "pessoal",
    title,
    status: extra.status ?? "para_fazer",
    ...extra,
  });
}

describe("Auto · Execução (JARVIS tarefas)", () => {
  it("não intercepta consultas simples", () => {
    expect(isTasksJarvisQuery("o que tenho hoje")).toBe(false);
    expect(isTasksJarvisQuery("inbox")).toBe(false);
    expect(isTasksJarvisQuery("atrasadas")).toBe(false);
  });

  it("deteta briefing, primeiro e organiza o dia", () => {
    expect(scoreTasksJarvisTopic("Briefing")?.topic).toBe("briefing");
    expect(scoreTasksJarvisTopic("o que devo fazer primeiro")?.topic).toBe("primeiro");
    expect(scoreTasksJarvisTopic("Organiza o meu dia")?.topic).toBe("dia");
    expect(scoreTasksJarvisTopic("Tenho tempo para mais tarefas hoje?")?.topic).toBe("tempo");
  });

  it("capacidade da rotina lê 2h e 30–60 min", () => {
    expect(capacityMin("2h")).toBe(120);
    expect(capacityMin("3–4h")).toBe(180);
    expect(capacityMin("30–60 min")).toBe(30);
  });

  it("primeiro explica urgência ≠ importância", () => {
    const tasks = [
      t("Pesquisar ferramentas", { quadrant: "agendar", due: "2027-06-01" }),
      t("Fechar IVA atrasado", {
        entityId: "cw",
        quadrant: "fazer",
        due: "2026-12-01",
        area: "financas",
      }),
    ];
    const text = formatFirstAction(tasks, day);
    expect(text).toMatch(/Fechar IVA/);
    expect(text).toMatch(/Urgência/);
    expect(text).toMatch(/Importância/);
    expect(text).toMatch(/Situação/);
  });

  it("organiza o dia gera patches e não grava sozinho", () => {
    const tasks = [
      t("TCC — arquitectura", {
        area: "academico",
        timeboxMin: 90,
        quadrant: "fazer",
      }),
      t("WhatsApp Business Plural", {
        entityId: "rove",
        area: "negocios",
        timeboxMin: 45,
        quadrant: "fazer",
      }),
    ];
    const plan = buildDailyPlan(tasks, day);
    expect(plan.text).toMatch(/ISPTEC/);
    expect(plan.text).toMatch(/arquitectura/);
    expect(plan.patches.length).toBeGreaterThan(0);
    const biz = plan.patches.find((p) => p.title.includes("WhatsApp"));
    expect(biz?.focusToday).not.toBe(true);
  });

  it("interpretTasksChat: briefing é info; organiza o dia é proposta batch", () => {
    const tasks = [
      t("Catálogo Plural", {
        entityId: "rove",
        area: "negocios",
        timeboxMin: 30,
        due: todayYmd(),
      }),
    ];
    const brief = interpretTasksChat("briefing", tasks);
    expect(brief.type).toBe("info");
    if (brief.type === "info") expect(brief.text).toMatch(/Situação/);

    const dayTurn = interpretTasksChat("organiza o meu dia", tasks);
    expect(dayTurn.type).toBe("fresh");
    if (dayTurn.type === "fresh") {
      expect(dayTurn.proposal.action.type).toBe("batch");
    }
  });

  it("consulta hoje continua lista, não briefing", () => {
    const r = interpretTasksChat("o que tenho hoje?", [t("Ligar ao BAI", { due: "2026-12-23" })]);
    expect(r.type).toBe("info");
    if (r.type === "info") expect(r.text).not.toMatch(/## Situação/);
  });

  it("answerTasksJarvis cobre PH consolidada", () => {
    const r = answerTasksJarvis("como está a situação geral da PH?", [
      t("Minha", { entityId: "pessoal" }),
      t("PDS op", { entityId: "cw" }),
    ]);
    expect(r?.topic).toBe("ph");
    expect(r?.text).toMatch(/não.*misturam/i);
  });
});
