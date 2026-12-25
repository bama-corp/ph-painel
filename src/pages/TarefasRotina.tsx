import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { entityMeta } from "../domain/labels";
import {
  blockFromTime,
  isoWeekday,
  normalizeStartsAt,
  routinePhase,
  routinesForWeekday,
  routinesInBlock,
  todayYmd,
  type RoutinePhase,
  WEEKDAY_LABEL,
  WEEKDAY_SHORT,
  WEEKDAYS,
  type Routine,
  type Weekday,
} from "../domain/routines";
import { routineIdleLabel } from "../domain/routineDayTasks";
import { useRoutines } from "../domain/routinesStore";
import { LEARNING_AXES, LIFE_ROUTINE_RULES, TCC_90_PHASES } from "../domain/lifeRoutine";
import {
  TASK_AREA_LABEL,
  TIMEBOX_PRESETS,
  WEEKDAY_AREA_FOCUS,
  type TaskArea,
  type TaskDayBlock,
} from "../domain/tasks";
import { activeCompanies } from "../domain/companies";
import { useStore } from "../domain/store";
import type { AppState, EntityId } from "../domain/types";
import { useConfirm } from "../ui/ConfirmDialog";
import { Mark, PageHeader, Sep } from "../ui/Page";
import { PagedList } from "../ui/Pager";
import { RoutineHistory } from "../ui/RoutineHistory";
import { Select, type SelectOption } from "../ui/Select";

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

const TIMEBOX_OPTIONS: SelectOption<string>[] = TIMEBOX_PRESETS.map((m) => ({
  value: String(m),
  label: m === 0 ? "— Timebox" : `${m} min`,
  tone: m === 0 ? "soft" : m <= 25 ? "pine" : "moss",
}));

const AREA_OPTIONS: SelectOption<TaskArea>[] = [
  { value: "", label: "— Área", tone: "soft" },
  ...Object.entries(TASK_AREA_LABEL).map(([value, label]) => ({
    value: value as TaskArea,
    label,
    tone: "pine" as const,
  })),
];

const DAY_BLOCKS: { id: Exclude<TaskDayBlock, "">; label: string }[] = [
  { id: "manha", label: "Manhã" },
  { id: "tarde", label: "Tarde" },
  { id: "noite", label: "Noite" },
];

const BLOCK_CHOICES: { id: TaskDayBlock; label: string }[] = [
  { id: "", label: "Sem bloco" },
  ...DAY_BLOCKS,
];

