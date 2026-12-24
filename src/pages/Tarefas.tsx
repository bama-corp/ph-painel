import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { activeSkills } from "../domain/experiencia";
import { useExperiencia } from "../domain/experienciaStore";
import { ENTITY } from "../domain/labels";
import { matchesText } from "../domain/ledgerEdit";
import { useProjects } from "../domain/projectsStore";
import { isoWeekday, todayYmd } from "../domain/routines";
import {
  areaLabel,
  areasOpenCount,
  bundlesOf,
  entityFromTasksPath,
  nextOccurrence,
  rankByImpact,
  TASK_AREA_LABEL,
  TASK_AREAS,
  tasksOf,
  tasksPathFor,
  WEEKDAY_AREA_FOCUS,
  type Task,
  type TaskArea,
  type TaskStatus,
} from "../domain/tasks";
import { dayGroups, dayPriority } from "../domain/tasksDay";
import {
  buildReviewSnapshot,
  clearReviewDone,
  clearWeeklyReviewDone,
  dueUrgency,
  formatWeekLabel,
  isReviewMarkedDone,
  isWeeklyReviewDone,
  LIST_PAGE_SIZE,
  markReviewDone,
  markWeeklyReviewDone,
  type ReviewSnapshot,
  type TasksVista,
} from "../domain/tasksReview";
import { useTasks } from "../domain/tasksStore";
import { EisenhowerMatrix } from "../ui/EisenhowerMatrix";
import { FocusTimer } from "../ui/FocusTimer";
import { KanbanBoard } from "../ui/KanbanBoard";
import { Mark, Sep, type MarkTone } from "../ui/Page";
import { PagedList } from "../ui/Pager";
import type { SelectOption } from "../ui/Select";
import { TaskCapture, type CaptureDraft } from "../ui/TaskCapture";
import { TaskPriority } from "../ui/TaskPriority";
import { TaskRow } from "../ui/TaskRow";
import { TasksBrief } from "../ui/TasksBrief";
import { TaskSheet, type TaskPatch } from "../ui/TaskSheet";
import { useUndo } from "../ui/Undo";

type AreaFilter = "" | "hoje" | Exclude<TaskArea, "">;

const VISTAS: [TasksVista, string][] = [
  ["dia", "Dia"],
  ["lista", "Lista"],
  ["revisao", "Revisão"],
  ["matriz", "Matriz"],
  ["kanban", "Quadro"],
];

