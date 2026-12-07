import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { activeCompanies } from "../domain/companies";
import { ENTITY } from "../domain/labels";
import { todayIso } from "../domain/money";
import { activeSkills } from "../domain/experiencia";
import { useExperiencia } from "../domain/experienciaStore";
import {
  createPhase,
  entityFromProjectsPath,
  isProjectsNavSegment,
  phasesProgress,
  PROJECT_STATUS_LABEL,
  PROJECT_STATUSES,
  projectsPathFor,
  type Project,
  type ProjectStatus,
} from "../domain/projects";
import {
  nextProjectAction,
  projectStats,
  sortProjectTasks,
  tasksOfProject,
} from "../domain/projectStats";
import { useProjects } from "../domain/projectsStore";
import { useStore } from "../domain/store";
import {
  KANBAN_COLUMNS,
  NEXT_STATUS,
  QUADRANT_LABEL,
  STATUS_LABEL,
  subtasksProgress,
  type Task,
  type TaskQuadrant,
  type TaskStatus,
} from "../domain/tasks";
import { useTasks } from "../domain/tasksStore";
import type { AppState, EntityId } from "../domain/types";
import { useConfirm } from "../ui/ConfirmDialog";
import { EisenhowerMatrix } from "../ui/EisenhowerMatrix";
import { PageHeader } from "../ui/Page";
import { Select, type SelectOption } from "../ui/Select";
import { TaskSubtasks } from "../ui/TaskSubtasks";

function entityOptionsFor(
  state: Pick<AppState, "companies" | "hiddenCompanyIds">,
): SelectOption<EntityId>[] {
  const hidden = new Set(state.hiddenCompanyIds ?? []);
  return [
    { value: "pessoal", label: "Minhas", tone: "pine" },
    ...activeCompanies(state)
      .filter((c) => !hidden.has(c.id))
      .map((c) => ({
        value: c.id as EntityId,
        label: c.short,
        tone: "moss" as const,
      })),
  ];
}

const STATUS_OPTIONS: SelectOption<ProjectStatus>[] = PROJECT_STATUSES.map((s) => ({
  value: s,
  label: PROJECT_STATUS_LABEL[s],
  tone: s === "activo" ? "pine" : s === "parado" ? "copper" : "soft",
}));

const QUADRANT_OPTIONS: SelectOption<TaskQuadrant>[] = [
  { value: "", label: "—" },
  { value: "fazer", label: QUADRANT_LABEL.fazer, tone: "copper" },
  { value: "agendar", label: QUADRANT_LABEL.agendar, tone: "pine" },
  { value: "delegar", label: QUADRANT_LABEL.delegar, tone: "moss" },
  { value: "eliminar", label: QUADRANT_LABEL.eliminar, tone: "rust" },
];

type DetailView = "lista" | "quadro" | "matriz";
type CloseTarget = "parado" | "fechado";
type CloseDisposition = "keep" | "detach" | "done";

export function Projectos() {
  const { ambito } = useParams();
  const { state: financeState } = useStore();
  if (ambito && !isProjectsNavSegment(ambito, financeState)) {
    return <ProjectoDetalhe id={ambito} />;
  }
  const filterEntity = entityFromProjectsPath(ambito, financeState) ?? "all";
  return <ProjectosLista filterEntity={filterEntity} />;
}

