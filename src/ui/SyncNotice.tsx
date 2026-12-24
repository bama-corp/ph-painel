import { useEffect, useRef, useState } from "react";
import { useExperiencia } from "../domain/experienciaStore";
import { useProjects } from "../domain/projectsStore";
import { useRoutines } from "../domain/routinesStore";
import { useStore } from "../domain/store";
import { pendingCount } from "../domain/syncLists";
import { useTasks } from "../domain/tasksStore";

const RETRY_MS = 60_000;

/** Diz o que ainda só está neste aparelho e volta a tentar sozinho. */
export function SyncNotice() {
  const finance = useStore();
  const tasks = useTasks();
  const routines = useRoutines();
  const projects = useProjects();
  const skills = useExperiencia();
  const [busy, setBusy] = useState(false);

  const failed = (s: string) => s === "error" || s === "offline";
  const lists = [
    { store: tasks, prefix: "ph-tarefas", one: "tarefa", many: "tarefas" },
    { store: routines, prefix: "ph-rotinas", one: "rotina", many: "rotinas" },
    { store: projects, prefix: "ph-projectos", one: "projecto", many: "projectos" },
    { store: skills, prefix: "ph-experiencia", one: "skill", many: "skills" },
  ].flatMap(({ store, prefix, one, many }) => {
    const n = failed(store.syncStatus) ? pendingCount(prefix) : 0;
    return n > 0 ? [{ label: `${n} ${n === 1 ? one : many}`, push: store.pushNow }] : [];
  });
  const pending = [
    ...(finance.ready && failed(finance.syncStatus) && finance.hasUnsaved()
      ? [{ label: "Finanças", push: finance.pushNow }]
      : []),
    ...lists,
  ];

  const retry = useRef(async () => {});
  retry.current = async () => {
    if (busy || !pending.length) return;
    setBusy(true);
    await Promise.allSettled(pending.map((p) => p.push()));
    setBusy(false);
  };

  const waiting = pending.length > 0;
  useEffect(() => {
    if (!waiting) return;
    const run = () => {
      if (document.visibilityState === "visible" && navigator.onLine !== false) void retry.current();
    };
    const id = window.setInterval(run, RETRY_MS);
    window.addEventListener("online", run);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("online", run);
    };
  }, [waiting]);

  if (!waiting) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-ink px-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] text-sm text-paper sm:px-12 lg:px-16"
    >
      <span>
        Só neste aparelho, por gravar na nuvem: {pending.map((p) => p.label).join(", ")}.
      </span>
      <button
        type="button"
        className="min-h-10 font-semibold underline underline-offset-4 disabled:opacity-60"
        disabled={busy}
        onClick={() => void retry.current()}
      >
        {busy ? "A tentar…" : "Tentar agora"}
      </button>
    </div>
  );
}