function blockKey(day: Weekday, block: TaskDayBlock) {
  return `${day}:${block}`;
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function clockLabel(now: Date) {
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

export function TarefasRotina() {
  const { routines, addMany, place, update, remove, spawnToday } = useRoutines();
  const { state: financeState } = useStore();
  const entityOptions = useMemo(() => entityOptionsFor(financeState), [financeState]);
  const confirm = useConfirm();
  const now = useClock();
  const todayWd = isoWeekday(now);
  const ymd = todayYmd(now);
  const todayFocus = WEEKDAY_AREA_FOCUS[todayWd];
  const draggingId = useRef<string | null>(null);

  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [weekdays, setWeekdays] = useState<Weekday[]>([todayWd]);
  const [entityId, setEntityId] = useState<EntityId>("pessoal");
  const [timeboxMin, setTimeboxMin] = useState(0);
  const [startsAt, setStartsAt] = useState("");
  const [dayBlock, setDayBlock] = useState<TaskDayBlock>("");
  const [area, setArea] = useState<TaskArea>(todayFocus.areas[0] ?? "");
  const [focusToday, setFocus] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [spawnMsg, setSpawnMsg] = useState("");
  const [overKey, setOverKey] = useState<string | null>(null);
  /** Sem escolha, a semana abre no dia de hoje. */
  const [pickedDay, setPickedDay] = useState<Weekday | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [movedId, setMovedId] = useState<string | null>(null);
  const weekRef = useRef<HTMLElement>(null);
  const openDay = pickedDay ?? todayWd;

  const byDay = useMemo(
    () => WEEKDAYS.map((d) => ({ day: d, items: routines.filter((r) => r.weekday === d) })),
    [routines],
  );

  const todayItems = useMemo(
    () => routinesForWeekday(routines, todayWd),
    [routines, todayWd],
  );
  const todayCount = todayItems.length;
  const todayDone = todayItems.filter((r) => r.doneYmd === ymd).length;
  const editing = routines.find((r) => r.id === editingId) ?? null;

  function resetForm() {
    setTitle("");
    setNote("");
    setTimeboxMin(0);
    setStartsAt("");
    setDayBlock("");
    setArea(WEEKDAY_AREA_FOCUS[weekdays[0] ?? todayWd].areas[0] ?? "");
    setFocus(false);
    setEditingId(null);
    setShowForm(false);
  }

  function openCreate(day: Weekday, block: TaskDayBlock) {
    setEditingId(null);
    setTitle("");
    setNote("");
    setWeekdays([day]);
    setDayBlock(block);
    setStartsAt("");
    setArea(WEEKDAY_AREA_FOCUS[day].areas[0] ?? "");
    setTimeboxMin(0);
    setFocus(false);
    setErr("");
    setShowForm(true);
  }

  function openEdit(r: Routine) {
    setEditingId(r.id);
    setTitle(r.title);
    setNote(r.note);
    setWeekdays([r.weekday]);
    setEntityId(r.entityId);
    setTimeboxMin(r.timeboxMin);
    setStartsAt(r.startsAt);
    setDayBlock(r.dayBlock);
    setArea(r.area);
    setFocus(r.focusToday);
    setErr("");
    setShowForm(true);
  }

  function toggleDay(day: Weekday) {
    setWeekdays((cur) => {
      if (editingId) return [day];
      const next = cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day];
      next.sort((a, b) => a - b);
      return next;
    });
    if (!editingId) setArea(WEEKDAY_AREA_FOCUS[day].areas[0] ?? "");
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setErr("");
    if (!weekdays.length) {
      setErr("Escolhe pelo menos um dia.");
      return;
    }
    const clock = normalizeStartsAt(startsAt);
    const draft = {
      entityId,
      title,
      note,
      timeboxMin,
      startsAt: clock,
      dayBlock: dayBlock || blockFromTime(clock),
      focusToday,
      area,
    };

    if (editing) {
      const saved = update(editing.id, { ...draft, weekday: weekdays[0] });
      if (!saved.ok) {
        setErr(saved.reason);
        return;
      }
      resetForm();
      return;
    }

    const created = addMany(
      weekdays.map((weekday) => ({
        ...draft,
        weekday,
        area: area || WEEKDAY_AREA_FOCUS[weekday].areas[0] || "",
      })),
    );
    if (!created.ok) {
      setErr(created.reason);
      return;
    }
    resetForm();
  }

  function onSpawn() {
    const n = spawnToday();
    setSpawnMsg(
      n === 0
        ? `Nada novo para ${WEEKDAY_LABEL[todayWd].toLowerCase()} — já gerado ou sem rotinas activas.`
        : `${n} tarefa${n === 1 ? "" : "s"} criada${n === 1 ? "" : "s"} para hoje.`,
    );
  }

  function moveTo(id: string, day: Weekday, block: TaskDayBlock, index: number) {
    setMovedId(id);
    place(id, { weekday: day, dayBlock: block, index });
  }

  /** Largar em cima de um dia: vai para o fim da mesma faixa desse dia. */
  function onDropDay(e: DragEvent, day: Weekday) {
    const id = e.dataTransfer.getData("text/plain") || draggingId.current;
    const r = routines.find((x) => x.id === id);
    if (!r || r.weekday === day) {
      e.preventDefault();
      setOverKey(null);
      return;
    }
    onDrop(e, day, r.dayBlock, routinesInBlock(routines, day, r.dayBlock).length);
  }

  function onDragStart(e: DragEvent, id: string) {
    draggingId.current = id;
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.effectAllowed = "move";
  }

  function onDrop(e: DragEvent, day: Weekday, block: TaskDayBlock, index: number) {
    e.preventDefault();
    e.stopPropagation();
    const id = e.dataTransfer.getData("text/plain") || draggingId.current;
    setOverKey(null);
    draggingId.current = null;
    if (!id) return;
    moveTo(id, day, block, index);
  }

  function daySections(day: Weekday) {
    const loose = routinesInBlock(routines, day, "");
    const sections: { id: TaskDayBlock; label: string; items: Routine[] }[] = [
      ...(loose.length > 0 ? [{ id: "" as TaskDayBlock, label: "Sem bloco", items: loose }] : []),
      ...DAY_BLOCKS.map((b) => ({
        id: b.id,
        label: b.label,
        items: routinesInBlock(routines, day, b.id),
      })),
    ];
    return sections;
  }

  function renderBlock(day: Weekday, section: { id: TaskDayBlock; label: string; items: Routine[] }) {
    const key = blockKey(day, section.id);
    const isToday = day === todayWd;
    const live = isToday ? section.items.find((r) => routinePhase(r, now, ymd) === "agora") : undefined;
    const doneN = isToday ? section.items.filter((r) => r.active && r.doneYmd === ymd).length : 0;
    return (
      <section
        key={key}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setOverKey(key);
        }}
        onDragLeave={() => setOverKey((cur) => (cur === key ? null : cur))}
        onDrop={(e) => onDrop(e, day, section.id, section.items.length)}
        className={`min-w-0 border bg-wash px-4 py-4 sm:px-5 ${overKey === key ? "border-copper" : "border-ink/12"}`}
      >
        <div className="flex items-baseline justify-between gap-3 border-b border-ink/15 pb-3">
          <h3 className="font-display text-lg font-semibold tracking-tight text-ink">{section.label}</h3>
          <span className="num text-sm text-ink/70">
            {doneN > 0 ? `${doneN}/${section.items.length} feitas` : section.items.length}
          </span>
        </div>
        {section.items.length === 0 ? (
          <p className="py-5 text-sm text-ink/65">Livre.</p>
        ) : (
          <PagedList
            size={8}
            resetKey={key}
            focusKey={section.items.some((r) => r.id === movedId) ? movedId : (live?.id ?? null)}
            label={`Páginas de ${section.label}`}
          >
            {section.items.map((r, index) => {
              const phase: RoutinePhase | null = isToday ? routinePhase(r, now, ymd) : null;
              const done = phase === "feito";
              const open = menuId === r.id;
              const about = [
                r.active ? "" : "Pausada",
                r.timeboxMin > 0 ? `${r.timeboxMin} min` : "",
                r.area ? TASK_AREA_LABEL[r.area] : "",
                r.entityId === "pessoal" ? "" : entityMeta(financeState, r.entityId).short,
                r.focusToday ? "Prioridade" : "",
              ].filter(Boolean);
              return (
                <li
                  key={r.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setOverKey(key);
                  }}
                  onDrop={(e) => {
                    const id = draggingId.current;
                    const without = section.items.filter((item) => item.id !== id);
                    const at = without.findIndex((item) => item.id === r.id);
                    onDrop(e, day, section.id, at < 0 ? without.length : at);
                  }}
                  className={`border-b border-ink/[0.1] py-3.5 ${r.active ? "" : "opacity-60"} ${
                    phase === "agora" ? "now-live -mx-2 px-2" : ""
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      draggable
                      onDragStart={(e) => onDragStart(e, r.id)}
                      onDragEnd={() => {
                        draggingId.current = null;
                        setOverKey(null);
                      }}
                      className="mt-1 hidden cursor-grab select-none text-sm leading-none text-ink/45 hover:text-ink sm:block"
                      title="Arrastar para outra faixa ou outro dia"
                      aria-hidden
                    >
                      ⋮⋮
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline gap-x-2 text-[0.84rem] text-ink/70">
                        {r.startsAt ? (
                          <span
                            className={`num text-[0.95rem] font-semibold ${
                              phase === "passou" ? "text-rust" : phase === "agora" ? "text-live" : "text-ink"
                            }`}
                          >
                            {r.startsAt}
                          </span>
                        ) : null}
                        {phase === "agora" ? <span className="badge-now">Agora</span> : null}
                        {about.length > 0 ? <span>{about.join(" · ")}</span> : null}
                      </p>
                      <p
                        className={`mt-1 text-base leading-snug ${
                          done ? "text-ink/65 line-through" : "text-ink"
                        }`}
                      >
                        {r.title}
                      </p>
                      {r.note ? (
                        <p className={`mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink/70 ${open ? "" : "line-clamp-2"}`}>
                          {r.note}
                        </p>
                      ) : null}
                      {r.active && !done && routineIdleLabel(r, ymd) ? (
                        <p className="mt-1 text-sm text-rust">{routineIdleLabel(r, ymd)}</p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isToday && r.active ? (
                        <button
                          type="button"
                          aria-pressed={done}
                          onClick={() => update(r.id, { doneYmd: done ? "" : ymd })}
                          className={`task-row-chip !px-3 ${done ? "is-on" : phase === "agora" ? "task-row-chip-primary" : ""}`}
                        >
                          {done ? "Feito ✓" : "Feito"}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-label={`${open ? "Fechar" : "Mais"} opções de ${r.title}`}
                        onClick={() => setMenuId(open ? null : r.id)}
                        className={`task-row-chip !px-3 ${open ? "is-on" : ""}`}
                      >
                        {open ? "×" : "···"}
                      </button>
                    </div>
                  </div>
                  {open ? (
                    <div className="mt-3 flex flex-wrap gap-2 sm:pl-6">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => moveTo(r.id, day, section.id, index - 1)}
                        className="task-row-chip !px-3 disabled:opacity-35"
                        aria-label="Subir"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={index === section.items.length - 1}
                        onClick={() => moveTo(r.id, day, section.id, index + 1)}
                        className="task-row-chip !px-3 disabled:opacity-35"
                        aria-label="Descer"
                      >
                        ↓
                      </button>
                      <button type="button" onClick={() => openEdit(r)} className="task-row-chip !px-3">
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => update(r.id, { active: !r.active })}
                        className="task-row-chip !px-3"
                      >
                        {r.active ? "Pausar" : "Activar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void confirm({
                            eyebrow: "Rotina",
                            title: "Apagar esta rotina?",
                            body: `«${r.title}» sai da semana.`,
                            confirmLabel: "Apagar",
                          }).then((ok) => {
                            if (!ok) return;
                            if (editingId === r.id) resetForm();
                            remove(r.id);
                          });
                        }}
                        className="task-row-chip !px-3 hover:!border-rust hover:!text-rust"
                      >
                        Apagar
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </PagedList>
        )}
        <button
          type="button"
          onClick={() => openCreate(day, section.id)}
          className="mt-4 inline-flex min-h-9 items-center text-sm text-ink/75 underline underline-offset-4 hover:text-ink"
        >
          Juntar {section.id ? `à ${section.label.toLowerCase()}` : "sem faixa"}
        </button>
      </section>
    );
  }

  return (
    <div className="page">
      <PageHeader title="Rotina" mark="pine">
        Quatro eixos: TCC, inglês, finanças e IA. Uma prioridade por dia; 15 h de aprendizagem por
        semana.{" "}
        <Link to="/tarefas" className="border-b border-ink/25 pb-px hover:border-ink">
          Minhas
        </Link>
      </PageHeader>

      <div className="mt-6">
        <p className="text-sm text-ink">
          <span className="badge-hoje mr-2 align-middle">Hoje</span>
          <span className="">{WEEKDAY_LABEL[todayWd]}</span>
          {" · "}
          <span className="text-ink">{todayFocus.label}</span>
          {" · "}
          <span className="num text-ink/75">{todayFocus.hours}</span>
          {" · prioridade "}
          <span className="text-ink">{(TASK_AREA_LABEL[todayFocus.primary] ?? todayFocus.primary).toLowerCase()}</span>
        </p>
        <p className="mt-2 max-w-2xl text-[0.8rem] leading-relaxed text-ink/70">
          Manter 30 dias. Sono 22:00–05:00. Quarta é ISPTEC e recuperação à noite. Sem ensaios do
          BT. A GSA já conta como prática tecnológica.
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.86rem] text-ink/70">
        <button
          type="button"
          onClick={onSpawn}
          className="border-b border-ink/25 pb-px text-ink/70 hover:border-ink hover:text-ink"
        >
          Gerar tarefas de hoje
        </button>
        <button
          type="button"
          onClick={() => {
            setPickedDay(todayWd);
            weekRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
          className="border-b border-ink/25 pb-px text-ink/70 hover:border-ink hover:text-ink"
        >
          Ver o dia completo
        </button>
      </div>
      {spawnMsg ? <p className="mt-2 text-sm text-ink/75">{spawnMsg}</p> : null}

      <DaySummary
        items={todayItems}
        now={now}
        ymd={ymd}
        todayWd={todayWd}
        onToggle={(r) => update(r.id, { doneYmd: r.doneYmd === ymd ? "" : ymd })}
        onMove={(r, day) => {
          const index = routines.filter(
            (x) => x.id !== r.id && x.weekday === day && x.dayBlock === r.dayBlock,
          ).length;
          place(r.id, { weekday: day, dayBlock: r.dayBlock, index });
        }}
      />

      <RoutineHistory today={ymd} />

      <section ref={weekRef} className="mt-12 scroll-mt-6">
        <div className="section-head">
          <Mark tone="pine" />
          <h2 className="section-title">Semana</h2>
        </div>
        <p className="mt-2 max-w-2xl text-sm text-ink/75">
          Escolhe um dia para o veres por inteiro. Para mudar uma rotina de dia, arrasta-a para cima
          dele. As horas acertam-se sozinhas.
        </p>

        <div className="mt-5 grid grid-cols-7 gap-1 sm:gap-2" role="group" aria-label="Escolher dia">
          {byDay.map(({ day, items }) => {
            const isToday = day === todayWd;
            const on = day === openDay;
            const over = overKey === `dia:${day}`;
            return (
              <button
                key={day}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setPickedDay(day);
                  setMenuId(null);
                  setMovedId(null);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setOverKey(`dia:${day}`);
                }}
                onDragLeave={() => setOverKey((cur) => (cur === `dia:${day}` ? null : cur))}
                onDrop={(e) => onDropDay(e, day)}
                className={`flex min-w-0 flex-col items-center gap-1 border border-t-4 px-1 py-2.5 sm:items-start sm:px-3 sm:py-3 sm:text-left ${
                  isToday ? "border-t-live" : on ? "border-t-ink" : "border-t-ink/20"
                } ${
                  over
                    ? "border-x-copper border-b-copper bg-copper/[0.08] text-ink"
                    : on
                      ? "border-x-ink border-b-ink bg-ink text-paper"
                      : "border-x-ink/12 border-b-ink/12 bg-wash text-ink hover:border-x-ink/40 hover:border-b-ink/40"
                }`}
              >
                <span className="font-display text-[0.92rem] font-semibold leading-tight sm:text-base">
                  <span className="lg:hidden">{WEEKDAY_SHORT[day]}</span>
                  <span className="hidden lg:inline">{WEEKDAY_LABEL[day]}</span>
                </span>
                <span className={`text-[0.8rem] sm:text-sm ${on && !over ? "text-paper/80" : "text-ink/70"}`}>
                  <span className="num">{isToday && todayCount > 0 ? `${todayDone}/${todayCount}` : items.length}</span>
                  <span className="hidden lg:inline">{isToday && todayCount > 0 ? " feitas" : " rotinas"}</span>
                </span>
                {isToday ? <span className="badge-now hidden sm:inline-flex">Hoje</span> : null}
              </button>
            );
          })}
        </div>

        <div className="mt-8 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="font-display text-[1.35rem] font-semibold tracking-tight text-ink">
            {WEEKDAY_LABEL[openDay]}
          </h3>
          {openDay === todayWd ? <span className="badge-now self-center">Hoje</span> : null}
          <p className="text-sm text-ink/75">
            {WEEKDAY_AREA_FOCUS[openDay].label} · {WEEKDAY_AREA_FOCUS[openDay].hours}
          </p>
        </div>
        <div
          className={`mt-4 grid items-start gap-4 lg:gap-5 ${
            daySections(openDay).length > 3 ? "lg:grid-cols-2" : "lg:grid-cols-3"
          }`}
        >
          {daySections(openDay).map((section) => renderBlock(openDay, section))}
        </div>
      </section>

      <Sep />

      <section>
        <div className="section-head">
          <Mark tone="copper" />
          <h2 className="section-title">{editing ? "Editar rotina" : "Nova rotina"}</h2>
          <button
            type="button"
            onClick={() => {
              if (showForm) resetForm();
              else setShowForm(true);
            }}
            className="ml-auto text-[0.84rem] text-ink/70 hover:text-ink"
          >
            {showForm ? "Fechar" : "Abrir"}
          </button>
        </div>

        {showForm ? (
          <form onSubmit={onSubmit} className="mt-5 max-w-xl space-y-4">
            {editing ? (
              <p className="text-[0.84rem] text-ink/70">A editar «{editing.title}».</p>
            ) : (
              <p className="text-[0.84rem] text-ink/70">Podes marcar mais do que um dia.</p>
            )}
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex. Bloco Tecnologia, outreach…"
              className="w-full border-b border-ink/20 bg-transparent py-2 text-base text-ink outline-none placeholder:text-ink/50 focus:border-ink"
              autoFocus
            />
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Nota (opcional)"
              rows={2}
              className="w-full resize-none border-b border-ink/15 bg-transparent py-2 text-sm text-ink/80 outline-none placeholder:text-ink/50 focus:border-ink"
            />
            <div>
              <p className="mb-2 text-[0.8rem] text-ink/65">
                Dias da semana
              </p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dias da semana">
                {WEEKDAYS.map((d) => {
                  const on = weekdays.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleDay(d)}
                      className={`border px-2 py-1 text-[0.82rem] ${
                        on ? "border-ink bg-ink text-paper" : "border-ink/15 text-ink/75 hover:border-ink/40"
                      } ${d === todayWd && !on ? "text-copper" : ""}`}
                    >
                      {WEEKDAY_SHORT[d]}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex flex-wrap items-center gap-3 text-sm text-ink/70">
              <span className="text-[0.8rem] text-ink/65">Hora</span>
              <input
                type="time"
                value={startsAt}
                onChange={(e) => {
                  const next = e.target.value;
                  setStartsAt(next);
                  if (!dayBlock && next) {
                    const inferred = blockFromTime(next);
                    if (inferred) setDayBlock(inferred);
                  }
                }}
                className="border border-ink/15 bg-transparent px-2 py-1 text-ink"
              />
              {startsAt ? (
                <button
                  type="button"
                  onClick={() => setStartsAt("")}
                  className="text-[0.82rem] text-ink/65 hover:text-ink"
                >
                  Limpar
                </button>
              ) : (
                <span className="text-[0.82rem] text-ink/65">
                  Opcional. Sem bloco escolhido, a hora define manhã, tarde ou noite.
                </span>
              )}
            </label>
            <div>
              <p className="mb-2 text-[0.8rem] text-ink/65">
                Bloco do dia
              </p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Bloco do dia">
                {BLOCK_CHOICES.map((b) => {
                  const on = dayBlock === b.id;
                  return (
                    <button
                      key={b.id || "none"}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setDayBlock(b.id)}
                      className={`border px-2 py-1 text-[0.82rem] ${
                        on ? "border-ink bg-ink text-paper" : "border-ink/15 text-ink/75 hover:border-ink/40"
                      }`}
                    >
                      {b.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Select value={area} onChange={setArea} options={AREA_OPTIONS} aria-label="Área" />
              <Select
                value={entityId}
                onChange={setEntityId}
                options={entityOptions}
                aria-label="Âmbito"
              />
              <Select
                value={String(timeboxMin)}
                onChange={(v) => setTimeboxMin(Number(v))}
                options={TIMEBOX_OPTIONS}
                aria-label="Timebox"
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-ink/75">
              <input
                type="checkbox"
                checked={focusToday}
                onChange={(e) => setFocus(e.target.checked)}
                className="accent-ink"
              />
              Marcar como prioridade «Hoje» ao gerar
            </label>
            {err ? <p className="text-sm text-rust">{err}</p> : null}
            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                className="border border-ink/20 px-4 py-2 text-sm tracking-wide text-ink hover:border-ink hover:bg-ink hover:text-paper"
              >
                {editing ? "Guardar alterações" : "Guardar na semana"}
              </button>
              {editing ? (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-2 py-2 text-sm text-ink/70 hover:text-ink"
                >
                  Cancelar
                </button>
              ) : null}
            </div>
          </form>
        ) : (
          <p className="mt-3 text-sm text-ink/70">
            Ou usa «Juntar à manhã», «à tarde» ou «à noite» no dia que escolheres. Podes marcar
            vários dias de uma vez.
          </p>
        )}
      </section>

      <Sep />

      <section>
        <div className="section-head">
          <Mark />
          <h2 className="section-title">Regras · 30 dias</h2>
        </div>
        <ul className="mt-4 max-w-2xl">
          {LIFE_ROUTINE_RULES.map((rule) => (
            <li key={rule} className="border-b border-ink/[0.07] py-2.5 text-sm text-ink/65">
              {rule}
            </li>
          ))}
        </ul>
        <p className="mt-6 text-[0.8rem] text-ink/65">
          15 h · quatro eixos
        </p>
        <ul className="mt-3 grid gap-4 sm:grid-cols-2">
          {LEARNING_AXES.map((a) => (
            <li key={a.id} className="border-t border-ink/10 pt-3">
              <p className="font-display text-[0.95rem] tracking-tight">
                {a.label}{" "}
                <span className="num text-[0.8rem] text-ink/70">
                  {a.hours} h · {a.eixo}
                </span>
              </p>
              <p className="mt-2 text-[0.8rem] leading-relaxed text-ink/70">{a.contents}</p>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-[0.8rem] text-ink/65">TCC em 90 dias</p>
        <ul className="mt-3 grid gap-4 sm:grid-cols-3">
          {TCC_90_PHASES.map((p) => (
            <li key={p.id} className="border-t border-ink/10 pt-3">
              <p className="font-display text-[0.95rem] tracking-tight">{p.label}</p>
              <p className="mt-2 text-[0.8rem] leading-relaxed text-ink/70">{p.items.join(" · ")}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function DaySummary({
  items,
  now,
  ymd,
  todayWd,
  onToggle,
  onMove,
}: {
  items: Routine[];
  now: Date;
  ymd: string;
  todayWd: Weekday;
  onToggle: (r: Routine) => void;
  onMove: (r: Routine, day: Weekday) => void;
}) {
  const rows = items
    .map((r) => ({ r, phase: routinePhase(r, now, ymd) }))
    .sort((a, b) => (a.r.startsAt || "99:99").localeCompare(b.r.startsAt || "99:99") || a.r.sortOrder - b.r.sortOrder);
  const groups: { id: RoutinePhase; label: string; tone: string }[] = [
    { id: "agora", label: "Agora", tone: "text-live" },
    { id: "passou", label: "Não feito", tone: "text-rust" },
    { id: "a-seguir", label: "A seguir", tone: "text-ink" },
    { id: "sem-hora", label: "Sem hora", tone: "text-ink/75" },
    { id: "feito", label: "Feito", tone: "text-pine" },
  ];
  const done = rows.filter((x) => x.phase === "feito").length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  const closing = now.getHours() >= 18;
  const others = WEEKDAYS.filter((d) => d !== todayWd);

  return (
    <section className="mt-8 border border-ink/12 bg-wash px-4 py-5 sm:px-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <Mark tone="live" />
          <h2 className="font-display text-xl tracking-tight text-ink">
            {closing ? "Fecho do dia" : "Resumo do dia"}
          </h2>
        </div>
        <p className="num text-sm text-ink/75">
          {clockLabel(now)} · {done}/{items.length || 0}
        </p>
      </div>
      <div className="mt-3 h-1.5 bg-ink/10" aria-hidden>
        <div className="h-full bg-pine transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-3 text-sm text-ink/75">
        {closing
          ? "O que ficou por fazer pode ir para outro dia da semana."
          : "Marca o que já fizeste. À hora de cada rotina, o ntfy manda o lembrete; se mudares a hora, ele muda também."}
      </p>

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-ink/70">Hoje sem rotina activa.</p>
      ) : (
        <div className="mt-5 space-y-5">
          {groups.map((g) => {
            const list = rows.filter((x) => x.phase === g.id);
            if (!list.length) return null;
            return (
              <div key={g.id}>
                <p className={`text-[0.8rem] ${g.tone}`}>
                  {g.label} · {list.length}
                </p>
                <PagedList className="mt-2 space-y-2" size={6} label={`Páginas de ${g.label}`}>
                  {list.map(({ r }) => (
                    <li
                      key={r.id}
                      className={`border-b border-ink/[0.08] pb-2 ${g.id === "agora" ? "now-live mt-1 px-2 py-2" : ""}`}
                    >
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <p className={`min-w-0 flex-1 text-base ${g.id === "feito" ? "text-ink/70 line-through" : "text-ink"}`}>
                          {r.startsAt ? (
                            <span className={`num mr-1.5 ${g.id === "agora" ? "text-live" : "text-ink"}`}>
                              {r.startsAt}
                            </span>
                          ) : null}
                          {r.title}
                          {g.id === "agora" ? <span className="badge-now ml-1.5 align-middle">Agora</span> : null}
                        </p>
                        <button
                          type="button"
                          onClick={() => onToggle(r)}
                          className={`task-row-chip shrink-0 ${
                            g.id === "agora" || g.id === "passou" ? "task-row-chip-primary" : ""
                          }`}
                        >
                          {g.id === "feito" ? "Desfazer" : "Marcar feito"}
                        </button>
                      </div>
                      {g.id !== "feito" ? (
                        <details className="text-sm text-ink/75">
                          <summary className="inline-flex min-h-9 cursor-pointer list-none items-center underline underline-offset-4 hover:text-ink [&::-webkit-details-marker]:hidden">
                            Mudar de dia
                          </summary>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {others.map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => onMove(r, d)}
                              className="min-h-9 border border-ink/25 px-2.5 text-[0.86rem] text-ink/80 hover:border-ink hover:text-ink"
                            >
                              {WEEKDAY_SHORT[d]}
                            </button>
                          ))}
                          </div>
                        </details>
                      ) : null}
                    </li>
                  ))}
                </PagedList>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