function ProjectosLista({ filterEntity }: { filterEntity: EntityId | "all" }) {
  const { projects, add } = useProjects();
  const { tasks } = useTasks();
  const { state: xpState } = useExperiencia();
  const { state: financeState } = useStore();
  const entityOptions = useMemo(() => entityOptionsFor(financeState), [financeState]);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [due, setDue] = useState("");
  const [entityId, setEntityId] = useState<EntityId>(
    filterEntity === "all" ? "pessoal" : filterEntity,
  );
  const [skillId, setSkillId] = useState("");
  const [err, setErr] = useState("");
  const [showForm, setShowForm] = useState(false);

  const skillOptions: SelectOption<string>[] = useMemo(
    () => [
      { value: "", label: "— Sem skill", tone: "soft" },
      ...activeSkills(xpState).map((s) => ({
        value: s.id,
        label: s.name,
        tone: "moss" as const,
      })),
    ],
    [xpState],
  );

  useEffect(() => {
    if (filterEntity !== "all") setEntityId(filterEntity);
  }, [filterEntity]);

  const filtered =
    filterEntity === "all" ? projects : projects.filter((p) => p.entityId === filterEntity);

  const groups = PROJECT_STATUSES.map((status) => ({
    status,
    items: filtered.filter((p) => p.status === status),
  })).filter((g) => g.items.length > 0 || g.status === "activo");

  const listTitle =
    filterEntity === "all"
      ? "Projectos"
      : filterEntity === "pessoal"
        ? "Projectos · Minhas"
        : `Projectos · ${ENTITY[filterEntity]?.short ?? filterEntity}`;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const r = add({ name, note, due, entityId, skillId, status: "activo" });
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    setName("");
    setNote("");
    setDue("");
    setSkillId("");
    setErr("");
    setShowForm(false);
  }

  return (
    <div className="page projectos-app-page">
      <div className="projectos-page-head-desktop">
        <PageHeader title={listTitle} mark="ink">
          Gestão de projectos com o que já tens nas Tarefas: progresso, quadro, prazos e Eisenhower.
          Cada projecto é o contentor; as tarefas são o trabalho.
        </PageHeader>
      </div>

      <div className="mt-2 hidden flex-wrap items-center gap-4 sm:mt-6 sm:flex">
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="border-b border-ink/25 pb-px text-sm text-ink/70 hover:border-ink hover:text-ink"
        >
          {showForm ? "Fechar" : "Novo projecto"}
        </button>
      </div>

      {showForm ? (
        <form onSubmit={onSubmit} className="mt-4 max-w-xl space-y-4 sm:mt-5">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nome do projecto"
            className="w-full border-b border-ink/20 bg-transparent py-2 text-base text-ink outline-none placeholder:text-ink/30 focus:border-ink"
            autoFocus
            required
          />
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Nota (opcional)"
            rows={2}
            className="w-full resize-none border-b border-ink/15 bg-transparent py-2 text-sm text-ink/80 outline-none placeholder:text-ink/30 focus:border-ink"
          />
          <div className="flex flex-wrap items-end gap-4">
            <label className="text-sm text-ink/60">
              <span className="mb-1 block text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">
                Prazo
              </span>
              <input
                type="date"
                value={due}
                onChange={(e) => setDue(e.target.value)}
                className="border border-ink/15 bg-transparent px-2 py-1 text-ink"
              />
            </label>
            <Select value={entityId} onChange={setEntityId} options={entityOptions} aria-label="Âmbito" />
            {skillOptions.length > 1 ? (
              <Select
                value={skillId}
                onChange={setSkillId}
                options={skillOptions}
                aria-label="Skill Experiência"
              />
            ) : null}
          </div>
          {err ? <p className="text-sm text-rust">{err}</p> : null}
          <button
            type="submit"
            className="border border-ink/20 px-4 py-2 text-sm tracking-wide text-ink hover:border-ink hover:bg-ink hover:text-paper"
          >
            Criar
          </button>
        </form>
      ) : null}

      <div className="mt-6 space-y-8 sm:mt-10 sm:space-y-10">
        {groups.map((g) => (
          <section key={g.status}>
            <h2 className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">
              {PROJECT_STATUS_LABEL[g.status]} · {g.items.length}
            </h2>
            {g.items.length === 0 ? (
              <p className="mt-3 text-sm text-ink/40">Nenhum projecto activo.</p>
            ) : (
              <ul className="projectos-list mt-2 sm:mt-3 sm:divide-y sm:divide-ink/10 sm:border-y sm:border-ink/10">
                {g.items.map((p) => (
                  <ProjectCard key={p.id} project={p} tasks={tasks} />
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <div className="tasks-fab-bar sm:hidden">
        <button
          type="button"
          className="tasks-fab-btn"
          onClick={() => {
            setShowForm((v) => !v);
            if (!showForm) {
              window.requestAnimationFrame(() => {
                document
                  .querySelector<HTMLElement>(".projectos-app-page form")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              });
            }
          }}
        >
          {showForm ? "Cancelar" : "Novo projecto"}
        </button>
      </div>
    </div>
  );
}

function ProgressBar({ pct, overdue }: { pct: number; overdue?: boolean }) {
  return (
    <div className="mt-2 h-1 w-full max-w-[12rem] overflow-hidden bg-ink/[0.08]">
      <div
        className={`h-full transition-[width] ${overdue ? "bg-rust/70" : "bg-pine/65"}`}
        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
      />
    </div>
  );
}

function ProjectCard({ project, tasks }: { project: Project; tasks: Task[] }) {
  const s = projectStats(project, tasks);
  return (
    <li className="projectos-card">
      <Link
        to={`/projectos/${project.id}`}
        className="projectos-card-link block py-3.5 transition-colors hover:bg-wash/40 sm:py-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="font-display text-[1.15rem] tracking-tight text-ink sm:text-xl">
                {project.name}
              </span>
              <span className="text-[0.65rem] uppercase tracking-[0.12em] text-ink/40">
                {ENTITY[project.entityId]?.short ?? project.entityId}
              </span>
              {s.projectOverdue ? (
                <span className="text-[0.65rem] uppercase tracking-[0.12em] text-rust">Atrasado</span>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-ink/50">
              <span className="num text-ink/70">{s.progressPct}%</span>
              <span className="mx-1.5 text-ink/25">·</span>
              {s.open} abertas
              {s.overdueTasks > 0 ? (
                <span className="ml-2 text-rust">{s.overdueTasks} atras.</span>
              ) : null}
            </p>
            <ProgressBar pct={s.progressPct} overdue={s.projectOverdue || s.overdueTasks > 0} />
          </div>
          <span className="projectos-card-chevron mt-1 shrink-0 text-ink/25" aria-hidden>
            ›
          </span>
        </div>
      </Link>
    </li>
  );
}

function ProjectoDetalhe({ id }: { id: string }) {
  const { projects, update, remove } = useProjects();
  const { tasks, add, update: updateTask, setStatus, setQuadrant, toggleFocusToday } = useTasks();
  const { state: xpState } = useExperiencia();
  const { state: financeState } = useStore();
  const entityOptions = useMemo(() => entityOptionsFor(financeState), [financeState]);
  const confirm = useConfirm();
  const navigate = useNavigate();
  const project = projects.find((p) => p.id === id);
  const backTo = project ? projectsPathFor(project.entityId) : "/projectos";
  const [title, setTitle] = useState("");
  const [phaseDraft, setPhaseDraft] = useState("");
  const [err, setErr] = useState("");
  const [focusErr, setFocusErr] = useState("");
  const [view, setView] = useState<DetailView>("lista");
  const [attachId, setAttachId] = useState("");
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [closeTarget, setCloseTarget] = useState<CloseTarget | null>(null);

  const skillOptions: SelectOption<string>[] = useMemo(
    () => [
      { value: "", label: "— Sem skill", tone: "soft" },
      ...activeSkills(xpState).map((s) => ({
        value: s.id,
        label: s.name,
        tone: "moss" as const,
      })),
    ],
    [xpState],
  );
  const linkedSkill = project?.skillId
    ? xpState.skills.find((s) => s.id === project.skillId)
    : undefined;
  const phaseStats = project ? phasesProgress(project.phases) : null;

  const mine = useMemo(
    () => sortProjectTasks(tasksOfProject(tasks, id)),
    [tasks, id],
  );
  const openTasks = useMemo(() => mine.filter((t) => t.status !== "feita"), [mine]);
  const stats = project ? projectStats(project, tasks) : null;
  const next = useMemo(() => nextProjectAction(mine), [mine]);
  const attachCandidates = useMemo(() => {
    if (!project) return [];
    return tasks
      .filter(
        (t) =>
          t.entityId === project.entityId &&
          t.status !== "feita" &&
          t.projectId !== project.id,
      )
      .sort((a, b) => a.title.localeCompare(b.title, "pt"))
      .slice(0, 80);
  }, [tasks, project]);
  const today = todayIso();

  if (!project || !stats) {
    return (
      <div className="page">
        <p className="mt-8 text-sm text-ink/55">Este projecto não está na lista.</p>
        <Link to="/projectos" className="mt-4 inline-block border-b border-ink/25 text-sm text-ink/70">
          Voltar
        </Link>
      </div>
    );
  }

  function onAddTask(e: FormEvent) {
    e.preventDefault();
    if (!project) return;
    const r = add({
      entityId: project.entityId,
      title,
      status: "para_fazer",
      area: "projeto",
      projectId: project.id,
    });
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    setTitle("");
    setErr("");
  }

  async function onDelete() {
    const ok = await confirm({
      eyebrow: "Projecto",
      title: "Apagar este projecto?",
      body: `«${project?.name ?? ""}» sai da lista. As tarefas ficam, sem projecto.`,
      confirmLabel: "Apagar",
      danger: true,
    });
    if (!ok || !project) return;
    for (const t of mine) updateTask(t.id, { projectId: "" });
    remove(project.id);
    navigate(backTo);
  }

  function advance(t: Task) {
    const n = NEXT_STATUS[t.status];
    if (n) setStatus(t.id, n);
    else if (t.status !== "feita") setStatus(t.id, "feita");
  }

  function requestClose(target: CloseTarget) {
    if (!project) return;
    if (openTasks.length === 0) {
      update(project.id, { status: target });
      setCloseTarget(null);
      return;
    }
    setCloseTarget(target);
  }

  function applyClose(disposition: CloseDisposition) {
    if (!closeTarget || !project) return;
    if (disposition === "detach") {
      for (const t of openTasks) updateTask(t.id, { projectId: "" });
    } else if (disposition === "done") {
      for (const t of openTasks) setStatus(t.id, "feita");
    }
    update(project.id, { status: closeTarget });
    setCloseTarget(null);
  }

  function onToggleFocus(t: Task) {
    const r = toggleFocusToday(t.id);
    setFocusErr(r.ok ? "" : r.reason);
  }

  return (
    <div className="page projectos-detail-page">
      <Link
        to={backTo}
        className="inline-flex min-h-10 items-center text-[0.75rem] uppercase tracking-[0.12em] text-ink/45 hover:text-ink"
      >
        ← Voltar
      </Link>

      <div className="mt-3 max-w-2xl sm:mt-6">
        <input
          className="w-full border-b border-ink/15 bg-transparent py-1 font-display text-[1.45rem] font-semibold tracking-tight text-ink outline-none focus:border-ink sm:text-[clamp(1.6rem,4vw,2.2rem)]"
          value={project.name}
          onChange={(e) => update(project.id, { name: e.target.value })}
          aria-label="Nome do projecto"
        />
        <textarea
          className="mt-2 w-full resize-none border-b border-ink/10 bg-transparent py-2 text-sm leading-relaxed text-ink/65 outline-none placeholder:text-ink/30 focus:border-ink sm:mt-3"
          rows={2}
          value={project.note}
          onChange={(e) => update(project.id, { note: e.target.value })}
          placeholder="Nota / objectivo do projecto"
        />
      </div>

      {next ? (
        <div className="projectos-next-card mt-5 border border-ink/12 bg-wash/40 p-3.5 sm:mt-8 sm:p-4">
          <p className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">Próxima acção</p>
          <p className="mt-2 font-display text-[1.05rem] tracking-tight text-ink sm:text-lg">
            {next.title}
          </p>
          <p className="mt-1 text-xs text-ink/45">
            {STATUS_LABEL[next.status]}
            {next.due ? ` · prazo ${next.due}` : ""}
            {next.focusToday ? " · no foco de hoje" : ""}
            {next.quadrant ? ` · ${QUADRANT_LABEL[next.quadrant]}` : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-2 sm:gap-3">
            <button type="button" className="btn-ghost text-sm" onClick={() => advance(next)}>
              Avançar
            </button>
            <button
              type="button"
              className="text-sm text-ink/45 hover:text-ink"
              onClick={() => setStatus(next.id, "feita")}
            >
              Marcar feita
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-5 text-sm text-ink/40 sm:mt-8">Sem próxima acção — todas feitas ou vazias.</p>
      )}

      <dl className="projectos-stats mt-5 grid grid-cols-2 gap-4 border-y border-ink/12 py-4 sm:mt-8 sm:grid-cols-4 sm:gap-6 sm:py-6">
        <div>
          <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">Progresso</dt>
          <dd className="num mt-1 text-xl text-ink">{stats.progressPct}%</dd>
          <ProgressBar pct={stats.progressPct} overdue={stats.projectOverdue} />
        </div>
        <div>
          <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">Tarefas</dt>
          <dd className="mt-1 text-xl text-ink">
            <span className="num">{stats.open}</span>
            <span className="text-sm text-ink/40"> abertas</span>
          </dd>
          <p className="mt-0.5 text-xs text-ink/40">
            {stats.done} feitas · {stats.total} no total
          </p>
        </div>
        <div>
          <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">Atenção</dt>
          <dd
            className={`mt-1 text-xl ${
              stats.overdueTasks || stats.projectOverdue ? "text-rust" : "text-ink"
            }`}
          >
            {stats.overdueTasks || stats.projectOverdue ? (
              <>
                <span className="num">{stats.overdueTasks}</span>
                <span className="text-sm"> atrasada(s)</span>
              </>
            ) : (
              <span className="text-sm text-ink/45">Em dia</span>
            )}
          </dd>
          {stats.focusOpen > 0 ? (
            <p className="mt-0.5 text-xs text-ink/40">{stats.focusOpen} no foco de hoje</p>
          ) : null}
        </div>
        <div>
          <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">Quadro</dt>
          <dd className="mt-1 space-y-0.5 text-xs text-ink/55">
            {stats.byStatus
              .filter((c) => c.count > 0)
              .map((c) => (
                <p key={c.status}>
                  {c.label}: <span className="num text-ink/70">{c.count}</span>
                </p>
              ))}
            {stats.total === 0 ? <p className="text-ink/35">Sem tarefas</p> : null}
          </dd>
        </div>
      </dl>

      <div className="mt-6 flex flex-wrap items-end gap-4">
        <label className="text-sm text-ink/60">
          <span className="mb-1 block text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">Estado</span>
          <Select
            value={project.status}
            onChange={(status) => {
              if (status === "parado" || status === "fechado") requestClose(status);
              else {
                setCloseTarget(null);
                update(project.id, { status });
              }
            }}
            options={STATUS_OPTIONS}
            aria-label="Estado"
          />
        </label>
        <label className="text-sm text-ink/60">
          <span className="mb-1 block text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">Prazo</span>
          <input
            type="date"
            value={project.due}
            onChange={(e) => update(project.id, { due: e.target.value })}
            className="border border-ink/15 bg-transparent px-2 py-1 text-ink"
          />
        </label>
        <label className="text-sm text-ink/60">
          <span className="mb-1 block text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">Âmbito</span>
          <Select
            value={project.entityId}
            onChange={(entityId) => update(project.id, { entityId })}
            options={entityOptions}
            aria-label="Âmbito"
          />
        </label>
        <label className="text-sm text-ink/60">
          <span className="mb-1 block text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">
            Skill
          </span>
          <Select
            value={project.skillId}
            onChange={(skillId) => update(project.id, { skillId })}
            options={skillOptions}
            aria-label="Skill Experiência"
          />
        </label>
        <div className="mb-1 flex flex-wrap gap-3">
          {linkedSkill ? (
            <Link
              to="/experiencia"
              className="text-sm text-moss underline-offset-2 hover:text-ink hover:underline"
            >
              Abrir «{linkedSkill.name}»
            </Link>
          ) : null}
          {project.status === "activo" ? (
            <>
              <button
                type="button"
                className="text-sm text-ink/50 hover:text-ink"
                onClick={() => requestClose("parado")}
              >
                Pausar
              </button>
              <button
                type="button"
                className="text-sm text-ink/50 hover:text-ink"
                onClick={() => requestClose("fechado")}
              >
                Fechar
              </button>
            </>
          ) : (
            <button
              type="button"
              className="text-sm text-pine hover:text-ink"
              onClick={() => {
                setCloseTarget(null);
                update(project.id, { status: "activo" });
              }}
            >
              Reactivar
            </button>
          )}
          <Link
            to={`/tarefas/${project.entityId}?project=${encodeURIComponent(project.id)}`}
            className="text-sm text-ink/45 underline-offset-2 hover:text-ink hover:underline"
          >
            Tarefas deste projecto
          </Link>
          <button
            type="button"
            onClick={() => void onDelete()}
            className="text-sm text-ink/35 hover:text-rust"
          >
            Apagar
          </button>
        </div>
      </div>

      {closeTarget ? (
        <div className="mt-5 max-w-xl border border-ink/15 bg-wash/30 p-4" role="dialog" aria-label="Encerrar projecto">
          <p className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">
            {closeTarget === "parado" ? "Pausar projecto" : "Fechar projecto"}
          </p>
          <p className="mt-2 text-sm text-ink/70">
            Há <span className="num text-ink">{openTasks.length}</span> tarefa(s) aberta(s). O que fazer
            com elas?
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className="border border-ink/20 px-3 py-2 text-sm text-ink hover:border-ink hover:bg-ink hover:text-paper"
              onClick={() => applyClose("keep")}
            >
              Manter ligadas
            </button>
            <button
              type="button"
              className="border border-ink/15 px-3 py-2 text-sm text-ink/70 hover:border-ink hover:text-ink"
              onClick={() => applyClose("detach")}
            >
              Tirar do projecto
            </button>
            {closeTarget === "fechado" ? (
              <button
                type="button"
                className="border border-ink/15 px-3 py-2 text-sm text-ink/70 hover:border-ink hover:text-ink"
                onClick={() => applyClose("done")}
              >
                Marcar feitas
              </button>
            ) : null}
            <button
              type="button"
              className="px-3 py-2 text-sm text-ink/40 hover:text-ink"
              onClick={() => setCloseTarget(null)}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      <section className="mt-10 max-w-xl">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">
            Fases
            {phaseStats && phaseStats.total > 0 ? (
              <span className="ml-2 num text-ink/55">
                {phaseStats.done}/{phaseStats.total} · {phaseStats.pct}%
              </span>
            ) : null}
          </h2>
        </div>
        {phaseStats && phaseStats.total > 0 ? (
          <ProgressBar pct={phaseStats.pct} />
        ) : null}
        <ul className="mt-3 divide-y divide-ink/[0.07] border-y border-ink/10">
          {project.phases.map((ph) => (
            <li key={ph.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={ph.done}
                  onChange={() =>
                    update(project.id, {
                      phases: project.phases.map((x) =>
                        x.id === ph.id ? { ...x, done: !x.done } : x,
                      ),
                    })
                  }
                />
                <span className={ph.done ? "text-ink/45 line-through" : ""}>{ph.title}</span>
              </label>
              <input
                type="date"
                value={ph.due}
                onChange={(e) =>
                  update(project.id, {
                    phases: project.phases.map((x) =>
                      x.id === ph.id ? { ...x, due: e.target.value } : x,
                    ),
                  })
                }
                className="border border-ink/10 bg-transparent px-1.5 py-0.5 text-[0.7rem] text-ink/55"
                aria-label={`Prazo da fase ${ph.title}`}
              />
              <button
                type="button"
                className="text-[0.7rem] text-ink/35 hover:text-rust"
                onClick={() =>
                  update(project.id, {
                    phases: project.phases.filter((x) => x.id !== ph.id),
                  })
                }
              >
                Tirar
              </button>
            </li>
          ))}
        </ul>
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const t = phaseDraft.trim();
            if (!t) return;
            update(project.id, { phases: [...project.phases, createPhase(t)] });
            setPhaseDraft("");
          }}
        >
          <input
            value={phaseDraft}
            onChange={(e) => setPhaseDraft(e.target.value)}
            placeholder="Nova fase / marco"
            className="min-w-[12rem] flex-1 border-b border-ink/20 bg-transparent py-2 text-sm text-ink outline-none placeholder:text-ink/30 focus:border-ink"
          />
          <button
            type="submit"
            className="border border-ink/20 px-3 py-1.5 text-sm text-ink hover:border-ink hover:bg-ink hover:text-paper"
          >
            Acrescentar
          </button>
        </form>
      </section>

      <form onSubmit={onAddTask} className="mt-8 flex max-w-xl flex-wrap items-end gap-3">
        <label className="min-w-[12rem] flex-1 text-sm text-ink/60">
          <span className="mb-1 block text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">
            Nova tarefa
          </span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="O que falta fazer"
            className="w-full border-b border-ink/20 bg-transparent py-2 text-ink outline-none placeholder:text-ink/30 focus:border-ink"
          />
        </label>
        <button
          type="submit"
          className="border border-ink/20 px-3 py-2 text-sm text-ink hover:border-ink hover:bg-ink hover:text-paper"
        >
          Acrescentar
        </button>
      </form>
      {err ? <p className="mt-2 text-sm text-rust">{err}</p> : null}
      {focusErr ? <p className="mt-2 text-sm text-rust">{focusErr}</p> : null}

      {attachCandidates.length > 0 ? (
        <div className="mt-6 flex max-w-xl flex-wrap items-end gap-3">
          <label className="min-w-[12rem] flex-1 text-sm text-ink/60">
            <span className="mb-1 block text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">
              Ligar tarefa existente
            </span>
            <Select
              value={attachId}
              onChange={setAttachId}
              options={[
                { value: "", label: "Escolher…" },
                ...attachCandidates.map((t) => ({
                  value: t.id,
                  label: t.title.length > 48 ? `${t.title.slice(0, 46)}…` : t.title,
                })),
              ]}
            />
          </label>
          <button
            type="button"
            className="border border-ink/20 px-3 py-2 text-sm text-ink hover:border-ink hover:bg-ink hover:text-paper disabled:opacity-40"
            disabled={!attachId}
            onClick={() => {
              if (!attachId) return;
              updateTask(attachId, { projectId: project.id });
              setAttachId("");
            }}
          >
            Ligar
          </button>
        </div>
      ) : null}

      <div
        className="projectos-vista-bar app-seg-row mt-6 sm:mt-8"
        role="tablist"
        aria-label="Vista do projecto"
      >
        {(
          [
            ["lista", "Lista"],
            ["quadro", "Quadro"],
            ["matriz", "Eisenhower"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={view === key}
            className={`app-seg ${view === key ? "app-seg-active" : ""}`}
            onClick={() => setView(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {view === "lista" ? (
        <TaskListView
          items={mine}
          today={today}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onAdvance={advance}
          onToggleDone={(t) => setStatus(t.id, t.status === "feita" ? "para_fazer" : "feita")}
          onDetach={(t) => updateTask(t.id, { projectId: "" })}
          onDue={(t, due) => updateTask(t.id, { due })}
          onQuadrant={(t, q) => setQuadrant(t.id, q)}
          onToggleFocus={onToggleFocus}
          onSubtasks={(t, subtasks) => updateTask(t.id, { subtasks })}
        />
      ) : view === "quadro" ? (
        <KanbanView
          items={mine}
          onSetStatus={(t, status) => setStatus(t.id, status)}
          onDetach={(t) => updateTask(t.id, { projectId: "" })}
        />
      ) : (
        <EisenhowerMatrix
          tasks={mine}
          onSetQuadrant={setQuadrant}
          onSelect={(t) => setSelectedId(t.id)}
          selectedId={selectedId}
        />
      )}
    </div>
  );
}

function TaskListView({
  items,
  today,
  selectedId,
  onSelect,
  onAdvance,
  onToggleDone,
  onDetach,
  onDue,
  onQuadrant,
  onToggleFocus,
  onSubtasks,
}: {
  items: Task[];
  today: string;
  selectedId?: string;
  onSelect: (id: string) => void;
  onAdvance: (t: Task) => void;
  onToggleDone: (t: Task) => void;
  onDetach: (t: Task) => void;
  onDue: (t: Task, due: string) => void;
  onQuadrant: (t: Task, q: TaskQuadrant) => void;
  onToggleFocus: (t: Task) => void;
  onSubtasks: (t: Task, subtasks: Task["subtasks"]) => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (items.length === 0) {
    return <p className="mt-6 text-sm text-ink/40">Ainda sem tarefas neste projecto.</p>;
  }
  return (
    <ul className="mt-4 divide-y divide-ink/[0.07] border-y border-ink/10">
      {items.map((t) => {
        const done = t.status === "feita";
        const late = Boolean(!done && t.due && t.due < today);
        const sub = subtasksProgress(t.subtasks);
        const open = expanded === t.id;
        const selected = selectedId === t.id;
        return (
          <li
            key={t.id}
            className={`py-3.5 ${selected ? "bg-wash/50" : ""}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => {
                  onSelect(t.id);
                  setExpanded((cur) => (cur === t.id ? null : t.id));
                }}
              >
                <p className={done ? "text-ink/45 line-through" : "text-ink"}>
                  {t.title}
                  <span className="ml-2 text-[0.65rem] uppercase tracking-[0.1em] text-ink/35">
                    {STATUS_LABEL[t.status]}
                  </span>
                  {t.quadrant ? (
                    <span className="ml-2 text-[0.65rem] uppercase tracking-[0.1em] text-ink/30">
                      {QUADRANT_LABEL[t.quadrant]}
                    </span>
                  ) : null}
                  {t.focusToday && !done ? (
                    <span className="ml-2 text-[0.65rem] uppercase tracking-[0.1em] text-pine">Hoje</span>
                  ) : null}
                  {late ? (
                    <span className="ml-2 text-[0.65rem] uppercase tracking-[0.1em] text-rust">
                      Atrasada
                    </span>
                  ) : null}
                </p>
                {sub.total > 0 ? (
                  <p className="mt-0.5 text-xs text-ink/40">
                    Checklist {sub.done}/{sub.total}
                  </p>
                ) : null}
              </button>
              <span className="flex flex-wrap items-center gap-2 text-[0.72rem]">
                <input
                  type="date"
                  value={t.due}
                  onChange={(e) => onDue(t, e.target.value)}
                  className="border border-ink/10 bg-transparent px-1.5 py-0.5 text-[0.7rem] text-ink/55"
                  aria-label="Prazo da tarefa"
                />
                <Select
                  inline
                  menuAlign="right"
                  aria-label="Eisenhower"
                  className="!min-h-0 !min-w-[7.5rem]"
                  value={t.quadrant}
                  onChange={(q) => onQuadrant(t, q)}
                  options={QUADRANT_OPTIONS}
                />
                {!done ? (
                  <button
                    type="button"
                    className={`px-1.5 uppercase tracking-[0.1em] ${
                      t.focusToday ? "text-pine" : "text-ink/40 hover:text-ink"
                    }`}
                    onClick={() => onToggleFocus(t)}
                  >
                    {t.focusToday ? "Hoje ✓" : "Hoje"}
                  </button>
                ) : null}
                {!done && NEXT_STATUS[t.status] ? (
                  <button type="button" onClick={() => onAdvance(t)} className="text-ink/50 hover:text-ink">
                    Avançar
                  </button>
                ) : null}
                <button type="button" onClick={() => onToggleDone(t)} className="text-ink/50 hover:text-ink">
                  {done ? "Reabrir" : "Feito"}
                </button>
                <button type="button" onClick={() => onDetach(t)} className="text-ink/35 hover:text-ink">
                  Tirar
                </button>
              </span>
            </div>
            {open ? (
              <div className="mt-3 max-w-xl pl-0.5">
                <TaskSubtasks
                  subtasks={t.subtasks ?? []}
                  disabled={done}
                  onChange={(next) => onSubtasks(t, next)}
                />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function KanbanView({
  items,
  onSetStatus,
  onDetach,
}: {
  items: Task[];
  onSetStatus: (t: Task, status: TaskStatus) => void;
  onDetach: (t: Task) => void;
}) {
  const cols = KANBAN_COLUMNS.filter(
    (s) => s === "para_fazer" || s === "planejar" || s === "executar" || s === "revisar" || s === "feita",
  );
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
      {cols.map((status) => {
        const col = items.filter((t) => t.status === status);
        return (
          <section key={status} className="min-w-0 border border-ink/10 p-3">
            <h3 className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">
              {STATUS_LABEL[status]} · {col.length}
            </h3>
            <ul className="mt-3 space-y-2">
              {col.map((t) => (
                <li key={t.id} className="border-b border-ink/[0.06] pb-2">
                  <p className="text-sm text-ink">{t.title}</p>
                  <p className="mt-0.5 text-[0.65rem] uppercase tracking-[0.1em] text-ink/30">
                    {t.quadrant ? QUADRANT_LABEL[t.quadrant] : "Sem quadrante"}
                    {t.focusToday ? " · Hoje" : ""}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-2 text-[0.65rem]">
                    {NEXT_STATUS[t.status] ? (
                      <button
                        type="button"
                        className="text-ink/45 hover:text-ink"
                        onClick={() => onSetStatus(t, NEXT_STATUS[t.status]!)}
                      >
                        → {STATUS_LABEL[NEXT_STATUS[t.status]!]}
                      </button>
                    ) : null}
                    <button type="button" className="text-ink/30 hover:text-ink" onClick={() => onDetach(t)}>
                      Tirar
                    </button>
                  </div>
                </li>
              ))}
              {col.length === 0 ? <p className="text-xs text-ink/30">—</p> : null}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

