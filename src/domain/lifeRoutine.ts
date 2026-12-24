/**
 * Rotina de desenvolvimento — quatro eixos.
 * TCC · Inglês · Finanças · IA. Avaliar aos 30 dias.
 */
import { blockFromTime, createRoutine, todayYmd, type Routine, type Weekday } from "./routines";
import type { Task, TaskArea } from "./tasks";
import { isEventTask } from "./tasks";
import type { WeeklyCheckItem } from "./tasksReview";
import type { EntityId } from "./types";

function weekRangeYmd(d = new Date()): { start: string; end: string } {
  const day = d.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const start = new Date(d);
  start.setDate(d.getDate() + mondayOffset);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start: todayYmd(start), end: todayYmd(end) };
}

export const LIFE_ROUTINE_SEED_VER = 3;
export const LIFE_ROUTINE_VER_KEY = "ph-rotinas-tcc90-ver";
export const LIFE_ROUTINE_ID_PREFIX = "lr-tcc90-";

export const LIFE_ROUTINE_RULES = [
  "Sono 22:00–05:00 — inegociável. Não estudar depois das 22h.",
  "15 h/semana de aprendizagem: TCC 5 · inglês 4 · finanças 3 · IA 3 (mais ISPTEC à quarta).",
  "Sem ensaios do BT. Tecnologia da GSA conta como prática — sem bloco extra de programação.",
  "GSA no horário profissional; nunca por cima do ISPTEC.",
  "Inglês: conversação em todas as sessões. Finanças: aplicar a PDS e Rove+. IA: projectos pequenos.",
  "TCC com entrega semanal. Quarta à noite é recuperação.",
  "Manter 30 dias. Não mudar a rotina todas as semanas.",
  "Três treinos: terça, quinta e domingo.",
] as const;

export const LEARNING_AXES = [
  {
    id: "tcc" as const,
    hours: 5,
    label: "TCC",
    eixo: "Formação",
    contents: "Investigação, implementação, testes, documentação e defesa.",
  },
  {
    id: "ingles" as const,
    hours: 4,
    label: "Inglês",
    eixo: "Comunicação",
    contents: "Listening, speaking, grammar, vocabulary e Business English.",
  },
  {
    id: "financas" as const,
    hours: 3,
    label: "Finanças e vendas",
    eixo: "Gestão",
    contents: "Gestão financeira, fluxo de caixa, contabilidade, negociação, vendas e marketing.",
  },
  {
    id: "ia" as const,
    hours: 3,
    label: "Inteligência Artificial",
    eixo: "Inovação",
    contents: "Fundamentos, ML, LLMs, RAG, agentes e automação.",
  },
] as const;

export const TCC_90_PHASES = [
  {
    id: "d1-30" as const,
    label: "Dias 1–30 · Consolidação",
    items: [
      "Rever requisitos",
      "Validar metodologia",
      "Finalizar arquitectura",
      "Organizar documentação",
      "Listar funcionalidades pendentes",
    ],
  },
  {
    id: "d31-60" as const,
    label: "Dias 31–60 · Desenvolvimento",
    items: ["Implementar", "Integrar", "Testar", "Feedback", "Corrigir"],
  },
  {
    id: "d61-90" as const,
    label: "Dias 61–90 · Defesa",
    items: ["Documentação final", "Validar resultados", "Relatório", "Apresentação", "Ensaio da defesa"],
  },
];

type Slot = {
  id: string;
  weekday: Weekday;
  startsAt: string;
  timeboxMin: number;
  title: string;
  note?: string;
  area: Exclude<TaskArea, "">;
  entityId: EntityId;
  focusToday?: boolean;
  spawn?: boolean;
};

const LIFE = { spawn: false as const };

function s(
  id: string,
  weekday: Weekday,
  startsAt: string,
  timeboxMin: number,
  title: string,
  area: Exclude<TaskArea, "">,
  extra: Partial<Pick<Slot, "note" | "entityId" | "focusToday" | "spawn">> = {},
): Slot {
  return {
    id: `${LIFE_ROUTINE_ID_PREFIX}${id}`,
    weekday,
    startsAt,
    timeboxMin,
    title,
    area,
    entityId: extra.entityId ?? "pessoal",
    note: extra.note,
    focusToday: extra.focusToday,
    spawn: extra.spawn,
  };
}

