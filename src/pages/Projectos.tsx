import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ENTITY } from "../domain/labels";
import { todayIso } from "../domain/money";
import {
  PROJECT_STATUS_LABEL,
  PROJECT_STATUSES,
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
import {
  KANBAN_COLUMNS,
  NEXT_STATUS,
  STATUS_LABEL,
  subtasksProgress,
  type Task,
  type TaskStatus,
} from "../domain/tasks";
import { useTasks } from "../domain/tasksStore";
import type { EntityId } from "../domain/types";
import { COMPANIES } from "../domain/types";
import { useConfirm } from "../ui/ConfirmDialog";
import { Mark, PageHeader } from "../ui/Page";
import { Select, type SelectOption } from "../ui/Select";

const ENTITY_OPTIONS: SelectOption<EntityId>[] = [
  { value: "pessoal", label: "Minhas", tone: "pine" },
  ...COMPANIES.map((id) => ({
    value: id,
    label: ENTITY[id].short,
    tone: "moss" as const,
  })),
];

const STATUS_OPTIONS: SelectOption<ProjectStatus>[] = PROJECT_STATUSES.map((s) => ({
  value: s,
  label: PROJECT_STATUS_LABEL[s],
  tone: s === "activo" ? "pine" : s === "parado" ? "copper" : "soft",
}));

export function Projectos() {
  const { id } = useParams();
  if (id) return <ProjectoDetalhe id={id} />;
  return <ProjectosLista />;
}

function ProjectosLista() {
  const { projects, add, syncStatus, syncError } = useProjects();
  const { tasks } = useTasks();
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [due, setDue] = useState("");
  const [entityId, setEntityId] = useState<EntityId>("pessoal");
  const [err, setErr] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [filterEntity, setFilterEntity] = useState<EntityId | "all">("all");

  const filtered =
    filterEntity === "all" ? projects : projects.filter((p) => p.entityId === filterEntity);

  const groups = PROJECT_STATUSES.map((status) => ({
    status,
    items: filtered.filter((p) => p.status === status),
  })).filter((g) => g.items.length > 0 || g.status === "activo");

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const r = add({ name, note, due, entityId, status: "activo" });
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    setName("");
    setNote("");
    setDue("");
    setErr("");
    setShowForm(false);
  }

  return (
    <div className="page">
      <ProjectosHead syncStatus={syncStatus} syncError={syncError} />
      <PageHeader title="Projectos" mark="ink">
        Gestão de projectos com o que já tens nas Tarefas: progresso, quadro, prazos e Eisenhower.
        Cada projecto é o contentor; as tarefas são o trabalho.
      </PageHeader>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="border-b border-ink/25 pb-px text-sm text-ink/70 hover:border-ink hover:text-ink"
        >
          {showForm ? "Fechar" : "Novo projecto"}
        </button>
        <label className="flex items-center gap-2 text-sm text-ink/50">
          <span className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/35">Âmbito</span>
          <Select
            value={filterEntity}
            onChange={setFilterEntity}
            options={[
              { value: "all", label: "Todos" },
              ...ENTITY_OPTIONS,
            ]}
            aria-label="Filtrar âmbito"
          />
        </label>
      </div>

      {showForm ? (
        <form onSubmit={onSubmit} className="mt-5 max-w-xl space-y-4">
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
            <Select value={entityId} onChange={setEntityId} options={ENTITY_OPTIONS} aria-label="Âmbito" />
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

      <div className="mt-10 space-y-10">
        {groups.map((g) => (
          <section key={g.status}>
            <h2 className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">
              {PROJECT_STATUS_LABEL[g.status]} · {g.items.length}
            </h2>
            {g.items.length === 0 ? (
              <p className="mt-3 text-sm text-ink/40">Nenhum projecto activo.</p>
            ) : (
              <ul className="mt-3 divide-y divide-ink/10 border-y border-ink/10">
                {g.items.map((p) => (
                  <ProjectCard key={p.id} project={p} tasks={tasks} />
                ))}
              </ul>
            )}
          </section>
        ))}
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
    <li>
      <Link
        to={`/projectos/${project.id}`}
        className="block py-4 transition-colors hover:bg-wash/40"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <span>
            <span className="font-display text-xl tracking-tight text-ink">{project.name}</span>
            <span className="ml-3 text-[0.65rem] uppercase tracking-[0.12em] text-ink/40">
              {ENTITY[project.entityId]?.short ?? project.entityId}
            </span>
            {s.projectOverdue ? (
              <span className="ml-2 text-[0.65rem] uppercase tracking-[0.12em] text-rust">Atrasado</span>
            ) : null}
          </span>
          <span className="text-sm text-ink/50">
            <span className="num">{s.progressPct}%</span>
            <span className="mx-1.5 text-ink/25">·</span>
            {s.open} por fazer
            {s.done ? ` · ${s.done} feitas` : ""}
            {s.overdueTasks > 0 ? (
              <span className="ml-2 text-rust">{s.overdueTasks} atrasada(s)</span>
            ) : null}
            {project.due ? <span className="num ml-3 text-ink/40">{project.due}</span> : null}
          </span>
        </div>
        <ProgressBar pct={s.progressPct} overdue={s.projectOverdue || s.overdueTasks > 0} />
      </Link>
    </li>
  );
}

function ProjectoDetalhe({ id }: { id: string }) {
  const { projects, update, remove } = useProjects();
  const { tasks, add, update: updateTask, setStatus } = useTasks();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const project = projects.find((p) => p.id === id);
  const [title, setTitle] = useState("");
  const [err, setErr] = useState("");
  const [view, setView] = useState<"lista" | "quadro">("lista");
  const [attachId, setAttachId] = useState("");

  const mine = useMemo(
    () => sortProjectTasks(tasksOfProject(tasks, id)),
    [tasks, id],
  );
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
        <ProjectosHead />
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
    });
    if (!ok || !project) return;
    for (const t of mine) updateTask(t.id, { projectId: "" });
    remove(project.id);
    navigate("/projectos");
  }

  function advance(t: Task) {
    const next = NEXT_STATUS[t.status];
    if (next) setStatus(t.id, next);
    else if (t.status !== "feita") setStatus(t.id, "feita");
  }

  return (
    <div className="page">
      <ProjectosHead />
      <Link to="/projectos" className="text-[0.75rem] uppercase tracking-[0.12em] text-ink/45 hover:text-ink">
        ← Projectos
      </Link>

      <div className="mt-6 max-w-2xl">
        <input
          className="w-full border-b border-ink/15 bg-transparent py-1 font-display text-[clamp(1.6rem,4vw,2.2rem)] font-semibold tracking-tight text-ink outline-none focus:border-ink"
          value={project.name}
          onChange={(e) => update(project.id, { name: e.target.value })}
          aria-label="Nome do projecto"
        />
        <textarea
          className="mt-3 w-full resize-none border-b border-ink/10 bg-transparent py-2 text-sm leading-relaxed text-ink/65 outline-none placeholder:text-ink/30 focus:border-ink"
          rows={2}
          value={project.note}
          onChange={(e) => update(project.id, { note: e.target.value })}
          placeholder="Nota / objectivo do projecto"
        />
      </div>

      {next ? (
        <div className="mt-8 border border-ink/12 bg-wash/40 p-4">
          <p className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">Próxima acção</p>
          <p className="mt-2 font-display text-lg tracking-tight text-ink">{next.title}</p>
          <p className="mt-1 text-xs text-ink/45">
            {STATUS_LABEL[next.status]}
            {next.due ? ` · prazo ${next.due}` : ""}
            {next.focusToday ? " · no foco de hoje" : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              className="btn-ghost text-sm"
              onClick={() => advance(next)}
            >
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
        <p className="mt-8 text-sm text-ink/40">Sem próxima acção — todas feitas ou vazias.</p>
      )}

      <dl className="mt-8 grid gap-6 border-y border-ink/12 py-6 sm:grid-cols-4">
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
          <p className="mt-0.5 text-xs text-ink/40">{stats.done} feitas · {stats.total} no total</p>
        </div>
        <div>
          <dt className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">Atenção</dt>
          <dd className={`mt-1 text-xl ${stats.overdueTasks || stats.projectOverdue ? "text-rust" : "text-ink"}`}>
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
            onChange={(status) => update(project.id, { status })}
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
            options={ENTITY_OPTIONS}
            aria-label="Âmbito"
          />
        </label>
        <Link
          to={`/tarefas/${project.entityId}?project=${encodeURIComponent(project.id)}`}
          className="mb-1 text-sm text-ink/45 underline-offset-2 hover:text-ink hover:underline"
        >
          Tarefas deste projecto
        </Link>
        <button type="button" onClick={() => void onDelete()} className="mb-1 text-sm text-ink/35 hover:text-rust">
          Apagar projecto
        </button>
      </div>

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

      <div className="mt-8 flex gap-4 text-[0.7rem] uppercase tracking-[0.14em]">
        <button
          type="button"
          className={view === "lista" ? "text-ink" : "text-ink/35 hover:text-ink"}
          onClick={() => setView("lista")}
        >
          Lista
        </button>
        <button
          type="button"
          className={view === "quadro" ? "text-ink" : "text-ink/35 hover:text-ink"}
          onClick={() => setView("quadro")}
        >
          Quadro
        </button>
      </div>

      {view === "lista" ? (
        <TaskListView
          items={mine}
          today={today}
          onAdvance={advance}
          onToggleDone={(t) => setStatus(t.id, t.status === "feita" ? "para_fazer" : "feita")}
          onDetach={(t) => updateTask(t.id, { projectId: "" })}
          onDue={(t, due) => updateTask(t.id, { due })}
        />
      ) : (
        <KanbanView
          items={mine}
          onSetStatus={(t, status) => setStatus(t.id, status)}
          onDetach={(t) => updateTask(t.id, { projectId: "" })}
        />
      )}
    </div>
  );
}

