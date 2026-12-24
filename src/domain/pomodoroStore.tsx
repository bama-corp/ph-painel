import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Task } from "./tasks";
import { showDeviceNotification } from "./deviceNotify";
import {
  breakAfter,
  EXTEND_SEC,
  loadPomodoro,
  POMODORO_CYCLES,
  savePomodoro,
  secondsLeft,
  workSeconds,
  type PomodoroEndPrompt,
  type PomodoroMode,
} from "./pomodoro";
import { useTasks } from "./tasksStore";

export { formatPomodoro, POMODORO_CYCLES } from "./pomodoro";

/** Beep curto (Web Audio) — sem ficheiro externo. */
export function playPomodoroChime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    for (const [i, freq] of [880, 660].entries()) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.12, now + 0.02 + i * 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18 + i * 0.12);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(now + i * 0.12);
      o.stop(now + 0.22 + i * 0.12);
    }
    window.setTimeout(() => void ctx.close(), 600);
  } catch {
    /* ignore */
  }
}

type PomodoroApi = {
  floating: boolean;
  setFloating: (v: boolean) => void;
  mode: PomodoroMode;
  left: number;
  running: boolean;
  cycles: number;
  taskId: string | null;
  task: Task | null;
  endPrompt: PomodoroEndPrompt | null;
  setTaskId: (id: string | null) => void;
  toggleRunning: () => void;
  reset: () => void;
  startWork: () => void;
  /** Fecho: parar sem avançar */
  endStop: () => void;
  /** Fecho: +5 minutos de trabalho */
  endExtend: () => void;
  /** Fecho: marcar tarefa feita e ir à pausa */
  endMarkDone: () => void;
  /** Fecho: só ir à pausa (tarefa continua aberta) */
  endToBreak: () => void;
  modeLabel: string;
  cycleLabel: string;
};

const Ctx = createContext<PomodoroApi | null>(null);

export function PomodoroProvider({ children }: { children: ReactNode }) {
  const { tasks, update } = useTasks();
  const [saved] = useState(() => loadPomodoro());
  const [floating, setFloating] = useState(saved.floating);
  const [mode, setMode] = useState<PomodoroMode>(saved.mode);
  /** Hora a que acaba; `null` = parado. O tempo que falta sai sempre daqui. */
  const [endAt, setEndAt] = useState<number | null>(saved.endAt);
  const [left, setLeft] = useState(saved.left);
  const [cycles, setCycles] = useState(saved.cycles);
  const [taskId, setTaskId] = useState<string | null>(saved.taskId);
  const [endPrompt, setEndPrompt] = useState<PomodoroEndPrompt | null>(saved.endPrompt);
  const running = endAt !== null;

  const task = useMemo(
    () => (taskId ? (tasks.find((t) => t.id === taskId) ?? null) : null),
    [tasks, taskId],
  );
  const taskRef = useRef(task);
  taskRef.current = task;

  // `left` muda a cada segundo; só interessa guardá-lo quando está parado.
  const stoppedLeft = running ? 0 : left;
  useEffect(() => {
    savePomodoro({ floating, mode, endAt, left: stoppedLeft, cycles, taskId, endPrompt });
  }, [floating, mode, endAt, stoppedLeft, cycles, taskId, endPrompt]);

  // Outra tarefa (ou outra duração): o relógio parado passa a mostrar o tempo dela.
  const taskKey = `${taskId ?? ""}:${task?.timeboxMin ?? 0}`;
  const lastTaskKey = useRef(taskKey);
  useEffect(() => {
    if (lastTaskKey.current === taskKey) return;
    lastTaskKey.current = taskKey;
    if (running || endPrompt) return;
    setMode("work");
    setLeft(workSeconds(taskRef.current));
  }, [taskKey, running, endPrompt]);

  const begin = useCallback((nextMode: PomodoroMode, seconds: number) => {
    setEndPrompt(null);
    setMode(nextMode);
    setLeft(seconds);
    setEndAt(Date.now() + seconds * 1000);
  }, []);

  const stopAt = useCallback((nextMode: PomodoroMode, seconds: number) => {
    setEndPrompt(null);
    setEndAt(null);
    setMode(nextMode);
    setLeft(seconds);
  }, []);

  useEffect(() => {
    if (endAt === null) return;
    const id = window.setInterval(check, 500);
    document.addEventListener("visibilitychange", check);
    let over = false;
    function check() {
      if (over || endAt === null) return;
      const n = secondsLeft(endAt, Date.now());
      setLeft(n);
      if (n > 0) return;
      over = true;
      setEndAt(null);
      playPomodoroChime();
      const t = taskRef.current;
      if (mode === "work") {
        showDeviceNotification(
          "Timebox acabou",
          t?.title ? `${t.title} — parar / +5′ / feita` : "Parar / +5′ / feita",
        );
        setEndPrompt({ taskId: t?.id ?? null, taskTitle: t?.title ?? "Sessão" });
        return;
      }
      showDeviceNotification("Pausa acabou", t?.title ? `De volta a ${t.title}` : "De volta ao trabalho");
      setMode("work");
      setLeft(workSeconds(t));
    }
    check();
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [endAt, mode]);

  const reset = useCallback(() => {
    stopAt(mode, mode === "work" ? workSeconds(taskRef.current) : breakAfter(cycles).seconds);
  }, [cycles, mode, stopAt]);

  const startWork = useCallback(() => stopAt("work", workSeconds(taskRef.current)), [stopAt]);

  const toggleRunning = useCallback(() => {
    if (endPrompt) return;
    if (endAt !== null) {
      setLeft(secondsLeft(endAt, Date.now()));
      setEndAt(null);
    } else {
      begin(mode, left || workSeconds(taskRef.current));
    }
  }, [begin, endAt, endPrompt, left, mode]);

  const endExtend = useCallback(() => begin("work", EXTEND_SEC), [begin]);

  const endToBreak = useCallback(() => {
    const next = breakAfter(cycles + 1);
    setCycles(cycles + 1);
    begin(next.mode, next.seconds);
  }, [begin, cycles]);

  const endMarkDone = useCallback(() => {
    const id = endPrompt?.taskId ?? taskRef.current?.id;
    if (id) update(id, { status: "feita", focusToday: false });
    endToBreak();
  }, [endPrompt?.taskId, endToBreak, update]);

  const modeLabel =
    mode === "work" ? "Trabalho" : mode === "long" ? "Pausa longa" : "Pausa";
  const cycleDisp = cycles % POMODORO_CYCLES || (cycles > 0 ? POMODORO_CYCLES : 0);
  const cycleLabel = `ciclo ${cycleDisp}/${POMODORO_CYCLES}`;

  const value = useMemo(
    () => ({
      floating,
      setFloating,
      mode,
      left,
      running,
      cycles,
      taskId,
      task,
      endPrompt,
      setTaskId,
      toggleRunning,
      reset,
      startWork,
      endStop: startWork,
      endExtend,
      endMarkDone,
      endToBreak,
      modeLabel,
      cycleLabel,
    }),
    [
      floating,
      mode,
      left,
      running,
      cycles,
      taskId,
      task,
      endPrompt,
      toggleRunning,
      reset,
      startWork,
      endExtend,
      endMarkDone,
      endToBreak,
      modeLabel,
      cycleLabel,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePomodoro() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePomodoro fora de PomodoroProvider");
  return ctx;
}