/** Horário completo. `spawn: false` = vida, não vira tarefa. */
export const LIFE_ROUTINE_SLOTS: Slot[] = [
  // —— Segunda · TCC + finanças ——
  s("seg-matina", 0, "05:00", 60, "Rotina matinal", "pessoal", LIFE),
  s("seg-tcc-am", 0, "06:00", 90, "TCC — investigação e documentação", "academico", {
    focusToday: true,
    note: "1,5 h autónomas. Entrega concreta da semana.",
  }),
  s("seg-desloc-am", 0, "07:30", 30, "Preparação e deslocação", "pessoal", LIFE),
  s("seg-gsa-am", 0, "08:00", 240, "Trabalho GSA", "profissional", {
    note: "Horário profissional. A GSA na prática já conta como tech.",
  }),
  s("seg-almoco", 0, "12:00", 60, "Almoço", "pessoal", LIFE),
  s("seg-gsa", 0, "13:00", 150, "Trabalho GSA", "profissional"),
  s("seg-desloc-pm", 0, "15:30", 60, "Finalização e deslocação", "pessoal", LIFE),
  s("seg-ceia", 0, "16:30", 60, "Santa Ceia / compromisso habitual", "espiritualidade"),
  s("seg-pds", 0, "17:30", 45, "PAD STATION — gestão", "negocios", { entityId: "cw" }),
  s("seg-jantar", 0, "18:15", 75, "Jantar e descanso", "pessoal", LIFE),
  s("seg-financas", 0, "19:30", 60, "Finanças e vendas", "financas", {
    note: "Gestão, fluxo de caixa, negociação. Aplicar a PDS e Rove+.",
  }),
  s("seg-banho", 0, "20:30", 30, "Banho e preparação", "saude", LIFE),
  s("seg-pessoal", 0, "21:00", 60, "Tempo pessoal e descanso", "pessoal", LIFE),
  s("seg-dormir", 0, "22:00", 420, "Dormir", "saude", LIFE),

  // —— Terça · inglês + IA ——
  s("ter-matina", 1, "05:00", 60, "Rotina matinal", "pessoal", LIFE),
  s("ter-ingles", 1, "06:00", 90, "Inglês — conversação e vocabulário", "ingles", {
    focusToday: true,
    note: "Listening, speaking, grammar, Business English. Conversação em todas as sessões.",
  }),
  s("ter-desloc-am", 1, "07:30", 30, "Preparação e deslocação", "pessoal", LIFE),
  s("ter-gsa-am", 1, "08:00", 240, "Trabalho GSA", "profissional"),
  s("ter-almoco", 1, "12:00", 60, "Almoço", "pessoal", LIFE),
  s("ter-gsa", 1, "13:00", 150, "Trabalho GSA", "profissional"),
  s("ter-desloc-pm", 1, "15:30", 60, "Finalização e deslocação", "pessoal", LIFE),
  s("ter-ceia", 1, "16:30", 45, "Santa Ceia / compromisso habitual", "espiritualidade"),
  s("ter-treino", 1, "17:15", 45, "Exercício físico", "saude"),
  s("ter-jantar", 1, "18:00", 90, "Jantar e higiene", "pessoal", LIFE),
  s("ter-ia", 1, "19:30", 60, "Inteligência Artificial", "ia", {
    note: "Fundamentos, LLMs, RAG, agentes. Projecto pequeno, não só teoria.",
  }),
  s("ter-prep-qua", 1, "20:30", 30, "Preparar quarta-feira", "revisao", LIFE),
  s("ter-descanso", 1, "21:00", 60, "Descanso", "pessoal", LIFE),
  s("ter-dormir", 1, "22:00", 420, "Dormir", "saude", LIFE),

  // —— Quarta · ISPTEC + recuperação ——
  s("qua-matina", 2, "05:00", 60, "Rotina matinal", "pessoal", LIFE),
  s("qua-prep", 2, "06:00", 75, "Preparação ISPTEC", "pessoal", LIFE),
  s("qua-desloc-am", 2, "07:15", 45, "Deslocação", "pessoal", LIFE),
  s("qua-isptec", 2, "08:00", 240, "Aulas de TCC — ISPTEC", "academico", {
    focusToday: true,
    note: "Dia académico. Sem negócios nem estudos pesados à noite.",
  }),
  s("qua-almoco", 2, "12:00", 60, "Almoço", "pessoal", LIFE),
  s("qua-tcc", 2, "13:00", 90, "TCC — tarefas académicas", "academico", {
    note: "Orientações e tarefas. Virar em entregas para sexta e sábado.",
  }),
  s("qua-gsa", 2, "14:30", 60, "GSA — só se for necessário", "profissional", {
    note: "Nunca por cima do ISPTEC. Pausar se o dia académico chegar.",
  }),
  s("qua-desloc-pm", 2, "15:30", 90, "Deslocação e descanso", "pessoal", LIFE),
  s("qua-livre", 2, "17:00", 120, "Tempo pessoal", "pessoal", LIFE),
  s("qua-jantar", 2, "19:00", 60, "Jantar e recuperação", "pessoal", LIFE),
  s("qua-descanso", 2, "20:00", 120, "Descanso — sem estudo extra", "pessoal", LIFE),
  s("qua-dormir", 2, "22:00", 420, "Dormir", "saude", LIFE),

  // —— Quinta · inglês + IA ——
  s("qui-matina", 3, "05:00", 60, "Rotina matinal", "pessoal", LIFE),
  s("qui-ingles", 3, "06:00", 90, "Inglês — conversação e Business English", "ingles", {
    focusToday: true,
    note: "Praticar speaking, não só gramática.",
  }),
  s("qui-desloc-am", 3, "07:30", 30, "Preparação e deslocação", "pessoal", LIFE),
  s("qui-gsa-am", 3, "08:00", 240, "Trabalho GSA", "profissional"),
  s("qui-almoco", 3, "12:00", 60, "Almoço", "pessoal", LIFE),
  s("qui-gsa", 3, "13:00", 150, "Trabalho GSA", "profissional"),
  s("qui-desloc-pm", 3, "15:30", 60, "Finalização e deslocação", "pessoal", LIFE),
  s("qui-ceia", 3, "16:30", 45, "Santa Ceia / compromisso habitual", "espiritualidade"),
  s("qui-treino", 3, "17:15", 45, "Exercício físico", "saude"),
  s("qui-jantar", 3, "18:00", 90, "Jantar e higiene", "pessoal", LIFE),
  s("qui-ia", 3, "19:30", 60, "Inteligência Artificial", "ia", {
    note: "ML, LLMs, RAG, agentes e automação — projecto prático.",
  }),
  s("qui-descanso", 3, "20:30", 90, "Descanso", "pessoal", LIFE),
  s("qui-dormir", 3, "22:00", 420, "Dormir", "saude", LIFE),

  // —— Sexta · TCC + finanças + IA ——
  s("sex-matina", 4, "05:00", 60, "Rotina matinal", "pessoal", LIFE),
  s("sex-tcc-am", 4, "06:00", 90, "TCC — testes, validação e escrita", "academico", {
    focusToday: true,
    note: "Fecho académico da semana (1,5 h autónomas).",
  }),
  s("sex-desloc-am", 4, "07:30", 30, "Preparação e deslocação", "pessoal", LIFE),
  s("sex-gsa-am", 4, "08:00", 240, "Trabalho GSA", "profissional"),
  s("sex-almoco", 4, "12:00", 60, "Almoço", "pessoal", LIFE),
  s("sex-gsa", 4, "13:00", 150, "Trabalho GSA", "profissional"),
  s("sex-desloc-pm", 4, "15:30", 120, "Finalização e deslocação", "pessoal", LIFE),
  s("sex-plural", 4, "17:30", 60, "Finanças e vendas / PLURAL", "financas", {
    entityId: "rove",
    note: "1 h de gestão, vendas e marketing aplicada ao Plural.",
  }),
  s("sex-jantar", 4, "18:30", 60, "Jantar e higiene", "pessoal", LIFE),
  s("sex-ia", 4, "19:30", 60, "Inteligência Artificial", "ia", {
    note: "Terceira hora semanal de IA — fechar um micro-projecto.",
  }),
  s("sex-pessoal", 4, "20:30", 90, "Tempo pessoal", "pessoal", LIFE),
  s("sex-dormir", 4, "22:00", 420, "Dormir", "saude", LIFE),

  // —— Sábado · TCC + negócios ——
  s("sab-acordar", 5, "06:30", 30, "Acordar e higiene", "saude", LIFE),
  s("sab-pequeno", 5, "07:00", 60, "Pequeno-almoço e preparação", "pessoal", LIFE),
  s("sab-tcc", 5, "08:00", 120, "TCC — bloco de execução", "academico", {
    focusToday: true,
    note: "2 h autónomas. Completa as 5 h da semana com seg. e sex.",
  }),
  s("sab-pausa", 5, "10:00", 30, "Pausa", "pessoal", LIFE),
  s("sab-financas", 5, "10:30", 60, "Finanças e vendas aplicadas aos negócios", "financas", {
    note: "Fluxo de caixa, negociação e vendas — PDS e Rove+.",
  }),
  s("sab-pds", 5, "11:30", 30, "Gestão PAD STATION / Rove+", "negocios", {
    entityId: "cw",
    note: "Operações curtas depois do bloco de finanças.",
  }),
  s("sab-almoco", 5, "12:00", 60, "Almoço", "pessoal", LIFE),
  s("sab-esc-prep", 5, "13:00", 75, "Preparação dos Escuteiros", "espiritualidade"),
  s("sab-desloc", 5, "14:15", 45, "Deslocação", "pessoal", LIFE),
  s("sab-esc", 5, "15:00", 240, "Actividades dos Escuteiros", "espiritualidade"),
  s("sab-regresso", 5, "19:00", 60, "Regresso e jantar", "pessoal", LIFE),
  s("sab-relacao", 5, "20:00", 60, "Tempo pessoal / relacionamento", "pessoal", LIFE),
  s("sab-descanso", 5, "21:00", 60, "Descanso", "pessoal", LIFE),
  s("sab-dormir", 5, "22:00", 420, "Dormir", "saude", LIFE),

  // —— Domingo · inglês + revisão ——
  s("dom-acordar", 6, "06:00", 30, "Acordar e preparar", "saude", LIFE),
  s("dom-missa", 6, "07:00", 90, "Missa", "espiritualidade"),
  s("dom-familia-am", 6, "08:30", 90, "Pequeno-almoço e família", "pessoal", LIFE),
  s("dom-ingles", 6, "10:00", 60, "Inglês — conversação", "ingles", {
    note: "Quarta hora semanal. Speaking, não só revisão de gramática.",
  }),
  s("dom-rev", 6, "11:00", 45, "Revisão semanal e planeamento", "revisao", {
    focusToday: true,
    note: "Fechar a semana. Não desenvolver. Avaliar os 4 eixos.",
  }),
  s("dom-familia", 6, "11:45", 75, "Família / tempo pessoal", "pessoal", LIFE),
  s("dom-almoco", 6, "13:00", 60, "Almoço", "pessoal", LIFE),
  s("dom-descanso", 6, "14:00", 240, "Descanso, relacionamento e tempo livre", "pessoal", LIFE),
  s("dom-treino", 6, "18:00", 45, "Exercício físico", "saude"),
  s("dom-jantar", 6, "18:45", 75, "Banho e jantar", "pessoal", LIFE),
  s("dom-pessoal", 6, "20:00", 90, "Tempo pessoal e descanso", "pessoal", LIFE),
  s("dom-desacelera", 6, "21:30", 30, "Desacelerar", "pessoal", LIFE),
  s("dom-dormir", 6, "22:00", 420, "Dormir", "saude", LIFE),
];

