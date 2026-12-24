import { useState } from "react";
import type { Project } from "../domain/projects";
import {
  requestProjectStructureOptions,
  STRUCTURE_PROPOSAL_COUNT,
  structureOptionStats,
  structureToPlan,
  type StructureMode,
  type StructureOption,
} from "../domain/projectStructure";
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
  const [proposals, setProposals] = useState<StructureOption[] | null>(null);
  const [selectedId, setSelectedId] = useState<string>("");
  const [source, setSource] = useState("");

  const hasPhases = project.phases.length > 0;
  const hasTasks = tasks.some((t) => t.projectId === project.id);
  const selected = proposals?.find((o) => o.id === selectedId) ?? proposals?.[0] ?? null;

  async function loadProposals() {
    setBusy(true);
    setErr("");
    setMsg("");
    setProposals(null);
    setSelectedId("");
    const r = await requestProjectStructureOptions(project, hint);
    if (!r.ok) {
      setErr(r.reason);
      setBusy(false);
      return;
    }
    setProposals(r.options);
    setSelectedId(r.options[0]?.id ?? "");
    setSource(r.source);
    if (r.warning) setMsg(r.warning);
    setBusy(false);
  }

  async function applySelected(mode: StructureMode) {
    if (!selected?.structure) return;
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
    const plan = structureToPlan(project, selected.structure, mode);
    update(project.id, { phases: plan.phases });
    let created = 0;
    for (const draft of plan.taskDrafts) {
      const ar = add(draft);
      if (ar.ok) created += 1;
    }
    const src = source === "ia" ? "IA" : "modelo PH";
    setMsg(
      `«${selected.label}» — ${mode === "substituir" ? plan.phases.length : selected.structure.phases.length} fases · ${created} tarefas novas (${src}).`,
    );
    setBusy(false);
    setProposals(null);
    setSelectedId("");
    setHint("");
  }

  return (
    <section className="mt-10 max-w-2xl border-y border-ink/10 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight text-ink">Gerar estrutura</h2>
          <p className="mt-1 text-sm text-ink/75">
            Até <span className="num text-ink">{STRUCTURE_PROPOSAL_COUNT}</span> propostas (enxuta, equilibrada,
            detalhada, validação, por entregas) a partir do nome «
            {project.name}», do objectivo e da nota.
            {project.due ? (
              <>
                {" "}
                Com prazo ({project.due}), reparte datas pelas fases e tarefas.
              </>
            ) : null}{" "}
            Escolhes uma e ajustas depois nas listas.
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
            if (!open) setMsg("");
            if (!open) {
              setProposals(null);
              setSelectedId("");
            }
          }}
        >
          {open ? "Fechar" : "Gerar estrutura"}
        </button>
      </div>

      {open ? (
        <div className="mt-4 space-y-4">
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

          {!proposals ? (
            <button type="button" className="btn-solid" disabled={busy} onClick={() => void loadProposals()}>
              {busy
                ? "A planear…"
                : hasPhases
                  ? `Ver ${STRUCTURE_PROPOSAL_COUNT} propostas`
                  : `Ver ${STRUCTURE_PROPOSAL_COUNT} propostas de estrutura`}
            </button>
          ) : (
            <>
              <p className="text-[0.82rem] text-ink/65">
                Escolhe uma variante. Podes editar fases, prazos e tarefas depois de aplicar.
              </p>
              <ul className="grid gap-3 sm:grid-cols-1">
                {proposals.map((opt) => {
                  const stats = structureOptionStats(opt.structure);
                  const active = (selectedId || proposals[0]?.id) === opt.id;
                  return (
                    <li key={opt.id}>
                      <button
                        type="button"
                        className={`w-full border px-3 py-3 text-left transition-colors ${
                          active
                            ? "border-ink bg-wash/80 ring-1 ring-inset ring-ink/15"
                            : "border-ink/12 bg-transparent hover:border-ink/25"
                        }`}
                        onClick={() => setSelectedId(opt.id)}
                      >
                        <span className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-medium text-ink">{opt.label}</span>
                          <span className="num text-[0.8rem] text-ink/60">
                            {stats.phases} fases · {stats.tasks} tarefas
                          </span>
                        </span>
                        {opt.summary ? (
                          <span className="mt-1 block text-[0.85rem] text-ink/70">{opt.summary}</span>
                        ) : null}
                        <span className="mt-2 block text-[0.8rem] leading-snug text-ink/55">
                          {opt.structure.phases
                            .map((p) => p.title)
                            .slice(0, 5)
                            .join(" · ")}
                          {opt.structure.phases.length > 5 ? "…" : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap gap-2">
                {hasPhases ? (
                  <>
                    <button
                      type="button"
                      className="btn-solid"
                      disabled={busy || !selected}
                      onClick={() => void applySelected("substituir")}
                    >
                      {busy ? "A aplicar…" : "Usar esta · substituir fases"}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      disabled={busy || !selected}
                      onClick={() => void applySelected("acrescentar")}
                    >
                      Acrescentar estas fases
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn-solid"
                    disabled={busy || !selected}
                    onClick={() => void applySelected("substituir")}
                  >
                    {busy ? "A aplicar…" : "Criar fases e tarefas desta proposta"}
                  </button>
                )}
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={busy}
                  onClick={() => void loadProposals()}
                >
                  Gerar outra vez
                </button>
              </div>
            </>
          )}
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