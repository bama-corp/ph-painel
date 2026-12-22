/**
 * Rotina 90 dias — TCC no centro.
 * Primeiro concluir. Depois expandir.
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

export const LIFE_ROUTINE_SEED_VER = 1;
export const LIFE_ROUTINE_VER_KEY = "ph-rotinas-tcc90-ver";
export const LIFE_ROUTINE_ID_PREFIX = "lr-tcc90-";

export const LIFE_ROUTINE_RULES = [
  "Sono 22:00–05:00 — inegociável. Não estudar depois das 22h.",
  "Uma prioridade por dia: o TCC tem sempre uma entrega concreta.",
  "Bloco por terminar → replaneia. Não roubar o sono.",
  "GSA com limites: responsabilidades, não o dia inteiro.",
  "Negócios por blocos (PDS / Plural) — não todos os dias.",
  "Domingo é recuperação, não um segundo sábado.",
  "Relacionamento com tempo próprio, não entre tarefas.",
  "Três treinos por semana.",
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
};

function s(
  id: string,
  weekday: Weekday,
  startsAt: string,
  timeboxMin: number,
  title: string,
  area: Exclude<TaskArea, "">,
  extra: Partial<Pick<Slot, "note" | "entityId" | "focusToday">> = {},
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
  };
}

/** Só blocos de execução — refeições, higiene e sono não geram tarefas. */
export const LIFE_ROUTINE_SLOTS: Slot[] = [
  // Segunda — TCC + tech
  s("seg-tcc-am", 0, "06:00", 90, "TCC — investigação e documentação", "academico"),
  s("seg-tcc-bloco", 0, "08:00", 240, "TCC — desenvolvimento principal", "academico", {
    focusToday: true,
    note: "Prioridade do dia. Entrega concreta antes das 12h.",
  }),
  s("seg-gsa", 0, "13:00", 150, "GSA — responsabilidades", "profissional"),
  s("seg-ceia", 0, "16:30", 60, "Santa Ceia / compromisso habitual", "espiritualidade"),
  s("seg-pds", 0, "17:45", 45, "PAD STATION — gestão", "negocios", { entityId: "cw" }),
  s("seg-treino", 0, "19:15", 45, "Exercício físico", "saude"),
  s("seg-leitura", 0, "20:30", 30, "Leitura", "pessoal"),

  // Terça
  s("ter-tcc-am", 1, "06:00", 90, "TCC — implementação", "academico"),
  s("ter-tcc-bloco", 1, "08:00", 240, "TCC — desenvolvimento e testes", "academico", {
    focusToday: true,
    note: "Prioridade do dia: uma tarefa técnica concluída.",
  }),
  s("ter-gsa", 1, "13:00", 150, "GSA — responsabilidades", "profissional"),
  s("ter-ceia", 1, "16:30", 45, "Santa Ceia / compromisso habitual", "espiritualidade"),
  s("ter-bt", 1, "17:30", 120, "Ensaio do BT", "espiritualidade"),
  s("ter-tech", 1, "20:15", 30, "Revisão técnica ligeira", "tecnologia"),

  // Quarta — ISPTEC; sem negócios nem programação extra
  s("qua-tcc-prep", 2, "06:00", 75, "TCC — preparação / revisão", "academico"),
  s("qua-isptec", 2, "08:00", 240, "Aulas de TCC — ISPTEC", "academico", {
    focusToday: true,
    note: "Dia académico. Sem negócios nem estudos pesados extra.",
  }),
  s("qua-orienta", 2, "13:00", 150, "TCC — orientação e tarefas académicas", "academico"),
  s("qua-ceia", 2, "16:30", 45, "Santa Ceia / compromisso habitual", "espiritualidade"),
  s("qua-bt", 2, "17:30", 90, "Ensaio do BT", "espiritualidade"),
  s("qua-registo", 2, "20:00", 30, "Registo das orientações do TCC", "academico", {
    note: "Virar orientações em tarefas para quinta e sexta.",
  }),

  // Quinta — TCC de manhã ganha a tech se houver pendências
  s("qui-tcc-am", 3, "06:00", 90, "TCC — correcções e desenvolvimento", "academico", {
    focusToday: true,
    note: "Se houver pendências do TCC, ocupam também o bloco das 8h.",
  }),
  s("qui-gestao", 3, "08:00", 240, "Gestão de projectos + tecnologia", "tecnologia", {
    note: "Só depois do TCC pendente. Tech nunca compete com a licenciatura.",
  }),
  s("qui-gsa", 3, "13:00", 150, "GSA — responsabilidades", "profissional"),
  s("qui-ceia", 3, "16:30", 45, "Santa Ceia / compromisso habitual", "espiritualidade"),
  s("qui-bt", 3, "17:30", 120, "Ensaio do BT", "espiritualidade"),
  s("qui-plan", 3, "20:15", 30, "Gestão e planeamento de projectos", "tecnologia"),

  // Sexta
  s("sex-tcc-am", 4, "06:00", 90, "TCC — documentação", "academico"),
  s("sex-tcc-bloco", 4, "08:00", 240, "TCC — testes, validação e escrita", "academico", {
    focusToday: true,
    note: "Fecho académico da semana.",
  }),
  s("sex-gsa", 4, "13:00", 150, "GSA — responsabilidades", "profissional"),
  s("sex-ceia", 4, "16:30", 45, "Santa Ceia / compromisso habitual", "espiritualidade"),
  s("sex-plural", 4, "17:30", 45, "PLURAL — gestão de negócios", "negocios", { entityId: "rove" }),
  s("sex-leitura", 4, "18:15", 45, "Leitura", "pessoal"),
  s("sex-treino", 4, "19:00", 45, "Exercício físico", "saude"),
  s("sex-rev-tcc", 4, "20:30", 30, "Revisão semanal do TCC", "academico"),

  // Sábado
  s("sab-tcc", 5, "08:00", 120, "TCC — bloco de execução", "academico", { focusToday: true }),
  s("sab-pds", 5, "10:30", 90, "PAD STATION — gestão e operações", "negocios", {
    entityId: "cw",
    note: "Alternar com Rove+ conforme a semana.",
  }),
  s("sab-esc-prep", 5, "13:00", 75, "Preparação dos Escuteiros", "espiritualidade"),
  s("sab-esc", 5, "15:00", 240, "Actividades dos Escuteiros", "espiritualidade"),

  // Domingo — recuperação
  s("dom-missa", 6, "07:00", 90, "Missa", "espiritualidade"),
  s("dom-rev", 6, "09:30", 45, "Revisão semanal", "revisao", {
    focusToday: true,
    note: "Prioridade de domingo: recuperar e fechar a semana — não desenvolver.",
  }),
  s("dom-plan", 6, "10:15", 45, "Planeamento da semana", "revisao"),
  s("dom-tcc-org", 6, "16:00", 60, "TCC — organização de materiais", "academico", {
    note: "Leve. Domingo não é dia de desenvolvimento.",
  }),
  s("dom-treino", 6, "18:00", 45, "Exercício físico", "saude"),
  s("dom-prep-seg", 6, "19:30", 30, "Preparação de segunda-feira", "revisao"),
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
  const academicMin = doneWeek
    .filter((t) => t.area === "academico")
    .reduce((s, t) => s + (t.timeboxMin > 0 ? t.timeboxMin : 30), 0);
  const academicH = academicMin / 60;
  const tccDone = doneWeek.some((t) => t.area === "academico");
  const gsaDone = doneWeek.some((t) => t.area === "profissional");
  const treino = doneWeek.filter((t) => t.area === "saude").length;
  const negocios = doneWeek.some((t) => t.area === "negocios");
  const prep = doneWeek.some((t) => t.area === "revisao") || today >= end;

  return [
    {
      id: "tcc-18h",
      label: "Cumpri pelo menos 18 horas de trabalho académico?",
      ok: academicH >= 18,
      hint: `${academicH.toFixed(1)} h esta semana (timebox das feitas · proxy 30 min se vazio).`,
    },
    {
      id: "tcc-avanco",
      label: "Avancei nas entregas do TCC?",
      ok: tccDone,
      hint: tccDone ? "Há trabalho académico marcado feito." : "Ainda sem conclusão académica esta semana.",
    },
    {
      id: "tcc-aulas",
      label: "Participei nas aulas e acompanhei as orientações?",
      ok: doneWeek.some((t) => /isptec|orienta/i.test(t.title)),
      hint: "Marca feitas as rotinas de quarta (ISPTEC / registo).",
    },
    {
      id: "gsa",
      label: "Cumpri as minhas responsabilidades na GSA?",
      ok: gsaDone,
      hint: gsaDone ? "Há bloco profissional concluído." : "Sem GSA concluída no ledger.",
    },
    {
      id: "treino",
      label: "Fiz as três sessões de exercício?",
      ok: treino >= 3,
      hint: `${treino}/3 sessões de saúde feitas.`,
    },
    {
      id: "negocios",
      label: "Acompanhei PAD STATION e Rove+?",
      ok: negocios,
      hint: negocios ? "Há bloco de negócios feito." : "Ainda sem PDS/Plural esta semana.",
    },
    {
      id: "familia",
      label: "Dediquei tempo à família e ao relacionamento?",
      ok: false,
      hint: "Manual — o painel não vê a vida pessoal. Marca a revisão se cumpriu.",
    },
    {
      id: "sono",
      label: "Mantive o horário de sono (22:00–05:00)?",
      ok: false,
      hint: "Manual — 22h é corte. Sem estudo depois disso.",
    },
    {
      id: "prep",
      label: "Preparei a semana seguinte?",
      ok: prep,
      hint: prep ? "Há revisão/planeamento feito, ou a semana ainda não fechou." : "Domingo: revisão + plano.",
    },
  ];
}
