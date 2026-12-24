import { describe, expect, it } from "vitest";
import {
  experienceBrief,
  financeBrief,
  financeQueue,
  financeSignals,
  greeting,
  pickLead,
  projectsBrief,
  tasksBrief,
} from "./briefing";
import type { ExperienceSkill } from "./experiencia";
import { createProject } from "./projects";
import { createRoutine } from "./routines";
import { seedState } from "./seed";
import { createTask } from "./tasks";

const SEED = seedState();

// Quarta-feira, 23 de Dezembro de 2026, 15:30 (hora local)
const NOW = new Date(2026, 11, 23, 15, 30);

function task(patch: Partial<Parameters<typeof createTask>[0]> & { title: string }) {
  return createTask({ entityId: "pessoal", status: "para_fazer", ...patch });
}

describe("briefing — finanças", () => {
  it("o que pede acção vem antes do que é só atenção", () => {
    const tones = financeQueue(SEED, NOW).map((i) => i.tone);
    const rank = { live: 0, bad: 1, warn: 2, info: 3, ok: 4 };
    expect(tones).toEqual([...tones].sort((a, b) => rank[a] - rank[b]));
    expect(tones[0]).toBe("bad");
  });

  it("cada página só fala do que se resolve nela", () => {
    const contas = financeBrief(SEED, "/contas", NOW)!;
    const all = [contas.lead!, ...contas.also];
    expect(all.length).toBeGreaterThan(0);
    for (const i of all) expect(i.to.startsWith("/contas") || i.pages?.includes("/contas")).toBe(true);
  });

  it("páginas de consulta ficam caladas", () => {
    expect(financeBrief(SEED, "/definicao", NOW)).toBeNull();
    expect(financeBrief(SEED, "/caderno/", NOW)).toBeNull();
  });

  it("empresa oculta não aparece na fila nem nos separadores", () => {
    const hidden = { ...SEED, hiddenCompanyIds: ["rove"] };
    expect(financeQueue(hidden, NOW).some((i) => i.to.startsWith("/plural"))).toBe(false);
    expect(financeSignals(hidden, NOW)["/plural"]).toBeUndefined();
  });

  it("avisa quando o registo está parado, e cala-se se houve movimento hoje", () => {
    expect(financeQueue(SEED, NOW).some((i) => i.id === "registo-parado")).toBe(true);
    const [m] = SEED.movements;
    const hoje = { ...SEED, movements: [{ ...m!, at: "2026-12-23" }, ...SEED.movements] };
    expect(financeQueue(hoje, NOW).some((i) => i.id === "registo-parado")).toBe(false);
  });
});

describe("briefing — tarefas", () => {
  it("a rotina a decorrer é a manchete, com o tempo que resta", () => {
    const r = createRoutine({
      entityId: "pessoal",
      title: "Inglês",
      weekday: 2,
      startsAt: "15:00",
      timeboxMin: 60,
    });
    const b = tasksBrief([task({ title: "Velha", due: "2026-12-01" })], [r], "pessoal", NOW);
    expect(b.lead?.headline).toBe("Agora: Inglês.");
    expect(b.lead?.detail).toContain("Restam 30 min");
    expect(b.also[0]?.id).toBe("atrasadas");
  });

  it("rotina feita deixa de ser anunciada", () => {
    const r = {
      ...createRoutine({ entityId: "pessoal", title: "Inglês", weekday: 2, startsAt: "15:00", timeboxMin: 60 }),
      doneYmd: "2026-12-23",
    };
    expect(tasksBrief([], [r], "pessoal", NOW).lead).toBeNull();
  });

  it("sem prioridade escolhida, sugere uma", () => {
    const b = tasksBrief([task({ title: "Entregar relatório" })], [], "pessoal", NOW);
    expect(b.lead?.id).toBe("sem-foco");
    expect(b.lead?.detail).toContain("Entregar relatório");
  });

  it("sem nada em aberto, fica calmo", () => {
    const b = tasksBrief([], [], "pessoal", NOW);
    expect(b.lead).toBeNull();
    expect(b.waiting).toBe(0);
  });
});

describe("briefing — projectos, experiência e início", () => {
  it("projecto activo sem tarefas é apontado como parado", () => {
    const p = createProject({ name: "Site", entityId: "pessoal", status: "activo" });
    const b = projectsBrief([p], []);
    expect(b.lead?.tone).toBe("warn");
    expect(b.lead?.to).toBe(`/projectos/${p.id}`);
  });

  it("fala primeiro da skill parada há mais tempo", () => {
    const skill = (name: string, last: string): ExperienceSkill => ({
      id: name,
      name,
      area: "tecnologia",
      level: 2,
      goal: "x",
      goalTargetLevel: null,
      goalAchievedAt: null,
      roadmapSource: null,
      active: true,
      createdAt: "2026-01-01",
      updatedAt: "2026-01-01",
      lastPracticedAt: last,
      logs: [],
    });
    const b = experienceBrief(
      { version: 1, skills: [skill("SQL", "2026-12-01"), skill("Go", "2026-11-01")] },
      NOW,
    );
    expect(b.lead?.headline).toBe("Não praticas Go há 52 dias.");
    expect(b.waiting).toBe(2);
  });

  it("no início, o que está a acontecer agora ganha ao que está em atraso", () => {
    const foco = tasksBrief([task({ title: "Foco", focusToday: true })], [], "pessoal", NOW);
    const lead = pickLead({ financas: financeBrief(SEED, "/eu", NOW)!, tarefas: foco });
    expect(lead?.module).toBe("tarefas");
  });

  it("cumprimenta conforme a hora e só com o primeiro nome", () => {
    expect(greeting(NOW, "Xavier Silva")).toBe("Boa tarde, Xavier.");
    expect(greeting(new Date(2026, 11, 23, 8))).toBe("Bom dia.");
    expect(greeting(new Date(2026, 11, 23, 22))).toBe("Boa noite.");
  });
});
