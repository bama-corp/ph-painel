/** Contas do Pomodoro. O tempo vem da hora a que acaba, por isso não atrasa em segundo plano. */

const DEFAULT_WORK = 25 * 60;
const SHORT_BREAK = 5 * 60;
const LONG_BREAK = 15 * 60;
export const EXTEND_SEC = 5 * 60;
export const POMODORO_CYCLES = 4;

const KEY = "ph-pomodoro-v1";
/** Uma sessão que acabou há mais tempo do que isto já não pergunta nada. */
const STALE_MS = 2 * 60 * 60 * 1000;

export type PomodoroMode = "work" | "break" | "long";

/** Prompt de fecho disciplinado no fim do trabalho (timeboxing). */
export type PomodoroEndPrompt = {
  taskId: string | null;
  taskTitle: string;
};

export type PomodoroSaved = {
  floating: boolean;
  mode: PomodoroMode;
  endAt: number | null;
  left: number;
  cycles: number;
  taskId: string | null;
  endPrompt: PomodoroEndPrompt | null;
};

export function workSeconds(task: { timeboxMin: number } | null | undefined): number {
  return task && task.timeboxMin > 0 ? task.timeboxMin * 60 : DEFAULT_WORK;
}

export function secondsLeft(endAt: number, now: number): number {
  return Math.max(0, Math.ceil((endAt - now) / 1000));
}

/** Pausa depois de `cycles` sessões: longa a cada quatro. */
export function breakAfter(cycles: number): { mode: PomodoroMode; seconds: number } {
  return cycles > 0 && cycles % POMODORO_CYCLES === 0
    ? { mode: "long", seconds: LONG_BREAK }
    : { mode: "break", seconds: SHORT_BREAK };
}

export function formatPomodoro(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function loadPomodoro(now = Date.now(), storage: Storage = localStorage): PomodoroSaved {
  const fresh: PomodoroSaved = {
    floating: false,
    mode: "work",
    endAt: null,
    left: DEFAULT_WORK,
    cycles: 0,
    taskId: null,
    endPrompt: null,
  };
  try {
    const s = JSON.parse(storage.getItem(KEY) ?? "null") as Partial<PomodoroSaved> | null;
    if (!s) return fresh;
    const kept = { ...fresh, floating: Boolean(s.floating), taskId: s.taskId ?? null };
    if (typeof s.endAt === "number" && now - s.endAt > STALE_MS) return kept;
    return {
      ...kept,
      mode: s.mode === "break" || s.mode === "long" ? s.mode : "work",
      endAt: typeof s.endAt === "number" ? s.endAt : null,
      left: typeof s.left === "number" && s.left > 0 ? s.left : DEFAULT_WORK,
      cycles: Number(s.cycles) || 0,
      endPrompt: s.endPrompt ?? null,
    };
  } catch {
    return fresh;
  }
}

export function savePomodoro(s: PomodoroSaved, storage: Storage = localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* sem espaço: o relógio continua, só não sobrevive a um recarregar */
  }
}