export function Tarefas() {
  const { ambito } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { hash, key: locationKey } = useLocation();
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const projectFilter = searchParams.get("project")?.trim() || "";
  const query = searchParams.get("q") ?? "";
  const entityId = entityFromTasksPath(ambito);
  const isMine = entityId === "pessoal";
  const scopeName = ENTITY[entityId]?.short ?? entityId;
  const { tasks, add, setStatus, setQuadrant, update, remove, restore } = useTasks();
  const { projects } = useProjects();
  const { state: xpState } = useExperiencia();
  const offerUndo = useUndo();

  const [vista, setVista] = useState<TasksVista>("dia");
  const [areaFilter, setAreaFilter] = useState<AreaFilter>("");
  const [bundleFilter, setBundleFilter] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [added, setAdded] = useState("");

  const today = todayYmd();
  const todayFocus = WEEKDAY_AREA_FOCUS[isoWeekday()];
  const listAll = tasksOf(tasks, entityId);
  const bundles = bundlesOf(tasks, entityId);
  const areaCounts = areasOpenCount(tasks, entityId);
  const areas = TASK_AREAS.filter((a) => areaCounts[a] > 0 || areaFilter === a);

  /** O foco do dia escolhe as áreas, mas nunca esconde o que já está em atraso. */
  const visible = (t: Task) => {
    if (projectFilter && t.projectId !== projectFilter) return false;
    if (bundleFilter && t.bundle !== bundleFilter) return false;
    if (areaFilter === "") return true;
    if (areaFilter !== "hoje") return t.area === areaFilter;
    return (
      todayFocus.areas.includes(t.area as Exclude<TaskArea, "">) ||
      (t.status !== "feita" && dueUrgency(t.due, today) === "overdue")
    );
  };
  const list = listAll.filter(visible);
  const openRanked = rankByImpact(list.filter((t) => t.status !== "feita"), today);
  // A prioridade é do dia, não do filtro: vê-se sempre.
  const priority = dayPriority(listAll, today);
  const groups = dayGroups(list, today, priority?.id);
  const review = buildReviewSnapshot(
    tasks.filter((t) => t.entityId !== entityId || visible(t)),
    entityId,
  );
  const selected = selectedId ? tasks.find((t) => t.id === selectedId) : undefined;
  /** Mudar de filtro ou de âmbito volta à página 1. */
  const listKey = [entityId, areaFilter, bundleFilter, projectFilter].join("|");

  useEffect(() => {
    setBundleFilter("");
    setAreaFilter("");
    setVista("dia");
    setSelectedId(null);
  }, [entityId]);

  // #dia · #lista · #revisao vêm do briefing: abre a vista sem filtro de área,
  // para que a tarefa de que ele fala esteja mesmo à vista.
  useEffect(() => {
    const alvo = hash.slice(1);
    if (alvo !== "dia" && alvo !== "lista" && alvo !== "revisao") return;
    setVista(alvo);
    setAreaFilter("");
    toolbarRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hash, locationKey, entityId]);

  useEffect(() => {
    if (!added) return;
    const t = window.setTimeout(() => setAdded(""), 5000);
    return () => window.clearTimeout(t);
  }, [added]);

  const projectOptions: SelectOption<string>[] = [
    { value: "", label: "Sem projecto", tone: "soft" },
    ...projects
      .filter((p) => p.status === "activo")
      .map((p) => ({ value: p.id, label: p.name, tone: "pine" as const })),
  ];
  const skillOptions: SelectOption<string>[] = useMemo(
    () => [
      { value: "", label: "Nenhuma", tone: "soft" },
      ...activeSkills(xpState).map((s) => ({ value: s.id, label: s.name, tone: "moss" as const })),
    ],
    [xpState],
  );

  /* —— Acções —— */

  function report<R extends { ok: true } | { ok: false; reason: string }>(r: R): R {
    setErr(r.ok ? "" : r.reason);
    return r;
  }

  function complete(t: Task, twoMin = false) {
    const next = nextOccurrence(t, todayYmd());
    const createsNext = next !== null && !tasks.some((x) => x.id === next.id);
    const r = report(
      twoMin ? update(t.id, { timeboxMin: 2, status: "feita" }) : setStatus(t.id, "feita"),
    );
    if (!r.ok) return r;
    setSelectedId(null);
    offerUndo(`Concluída: «${t.title}»`, () => {
      update(t.id, { status: t.status, timeboxMin: t.timeboxMin });
      if (createsNext) remove(next.id);
    });
    return r;
  }

  function changeStatus(t: Task, status: TaskStatus) {
    return status === "feita" && t.status !== "feita" ? complete(t) : report(setStatus(t.id, status));
  }

  /** Só há uma por dia: escolher outra troca, em vez de dar erro. */
  function choosePriority(id: string) {
    for (const t of listAll) {
      if (t.id !== id && t.focusToday && t.status !== "feita") update(t.id, { focusToday: false });
    }
    report(update(id, { focusToday: true }));
  }

  function togglePriority(t: Task) {
    if (t.focusToday) report(update(t.id, { focusToday: false }));
    else choosePriority(t.id);
  }

  function onAdd(draft: CaptureDraft): string | null {
    const r = add({
      entityId,
      title: draft.title,
      note: draft.note,
      due: draft.due,
      quadrant: draft.quadrant,
      repeat: draft.repeat,
      status: "inbox",
      bundle: bundleFilter || undefined,
      area: draft.area || (areaFilter !== "hoje" ? areaFilter : "") || undefined,
      projectId: draft.projectId || projectFilter || undefined,
    });
    if (!r.ok) return r.reason;
    if (draft.priority) choosePriority(r.id);
    // Com outro filtro ligado, a tarefa nova ficaria escondida.
    if (areaFilter === "hoje" || (draft.area && areaFilter && draft.area !== areaFilter)) setAreaFilter("");
    setErr("");
    setAdded(`Adicionada: «${draft.title.trim()}»`);
    return null;
  }

  function onRemove(t: Task) {
    setSelectedId(null);
    remove(t.id);
    offerUndo(`Tarefa apagada: «${t.title}»`, () => restore(t));
  }

  function moveToToday(late: Task[]) {
    for (const t of late) update(t.id, { due: today });
    offerUndo(late.length === 1 ? "1 tarefa passou para hoje" : `${late.length} tarefas passaram para hoje`, () => {
      for (const t of late) update(t.id, { due: t.due });
    });
  }

  function setParam(name: "q" | "project", value: string) {
    setSearchParams(
      (cur) => {
        const next = new URLSearchParams(cur);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
  }

  function openTask(t: Task) {
    setErr("");
    setSelectedId(t.id);
  }

  const row = (t: Task, twoMin = false) => (
    <TaskRow
      key={t.id}
      task={t}
      hideDue={vista === "dia" && t.due === today}
      onOpen={openTask}
      onTogglePriority={togglePriority}
      onToggleDone={(x) => void (x.status === "feita" ? changeStatus(x, "para_fazer") : complete(x, twoMin))}
    />
  );

  /* —— Pesquisa: ignora os filtros e inclui as feitas, que ficam no fim —— */

  const hits = (from: Task[]) =>
    from.filter((t) =>
      matchesText(
        query,
        t.title,
        t.note,
        areaLabel(t.area),
        projects.find((p) => p.id === t.projectId)?.name,
        ...t.subtasks.map((s) => s.title),
      ),
    );
  const searching = query.trim() !== "";
  const found = searching ? hits(listAll) : [];
  const foundRanked = [
    ...rankByImpact(found.filter((t) => t.status !== "feita"), today),
    ...found.filter((t) => t.status === "feita"),
  ];
  const elsewhere = new Map<Task["entityId"], number>();
  if (searching) {
    for (const t of hits(tasks)) {
      if (t.entityId === entityId || t.bundle === "eventos") continue;
      elsewhere.set(t.entityId, (elsewhere.get(t.entityId) ?? 0) + 1);
    }
  }

  const dayCount = groups.overdue.length + groups.today.length + (priority ? 1 : 0);
  const inboxList = list.filter((t) => t.status === "inbox");

  return (
    <div className="page tasks-page">
      {/* No telemóvel o título está na barra de cima. */}
      <h1 className="hidden sm:sr-only sm:block">{isMine ? "Minhas tarefas" : `Tarefas · ${scopeName}`}</h1>

      <TaskCapture
        placeholder={isMine ? "Escreve uma tarefa…" : `Escreve uma tarefa para ${scopeName}…`}
        projectOptions={projectOptions}
        onAdd={onAdd}
      />
      <p className={added ? "mt-2 text-sm text-pine" : "sr-only"} role="status">
        {added}
      </p>

      <div className="mt-5">
        <TasksBrief scope={entityId} lead />
      </div>

      <div ref={toolbarRef} className="tasks-bar">
        <div className="tasks-views" role="tablist" aria-label="Vista">
          {VISTAS.map(([id, label]) => {
            const n = id === "dia" ? dayCount : id === "lista" ? openRanked.length : 0;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={vista === id}
                className={vista === id ? "tasks-view tasks-view-on" : "tasks-view"}
                onClick={() => {
                  setVista(id);
                  if (searching) setParam("q", "");
                }}
              >
                {label}
                {n > 0 ? <span className="num ml-1.5 opacity-60">{n}</span> : null}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="tasks-search-btn sm:hidden"
          aria-expanded={searchOpen || searching}
          aria-label="Procurar tarefas"
          onClick={() => {
            const next = !(searchOpen || searching);
            setSearchOpen(next);
            if (!next) setParam("q", "");
            else window.requestAnimationFrame(() => searchRef.current?.focus());
          }}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <circle cx="10.5" cy="10.5" r="6" />
            <path d="M15 15l5.5 5.5" />
          </svg>
        </button>
        <input
          ref={searchRef}
          type="search"
          className={searchOpen || searching ? "tasks-search" : "tasks-search tasks-search-shut"}
          value={query}
          onChange={(e) => setParam("q", e.target.value)}
          placeholder="Procurar tarefas…"
          aria-label="Procurar tarefas"
        />
      </div>

      {!searching && (areas.length > 0 || bundles.length > 0) ? (
        <div className="tasks-chips" role="group" aria-label="Filtrar">
          <FilterChip on={!areaFilter && !bundleFilter} onClick={() => { setAreaFilter(""); setBundleFilter(""); }}>
            Tudo
          </FilterChip>
          {areas.length > 0 ? (
            <FilterChip
              on={areaFilter === "hoje"}
              title={todayFocus.areas.map((a) => TASK_AREA_LABEL[a]).join(", ")}
              onClick={() => setAreaFilter((a) => (a === "hoje" ? "" : "hoje"))}
            >
              Áreas de hoje
            </FilterChip>
          ) : null}
          {areas.map((a) => (
            <FilterChip key={a} on={areaFilter === a} n={areaCounts[a]} onClick={() => setAreaFilter((cur) => (cur === a ? "" : a))}>
              {TASK_AREA_LABEL[a]}
            </FilterChip>
          ))}
          {bundles.map((b) => (
            <FilterChip key={b.id} on={bundleFilter === b.id} n={b.open} onClick={() => setBundleFilter((cur) => (cur === b.id ? "" : b.id))}>
              {b.label}
            </FilterChip>
          ))}
        </div>
      ) : null}

      {projectFilter ? (
        <p className="mt-4 text-sm text-ink/75">
          Só o projecto{" "}
          <Link to={`/projectos/${projectFilter}`} className="border-b border-ink/25 text-ink hover:border-ink">
            {projects.find((p) => p.id === projectFilter)?.name || projectFilter}
          </Link>
          <button type="button" className="tchip tchip-quiet ml-2" onClick={() => setParam("project", "")}>
            Ver todas
          </button>
        </p>
      ) : null}

      {err && !selected ? (
        <p className="mt-4 text-sm text-rust" role="alert">
          {err}
        </p>
      ) : null}

      {searching ? (
        <section className="mt-6">
          <p className="text-sm text-ink/75" aria-live="polite">
            <span className="num font-semibold text-ink">{foundRanked.length}</span>{" "}
            {foundRanked.length === 1 ? "tarefa encontrada" : "tarefas encontradas"}
            {[...elsewhere].map(([id, n]) => (
              <span key={id}>
                {" · "}
                <Link to={`${tasksPathFor(id)}?q=${encodeURIComponent(query)}`} className="border-b border-ink/25 hover:border-ink">
                  {n} em {id === "pessoal" ? "Minhas" : (ENTITY[id]?.short ?? id)}
                </Link>
              </span>
            ))}
          </p>
          {foundRanked.length > 0 ? (
            <PagedList className="tlist mt-3" size={LIST_PAGE_SIZE} resetKey={query} label="Páginas da pesquisa">
              {foundRanked.map((t) => row(t))}
            </PagedList>
          ) : null}
        </section>
      ) : vista === "dia" ? (
        <div className="tasks-day">
          <aside className="tasks-day-side">
            <TaskPriority
              task={priority}
              suggestions={openRanked.slice(0, 3)}
              onDone={(t) => void complete(t)}
              onOpen={openTask}
              onClear={togglePriority}
              onChoose={(t) => choosePriority(t.id)}
              onBlock={(t, dayBlock) => report(update(t.id, { dayBlock }))}
            />
          </aside>
          <div className="min-w-0">
            <Group
              tone="rust"
              title="Em atraso"
              list={groups.overdue}
              size={5}
              listKey={listKey}
              row={row}
              action={
                <button type="button" className="tgroup-action" onClick={() => moveToToday(groups.overdue)}>
                  {groups.overdue.length === 1 ? "Passar para hoje" : "Passar todas para hoje"}
                </button>
              }
            />
            <Group
              tone="pine"
              title="Hoje"
              list={groups.today}
              listKey={listKey}
              row={row}
              empty={groups.overdue.length === 0 ? "Nada com prazo hoje." : undefined}
            />
            <Group tone="copper" title="A seguir" hint="próximos 7 dias" list={groups.next} listKey={listKey} row={row} />
            <Group
              tone="soft"
              title="Por esclarecer"
              hint="ainda sem prazo"
              list={groups.inbox}
              listKey={listKey}
              row={row}
              action={
                <button type="button" className="tgroup-action" onClick={() => setVista("revisao")}>
                  Fazer a revisão
                </button>
              }
            />
            {groups.later.length > 0 ? (
              <button type="button" className="tasks-later" onClick={() => setVista("lista")}>
                Mais {groups.later.length} sem prazo próximo. Ver na Lista
              </button>
            ) : null}
            {review.doneToday.length > 0 ? (
              <details className="more-numbers mt-6">
                <summary>
                  {review.doneToday.length === 1 ? "1 feita hoje" : `${review.doneToday.length} feitas hoje`}
                </summary>
                <ul className="tlist mt-2">{review.doneToday.map((t) => row(t))}</ul>
              </details>
            ) : null}
          </div>
        </div>
      ) : vista === "lista" ? (
        <section className="mt-6">
          <p className="text-sm text-ink/70">Do maior para o menor impacto.</p>
          {openRanked.length === 0 ? (
            <p className="py-6 text-sm text-ink/70">Sem tarefas abertas aqui.</p>
          ) : (
            <PagedList className="tlist mt-2" size={12} resetKey={listKey} label="Páginas das tarefas">
              {openRanked.map((t) => row(t))}
            </PagedList>
          )}
        </section>
      ) : vista === "revisao" ? (
        <ReviewView
          key={entityId}
          entityId={entityId}
          review={review}
          priority={priority}
          row={row}
          onVista={setVista}
        />
      ) : vista === "matriz" ? (
        <EisenhowerMatrix
          tasks={list}
          selectedId={selectedId ?? undefined}
          onSetQuadrant={setQuadrant}
          onSelect={openTask}
        />
      ) : (
        <>
          {list.some((t) => t.status !== "inbox") ? (
            <KanbanBoard
              tasks={list.filter((t) => t.status !== "inbox")}
              selectedId={selectedId ?? undefined}
              onMove={(id, status) => {
                const t = tasks.find((x) => x.id === id);
                return t ? changeStatus(t, status) : { ok: false, reason: "Tarefa em falta." };
              }}
              onSelect={openTask}
            />
          ) : (
            <p className="mt-8 text-sm text-ink/70">
              Quadro vazio. As tarefas entram aqui quando saem da caixa de entrada.
            </p>
          )}
          <Group
            tone="soft"
            title="Ainda na caixa de entrada"
            hint="muda o estado para entrarem no quadro"
            list={inboxList}
            listKey={listKey}
            row={row}
          />
        </>
      )}

      {selected ? (
        <TaskSheet
          key={selected.id}
          task={selected}
          error={err}
          projectOptions={projectOptions}
          skillOptions={skillOptions}
          onUpdate={(patch: TaskPatch) => report(update(selected.id, patch))}
          onStatus={(status) => void changeStatus(selected, status)}
          onToggleDone={() => void changeStatus(selected, selected.status === "feita" ? "para_fazer" : "feita")}
          onTogglePriority={() => togglePriority(selected)}
          onRemove={() => onRemove(selected)}
          onClose={() => setSelectedId(null)}
        />
      ) : null}
    </div>
  );
}

function FilterChip({
  on,
  n,
  title,
  onClick,
  children,
}: {
  on: boolean;
  n?: number;
  title?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className={on ? "tchip tchip-on" : "tchip"} aria-pressed={on} title={title} onClick={onClick}>
      {children}
      {n ? <span className="num ml-1.5 opacity-65">{n}</span> : null}
    </button>
  );
}

/** Um grupo só aparece com tarefas, a não ser que tenha algo a dizer quando está vazio. */
function Group({
  tone,
  title,
  hint,
  list,
  listKey,
  size = LIST_PAGE_SIZE,
  row,
  action,
  empty,
}: {
  tone: MarkTone;
  title: string;
  hint?: string;
  list: Task[];
  listKey?: string;
  size?: number;
  row: (t: Task) => ReactNode;
  action?: ReactNode;
  empty?: string;
}) {
  if (list.length === 0 && !empty) return null;
  return (
    <section className="tgroup">
      <div className="tgroup-head">
        <h2 className="tgroup-title">
          <Mark tone={tone} />
          {title}
          {list.length > 0 ? <span className="num font-normal text-ink/65">{list.length}</span> : null}
          {hint ? <span className="tgroup-hint">{hint}</span> : null}
        </h2>
        {list.length > 0 ? action : null}
      </div>
      {list.length === 0 ? (
        <p className="py-3 text-sm text-ink/70">{empty}</p>
      ) : (
        <PagedList className="tlist" size={size} resetKey={listKey} label={`Páginas de ${title}`}>
          {list.map((t) => row(t))}
        </PagedList>
      )}
    </section>
  );
}

function Steps({ steps }: { steps: { id: string; label: string; ok: boolean; hint: string }[] }) {
  return (
    <ol className="mt-4">
      {steps.map((step) => (
        <li key={step.id} className="flex gap-3 border-b border-ink/[0.08] py-3">
          <span className={step.ok ? "trow-box trow-box-on" : "trow-box"} aria-hidden>
            <svg viewBox="0 0 16 16" width="14" height="14">
              <path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className={`text-sm ${step.ok ? "text-ink/70" : "font-medium text-ink"}`}>
              {step.label}
              {step.ok ? <span className="sr-only"> (feito)</span> : null}
            </p>
            <p className="mt-0.5 text-[0.82rem] text-ink/70">{step.hint}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function ReviewView({
  entityId,
  review,
  priority,
  row,
  onVista,
}: {
  entityId: Task["entityId"];
  review: ReviewSnapshot;
  priority: Task | null;
  row: (t: Task, twoMin?: boolean) => ReactNode;
  onVista: (v: TasksVista) => void;
}) {
  const [dayDone, setDayDone] = useState(false);
  const [weekDone, setWeekDone] = useState(false);
  useEffect(() => setDayDone(isReviewMarkedDone(entityId, review.today)), [entityId, review.today]);
  useEffect(() => setWeekDone(isWeeklyReviewDone(entityId, review.weekStart)), [entityId, review.weekStart]);
  const week = formatWeekLabel(review.weekStart, review.weekEnd);

  return (
    <div className="mt-6">
      <h2 className="tgroup-title">
        <Mark tone="pine" />
        Revisão do dia
        <span className="num font-normal text-ink/65">
          {review.steps.filter((s) => s.ok).length} de {review.steps.length}
          {dayDone ? " · feita" : ""}
        </span>
      </h2>
      <Steps steps={review.steps} />
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          className={dayDone ? "btn-ghost" : "btn-solid"}
          onClick={() => {
            if (dayDone) clearReviewDone(entityId);
            else markReviewDone(entityId, review.today);
            setDayDone(!dayDone);
          }}
        >
          {dayDone ? "Reabrir revisão" : "Marcar revisão feita"}
        </button>
        <button type="button" className="btn-ghost" onClick={() => onVista("dia")}>
          Ver o dia
        </button>
      </div>

      <Group
        tone="copper"
        title="Fazer já"
        hint="2 minutos ou menos"
        list={review.twoMin}
        row={(t) => row(t, true)}
      />
      <Group tone="ink" title="Por esclarecer" hint="dá-lhes estado e prazo" list={review.inboxRest} row={row} />
      <Group
        tone="pine"
        title="Prioridade de hoje"
        list={review.focus}
        row={row}
        empty="Ainda não escolheste. Toca na estrela de uma das sugestões."
      />
      {review.focusSlotsLeft > 0 ? (
        <Group tone="soft" title="Sugestões" hint="maior impacto primeiro" list={review.impactCandidates.slice(0, 3)} row={row} />
      ) : null}
      <Group tone="rust" title="Em atraso" hint="conclui ou muda o prazo" list={review.overdue} row={row} />
      <Group tone="ink" title="Prazos desta semana" hint={week} list={review.dueWeek} row={row} empty="Sem prazos nesta semana." />
      <Group tone="soft" title="Feitas hoje" list={review.doneToday} row={row} empty="Ainda nenhuma." />

      {priority ? (
        <div className="mt-8 max-w-xl">
          <FocusTimer task={priority} />
        </div>
      ) : null}

      <Sep />

      <h2 className="tgroup-title">
        <Mark tone="pine" />
        Revisão da semana
        <span className="num font-normal text-ink/65">
          {review.weekly.filter((s) => s.ok).length} de {review.weekly.length}
          {weekDone ? " · feita" : ""}
        </span>
        <span className="tgroup-hint">{week}</span>
      </h2>
      <Steps steps={review.weekly} />
      <button
        type="button"
        className={`mt-5 ${weekDone ? "btn-ghost" : "btn-solid"}`}
        onClick={() => {
          if (weekDone) clearWeeklyReviewDone(entityId);
          else markWeeklyReviewDone(entityId, review.weekStart);
          setWeekDone(!weekDone);
        }}
      >
        {weekDone ? "Reabrir revisão da semana" : "Marcar revisão da semana feita"}
      </button>
    </div>
  );
}