export function slotToRoutine(slot: Slot, sortOrder: number): Routine {
  return createRoutine({
    id: slot.id,
    entityId: slot.entityId,
    title: slot.title,
    note: slot.note,
    weekday: slot.weekday,
    startsAt: slot.startsAt,
    timeboxMin: slot.timeboxMin,
    dayBlock: blockFromTime(slot.startsAt) || "manha",
    focusToday: Boolean(slot.focusToday),
    area: slot.area,
    sortOrder,
    active: true,
    spawn: slot.spawn !== false,
  });
}

export function applyLifeRoutineSeed(existing: Routine[]): Routine[] {
  const order = new Map<string, number>();
  const seeded = LIFE_ROUTINE_SLOTS.map((slot) => {
    const key = `${slot.weekday}:${blockFromTime(slot.startsAt) || "manha"}`;
    const n = order.get(key) ?? 0;
    order.set(key, n + 1);
    return slotToRoutine(slot, n);
  });
  const seedById = new Map(seeded.map((r) => [r.id, r]));
  const used = new Set<string>();
  const next: Routine[] = [];
  for (const r of existing) {
    const seed = seedById.get(r.id);
    if (seed) {
      used.add(r.id);
      next.push({
        ...seed,
        doneYmd: r.doneYmd,
        lastSpawnYmd: r.lastSpawnYmd,
        updatedAt: seed.updatedAt,
      });
    } else if (r.id.startsWith(LIFE_ROUTINE_ID_PREFIX)) {
      /* linha antiga do seed — substituída */
    } else {
      next.push(r);
    }
  }
  for (const r of seeded) {
    if (!used.has(r.id)) next.push(r);
  }
  return next;
}