function TaskListView({
  items,
  today,
  onAdvance,
  onToggleDone,
  onDetach,
  onDue,
}: {
  items: Task[];
  today: string;
  onAdvance: (t: Task) => void;
  onToggleDone: (t: Task) => void;
  onDetach: (t: Task) => void;
  onDue: (t: Task, due: string) => void;
}) {
  if (items.length === 0) {
    return <p className="mt-6 text-sm text-ink/40">Ainda sem tarefas neste projecto.</p>;
  }
  return (
    <ul className="mt-4 divide-y divide-ink/[0.07] border-y border-ink/10">
      {items.map((t) => {
        const done = t.status === "feita";
        const late = Boolean(!done && t.due && t.due < today);
        const sub = subtasksProgress(t.subtasks);
        return (
          <li key={t.id} className="flex flex-wrap items-baseline justify-between gap-3 py-3.5">
            <div className="min-w-0 flex-1">
              <p className={done ? "text-ink/45 line-through" : "text-ink"}>
                {t.title}
                <span className="ml-2 text-[0.65rem] uppercase tracking-[0.1em] text-ink/35">
                  {STATUS_LABEL[t.status]}
                </span>
                {t.quadrant ? (
                  <span className="ml-2 text-[0.65rem] uppercase tracking-[0.1em] text-ink/30">
                    {t.quadrant}
                  </span>
                ) : null}
                {t.focusToday && !done ? (
                  <span className="ml-2 text-[0.65rem] uppercase tracking-[0.1em] text-copper">Hoje</span>
                ) : null}
                {late ? (
                  <span className="ml-2 text-[0.65rem] uppercase tracking-[0.1em] text-rust">Atrasada</span>
                ) : null}
              </p>
              {sub.total > 0 ? (
                <p className="mt-0.5 text-xs text-ink/40">
                  Checklist {sub.done}/{sub.total}
                </p>
              ) : null}
            </div>
            <span className="flex flex-wrap items-center gap-3 text-[0.72rem]">
              <input
                type="date"
                value={t.due}
                onChange={(e) => onDue(t, e.target.value)}
                className="border border-ink/10 bg-transparent px-1.5 py-0.5 text-[0.7rem] text-ink/55"
                aria-label="Prazo da tarefa"
              />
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

function ProjectosHead({
  syncStatus,
  syncError,
}: {
  syncStatus?: string;
  syncError?: string;
}) {
  return (
    <header className="mb-8">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <Link
          to="/"
          className="brand inline-flex items-end gap-0.5 text-[1.85rem] text-ink transition-opacity hover:opacity-70 sm:text-[2.35rem]"
          title="Voltar ao hub"
        >
          <span>PH</span>
          <img src="/logo.png?v=3" alt="" width={48} height={48} className="-ml-0.5 mb-[0.08em] h-[1.05em] w-auto" />
        </Link>
        <span className="eyebrow mb-1.5">Projectos</span>
        <Link to="/tarefas" className="mb-1.5 ml-auto text-[0.75rem] text-ink/45 hover:text-ink">
          Tarefas
        </Link>
      </div>
      {syncStatus && syncStatus !== "synced" && syncStatus !== "saving" && syncStatus !== "loading" ? (
        <p className="mt-3 text-sm text-rust">
          Sync: {syncError || syncStatus}
        </p>
      ) : null}
      <div className="mt-4 flex items-center gap-3">
        <Mark />
        <span className="sep-line flex-1" />
      </div>
    </header>
  );
}
