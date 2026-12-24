import { useState } from "react";
import type { Project } from "../domain/projects";
import { requestProjectStructure, structureToPlan, type StructureMode } from "../domain/projectStructure";
import { useProjects } from "../domain/projectsStore";
import { useTasks } from "../domain/tasksStore";
import { useConfirm } from "./ConfirmDialog";

export function ProjectStructurePanel({ project }: { project: Project }) {
  const { update } = useProjects();
  const { add, tasks } = useTasks();
  const confirm = useConfirm();
  const [hint, setHint] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const hasPhases = project.phases.length > 0;
  const hasTasks = tasks.some((t) => t.projectId === project.id);

  async function apply(mode: StructureMode) {
    if (mode === "substituir" && hasPhases) {
      const ok = await confirm({
        eyebrow: "Gerar estrutura",
        title: "Substituir as fases actuais?",
        body: "As tarefas que já tens mantêm-se; só a lista de fases é trocada. Criam-se tarefas novas para cada fase.",
        confirmLabel: "Substituir e criar tarefas",
        danger: true,
      });
      if (!ok) return;
    }

    setBusy(true);
    setErr("");
    setMsg("");
    const r = await requestProjectStructure(project, hint);
    if (!r.ok) {
      setErr(r.reason);
      setBusy(false);
      return;
    }
    const plan = structureToPlan(project, r.structure, mode);
    update(project.id, { phases: plan.phases });
    let created = 0;
    for (const draft of plan.taskDrafts) {
      const ar = add(draft);
      if (ar.ok) created += 1;
    }
    const src = r.source === "ia" ? "IA" : "modelo PH";
    setMsg(
      `${mode === "substituir" ? plan.phases.length : r.structure.phases.length} fases · ${created} tarefas novas (${src}).${r.warning ? ` ${r.warning}` : ""}`,
    );
    setBusy(false);
    setOpen(false);
    setHint("");
  }

  return (
    <section className="mt-10 max-w-xl border-y border-ink/10 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight text-ink">Gerar estrutura</h2>
          <p className="mt-1 text-sm text-ink/75">
            Propõe fases e tarefas a partir do nome «{project.name}», do objectivo e da nota.
            {project.due ? (
              <>
                {" "}
                Com prazo do projecto ({project.due}), reparte datas pelas fases e tarefas.
              </>
            ) : null}{" "}
            Com{" "}
            <span className="font-medium text-ink">GROQ_API_KEY</span> a IA adapta; senão, usa o modelo PH.
            {hasTasks ? " As tarefas antigas não são apagadas." : ""}
          </p>
        </div>
        <button
          type="button"
          className="btn-solid shrink-0"
          disabled={busy}
          onClick={() => {
            setOpen((v) => !v);
            setErr("");
            setMsg("");
          }}
        >
          {open ? "Fechar" : "Gerar estrutura"}
        </button>
      </div>

      {open ? (
        <div className="mt-4 space-y-3">
          <label className="block text-sm text-ink/80">
            Indicação extra (opcional)
            <textarea
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              rows={2}
              placeholder={`Ex.: para «${project.name}» — 3 entregas, prazo curto, só eu…`}
              className="mt-1 w-full resize-none border border-ink/15 bg-transparent px-2 py-2 text-sm text-ink outline-none focus:border-ink"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {hasPhases ? (
              <>
                <button
                  type="button"
                  className="btn-solid"
                  disabled={busy}
                  onClick={() => void apply("substituir")}
                >
                  {busy ? "A planear…" : "Substituir fases"}
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={busy}
                  onClick={() => void apply("acrescentar")}
                >
                  Acrescentar fases
                </button>
              </>
            ) : (
              <button type="button" className="btn-solid" disabled={busy} onClick={() => void apply("substituir")}>
                {busy ? "A planear…" : "Criar fases e tarefas"}
              </button>
            )}
          </div>
        </div>
      ) : null}

      {msg ? (
        <p className="mt-3 text-sm text-pine" role="status">
          {msg}
        </p>
      ) : null}
      {err ? (
        <p className="mt-3 text-sm text-rust" role="alert">
          {err}
        </p>
      ) : null}
    </section>
  );
}