export function lifeRoutineSeedPending(): boolean {
  try {
    return localStorage.getItem(LIFE_ROUTINE_VER_KEY) !== String(LIFE_ROUTINE_SEED_VER);
  } catch {
    return true;
  }
}

export function obsoleteLifeRoutineIds(existing: Routine[]): string[] {
  const keep = new Set(LIFE_ROUTINE_SLOTS.map((s) => s.id));
  return existing
    .filter((r) => r.id.startsWith(LIFE_ROUTINE_ID_PREFIX) && !keep.has(r.id))
    .map((r) => r.id);
}

/** Outro aparelho já montou esta rotina na nuvem: aqui não se repõem as horas originais. */
export function lifeRoutineSeededRemotely(remote: Routine[]): boolean {
  return (
    remote.some((r) => r.id.startsWith(LIFE_ROUTINE_ID_PREFIX)) &&
    obsoleteLifeRoutineIds(remote).length === 0
  );
}

export function markLifeRoutineSeeded() {
  try {
    localStorage.setItem(LIFE_ROUTINE_VER_KEY, String(LIFE_ROUTINE_SEED_VER));
  } catch {
    /* ignore */
  }
}

function inWeek(ymd: string, start: string, end: string) {
  return ymd >= start && ymd <= end;
}

export function buildTcc90WeeklyChecks(tasks: Task[], d = new Date()): WeeklyCheckItem[] {
  const { start, end } = weekRangeYmd(d);
  const today = todayYmd(d);
  const work = tasks.filter((t) => !isEventTask(t));
  const doneWeek = work.filter((t) => {
    if (t.status !== "feita") return false;
    const day = (t.updatedAt || "").slice(0, 10) || t.at;
    return inWeek(day, start, end);
  });
  const hoursOf = (area: Task["area"]) =>
    doneWeek
      .filter((t) => t.area === area)
      .reduce((s, t) => s + (t.timeboxMin > 0 ? t.timeboxMin : 30), 0) / 60;
  const tccH = hoursOf("academico");
  const enH = hoursOf("ingles");
  const finH = hoursOf("financas");
  const iaH = hoursOf("ia");
  const gsaDone = doneWeek.some((t) => t.area === "profissional");
  const treino = doneWeek.filter((t) => t.area === "saude").length;
  const prep = doneWeek.some((t) => t.area === "revisao") || today >= end;

  return [
    {
      id: "tcc-5h",
      label: "Cumpri as 5 h autónomas de TCC (além do ISPTEC)?",
      ok: tccH >= 5,
      hint: `${tccH.toFixed(1)} h académicas feitas esta semana.`,
    },
    {
      id: "ingles-4h",
      label: "Pratiquei as 4 h de inglês (com conversação)?",
      ok: enH >= 4,
      hint: `${enH.toFixed(1)} h de inglês.`,
    },
    {
      id: "financas-3h",
      label: "Estudei e apliquei 3 h de finanças e vendas?",
      ok: finH >= 3,
      hint: `${finH.toFixed(1)} h · PDS, Rove+ e Plural.`,
    },
    {
      id: "ia-3h",
      label: "Avancei 3 h de IA com um projecto prático?",
      ok: iaH >= 3,
      hint: `${iaH.toFixed(1)} h de IA.`,
    },
    {
      id: "tcc-aulas",
      label: "Participei nas aulas do ISPTEC?",
      ok: doneWeek.some((t) => /isptec/i.test(t.title)),
      hint: "Marca feita a rotina de quarta (08:00–12:00).",
    },
    {
      id: "gsa",
      label: "Cumpri as responsabilidades na GSA?",
      ok: gsaDone,
      hint: gsaDone ? "Há bloco profissional concluído." : "Sem GSA concluída no ledger.",
    },
    {
      id: "treino",
      label: "Fiz as três sessões de exercício (terça, quinta, domingo)?",
      ok: treino >= 3,
      hint: `${treino}/3 sessões de saúde feitas.`,
    },
    {
      id: "familia",
      label: "Dediquei tempo à família e ao relacionamento?",
      ok: false,
      hint: "Manual — o painel não vê a vida pessoal.",
    },
    {
      id: "sono-prep",
      label: "Mantive o sono 22:00–05:00 e fechei a semana no domingo?",
      ok: prep,
      hint: prep
        ? "Há revisão/planeamento, ou a semana ainda não fechou. Sono é manual."
        : "Domingo 11:00: revisão + plano. Sem estudo depois das 22h.",
    },
  ];
}
