import { useMemo, useState } from "react";
import { formatDatePt } from "../domain/money";
import type { Project } from "../domain/projects";
import {
  requestProjectStructureOptions,
  STRUCTURE_PROPOSAL_COUNT,
  structureOptionStats,
  structurePreviewRows,
  structureToPlan,
  type StructureMode,
  type StructureOption,
} from "../domain/projectStructure";
import { useProjects } from "../domain/projectsStore";
import { useTasks } from "../domain/tasksStore";
import { useConfirm } from "./ConfirmDialog";

function StructureProposalPreview({
  project,
  option,
  previewMode,
  hasExistingPhases,
}: {
  project: Project;
  option: StructureOption;
  previewMode: StructureMode;
  hasExistingPhases: boolean;
}) {
  const rows = useMemo(
    () => structurePreviewRows(project, option.structure, previewMode),
    [project, option.structure, previewMode],
  );

  return (
    <section
      className="mt-4 border border-ink/12 bg-wash/50 p-4"
      aria-label={`Pré-visualização ${option.label}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[0.8rem] font-medium uppercase tracking-wide text-ink/65">
          Pré-visualização · {option.label}
        </h3>
        <span className="num text-[0.8rem] text-ink/55">
          {rows.length} fases · {rows.reduce((n, r) => n + r.tasks.length, 0)} tarefas
        </span>
      </div>
      {hasExistingPhases ? (
        <p className="mt-1 text-[0.78rem] text-ink/55">
          Prazos reflectem «{previewMode === "substituir" ? "Substituir fases" : "Acrescentar fases"}».
        </p>
      ) : null}
      <ol className="mt-3 space-y-4">
        {rows.map((row, idx) => (
          <li key={row.phase.id} className="border-l-2 border-copper/35 pl-3">
            <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm font-medium text-ink">
              <span className="num text-ink/45">{idx + 1}.</span>
              {row.phase.title}
              {row.phase.due ? (
                <span className="num text-[0.8rem] font-normal text-ink/60">
                  até {formatDatePt(row.phase.due)}
                </span>
              ) : null}
            </p>
            {row.description ? (
              <p className="mt-0.5 text-[0.82rem] text-ink/65">{row.description}</p>
            ) : null}
            {row.tasks.length > 0 ? (
              <ul className="mt-2 space-y-1.5">
                {row.tasks.map((t, j) => (
                  <li
                    key={`${row.phase.id}-${j}`}
                    className="flex flex-wrap items-baseline gap-x-2 text-[0.85rem] text-ink/85"
                  >
                    <span className="text-ink/35" aria-hidden>
                      ·
                    </span>
                    <span className="min-w-0 flex-1">{t.title}</span>
                    {t.due ? (
                      <span className="num shrink-0 text-[0.78rem] text-ink/50">
                        {formatDatePt(t.due)}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[0.8rem] text-ink/50">Sem tarefas nesta fase.</p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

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
  const [previewMode, setPreviewMode] = useState<StructureMode>("substituir");
  const [previewOpen, setPreviewOpen] = useState<Record<string, boolean>>({});

  const hasPhases = project.phases.length > 0;
  const hasTasks = tasks.some((t) => t.projectId === project.id);
  const selected = proposals?.find((o) => o.id === selectedId) ?? proposals?.[0] ?? null;

  function togglePreview(id: string) {
    setPreviewOpen((m) => ({ ...m, [id]: !m[id] }));
    setSelectedId(id);
  }

  async function loadProposals() {
    setBusy(true);
    setErr("");
    setMsg("");
    setProposals(null);
    setSelectedId("");
    setPreviewOpen({});
    const r = await requestProjectStructureOptions(project, hint);
    if (!r.ok) {
      setErr(r.reason);
      setBusy(false);
      return;
    }
    setProposals(r.options);
    const first = r.options[0]?.id ?? "";
    setSelectedId(first);
    if (first) setPreviewOpen({ [first]: true });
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
    setPreviewOpen({});
    setHint("");
  }

  return (
    <section className="mt-10 max-w-3xl border-y border-ink/10 py-5">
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
            Pré-visualiza fases e tarefas antes de aplicar.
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
              setPreviewOpen({});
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
                Escolhe uma variante e abre a pré-visualização. Ajustas depois nas listas.
              </p>
              {hasPhases ? (
                <div className="flex flex-wrap items-center gap-2 text-[0.82rem] text-ink/70">
                  <span>Prazos na pré-visualização:</span>
                  <PreviewModeSwitch value={previewMode} onChange={setPreviewMode} />
                </div>
              ) : null}
              <ul className="grid gap-3">
                {proposals.map((opt) => {
                  const stats = structureOptionStats(opt.structure);
                  const active = (selectedId || proposals[0]?.id) === opt.id;
                  const expanded = previewOpen[opt.id];
                  return (
                    <li key={opt.id} className={active ? "ring-1 ring-inset ring-ink/10" : ""}>
                      <div
                        className={`flex flex-wrap items-stretch gap-0 border ${
                          active ? "border-ink bg-wash/80" : "border-ink/12 bg-transparent"
                        }`}
                      >
                        <button
                          type="button"
                          className="min-w-0 flex-1 px-3 py-3 text-left hover:bg-wash/40"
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
                        </button>
                        <button
                          type="button"
                          className="border-l border-ink/10 px-3 py-3 text-[0.82rem] text-ink/70 hover:bg-wash/60 hover:text-ink"
                          aria-expanded={expanded}
                          onClick={() => togglePreview(opt.id)}
                        >
                          {expanded ? "Ocultar" : "Pré-visualizar"}
                        </button>
                      </div>
                      {expanded ? (
                        <StructureProposalPreview
                          project={project}
                          option={opt}
                          previewMode={previewMode}
                          hasExistingPhases={hasPhases}
                        />
                      ) : null}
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

function PreviewModeSwitch({
  value,
  onChange,
}: {
  value: StructureMode;
  onChange: (m: StructureMode) => void;
}) {
  return (
    <span className="inline-flex rounded-sm border border-ink/15">
      {(
        [
          ["substituir", "Substituir"],
          ["acrescentar", "Acrescentar"],
        ] as const
      ).map(([key, label]) => (
        <button
          key={key}
          type="button"
          className={`px-2 py-0.5 text-[0.78rem] ${
            value === key ? "bg-ink text-paper" : "text-ink/70 hover:text-ink"
          }`}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </span>
  );
}