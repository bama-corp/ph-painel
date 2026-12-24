import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  activeSkills,
  archivedSkills,
  buildMarcoView,
  daysSincePractice,
  isStaleSkill,
  marcoTargetLevel,
  practiceMinutesTotal,
  STALE_PRACTICE_DAYS,
  SKILL_LEVEL_LABEL,
  type ExperienceSkill,
  type SkillLevel,
} from "../domain/experiencia";
import {
  attachTaskToPlanItem,
  buildSkillRoadmapSnapshot,
  EXPERIENCIA_ROADMAP_UPDATED_EVENT,
  loadPortfolioRoadmap,
  loadSkillRoadmaps,
  markPlanItemDone,
  roadmapProgress,
  savePortfolioRoadmap,
  upsertSkillRoadmap,
  type PortfolioRoadmap,
  type RoadmapPlanItem,
  type SkillRoadmapMap,
} from "../domain/experienciaRoadmap";
import { type MarcoSuggestion } from "../domain/experienciaMarcos";
import { requestSkillMarcos } from "../domain/experienciaMarcosRemote";
import {
  fetchRoadmapConfigured,
  requestPortfolioRoadmap,
  requestSkillRoadmap,
} from "../domain/experienciaRoadmapRemote";
import { notifyPrefsSaved, onPrefsArrived } from "../domain/cloudPrefs";
import { useExperiencia } from "../domain/experienciaStore";
import { formatDatePt } from "../domain/money";
import { useTasks } from "../domain/tasksStore";
import { Select } from "../ui/Select";
import { ExperienciaMetrics } from "../ui/ExperienciaMetrics";
import { PageHeader, Section } from "../ui/Page";
import { PagedList } from "../ui/Pager";

const LEVEL_OPTIONS: { value: string; label: string }[] = (
  [1, 2, 3, 4, 5] as SkillLevel[]
).map((n) => ({ value: String(n), label: `${n} · ${SKILL_LEVEL_LABEL[n]}` }));

const AREA_PRESETS = ["tecnologia", "negócio", "comunicação", "design", "geral"] as const;
const AREA_CUSTOM_KEY = "ph-experiencia-areas-v1";
const AREA_OUTRA = "__outra__";

function loadCustomAreas(storage: Storage = localStorage): string[] {
  try {
    const raw = storage.getItem(AREA_CUSTOM_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === "string")
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function saveCustomAreas(areas: string[], storage: Storage = localStorage) {
  const unique = [...new Set(areas.map((a) => a.trim()).filter(Boolean))];
  storage.setItem(AREA_CUSTOM_KEY, JSON.stringify(unique));
  notifyPrefsSaved();
}

function rememberCustomArea(area: string) {
  const a = area.trim();
  if (!a) return;
  if ((AREA_PRESETS as readonly string[]).includes(a)) return;
  const next = [...loadCustomAreas(), a];
  saveCustomAreas(next);
}

function buildAreaOptions(extra: string[] = []): { value: string; label: string }[] {
  const set = new Set<string>([...AREA_PRESETS, ...loadCustomAreas(), ...extra]);
  const list = [...set].filter(Boolean).sort((a, b) => a.localeCompare(b, "pt"));
  return [
    ...list.map((a) => ({ value: a, label: a })),
    { value: AREA_OUTRA, label: "Outra…" },
  ];
}

function AreaSelect({
  value,
  onChange,
  extraAreas = [],
  className = "",
  "aria-label": ariaLabel = "Área",
}: {
  value: string;
  onChange: (area: string) => void;
  extraAreas?: string[];
  className?: string;
  "aria-label"?: string;
}) {
  const [customMode, setCustomMode] = useState(false);
  const [draft, setDraft] = useState("");
  const options = useMemo(
    () => buildAreaOptions([...extraAreas, value].filter(Boolean)),
    [extraAreas, value],
  );

  function commitCustom() {
    const next = draft.trim();
    if (!next) return;
    rememberCustomArea(next);
    onChange(next);
    setDraft("");
    setCustomMode(false);
  }

  return (
    <div className={`space-y-2 ${className}`}>
      <Select
        value={customMode ? AREA_OUTRA : value || "geral"}
        onChange={(v) => {
          if (v === AREA_OUTRA) {
            setCustomMode(true);
            setDraft("");
            return;
          }
          setCustomMode(false);
          onChange(v);
        }}
        options={options}
        aria-label={ariaLabel}
      />
      {customMode ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="field-label min-w-[8rem] flex-1">
            Nova área
            <input
              className="field text-sm font-normal normal-case tracking-normal text-ink"
              autoFocus
              placeholder="ex. produto · vendas"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitCustom();
                }
                if (e.key === "Escape") {
                  setCustomMode(false);
                  setDraft("");
                }
              }}
            />
          </label>
          <button type="button" className="btn-ghost" onClick={commitCustom}>
            Guardar
          </button>
          <button
            type="button"
            className="text-xs text-ink/65 hover:text-ink"
            onClick={() => {
              setCustomMode(false);
              setDraft("");
            }}
          >
            Cancelar
          </button>
        </div>
      ) : null}
    </div>
  );
}

function LevelBar({ level }: { level: SkillLevel }) {
  return (
    <div className="flex gap-1" aria-label={`Nível ${level}`}>
      {([1, 2, 3, 4, 5] as SkillLevel[]).map((n) => (
        <span
          key={n}
          className={`h-1.5 flex-1 ${n <= level ? "bg-moss/80" : "bg-ink/[0.08]"}`}
        />
      ))}
    </div>
  );
}

function skillCardHubClass(opts: { stale: boolean; expanded: boolean; practicedToday: boolean }) {
  const parts = ["hub-card", "xp-skill-card"];
  if (opts.expanded) parts.push("is-open", "hub-card-info");
  else if (opts.stale) parts.push("hub-card-warn");
  else if (opts.practicedToday) parts.push("hub-card-live");
  return parts.join(" ");
}

function SkillCard({
  skill,
  onPatch,
  onLog,
  onArchive,
  onRestore,
  onRemove,
  onPracticeTask,
  skillRoadmap = null,
  onGenerateSkillRoadmap,
  skillRoadmapLoading = false,
  roadmapConfigured = null,
  onCreatePlanTask,
  onTogglePlanItem,
  onAchieveMarco,
  knownAreas = [],
  archived = false,
  expanded = true,
  onToggleExpand,
}: {
  skill: ExperienceSkill;
  onPatch: (patch: Partial<Omit<ExperienceSkill, "id" | "createdAt" | "logs">>) => void;
  onLog: (draft: { minutes: number; note: string; levelAfter?: SkillLevel }) => void;
  onArchive: () => void;
  onRestore?: () => void;
  onRemove?: () => void;
  onPracticeTask: () => void;
  skillRoadmap?: PortfolioRoadmap | null;
  onGenerateSkillRoadmap?: () => void;
  skillRoadmapLoading?: boolean;
  roadmapConfigured?: boolean | null;
  onCreatePlanTask?: (item: RoadmapPlanItem) => void;
  onTogglePlanItem?: (item: RoadmapPlanItem, done: boolean) => void;
  onAchieveMarco?: () => void;
  knownAreas?: string[];
  archived?: boolean;
  expanded?: boolean;
  onToggleExpand?: () => void;
}) {
  const [minutes, setMinutes] = useState("45");
  const [note, setNote] = useState("");
  const [showRoadmap, setShowRoadmap] = useState(Boolean(skillRoadmap));
  const [marcoSuggestions, setMarcoSuggestions] = useState<MarcoSuggestion[] | null>(null);
  const [marcosLoading, setMarcosLoading] = useState(false);
  const [marcosErr, setMarcosErr] = useState("");
  const totalMin = practiceMinutesTotal(skill);
  const recent = skill.logs.slice(0, 3);
  const stale = isStaleSkill(skill);
  const idleDays = daysSincePractice(skill);
  const progress = skillRoadmap ? roadmapProgress(skillRoadmap) : null;
  const marco = buildMarcoView(skill, progress);

  useEffect(() => {
    if (skillRoadmap) setShowRoadmap(true);
  }, [skillRoadmap]);

  async function onSuggestMarcos() {
    if (roadmapConfigured === false) {
      setMarcosErr("GROQ_API_KEY em falta no servidor.");
      return;
    }
    setMarcosLoading(true);
    setMarcosErr("");
    const [snap] = buildSkillRoadmapSnapshot([skill]);
    if (!snap) {
      setMarcosLoading(false);
      setMarcosErr("Skill inválida.");
      return;
    }
    const r = await requestSkillMarcos(snap);
    setMarcosLoading(false);
    if (!r.ok) {
      setMarcosErr(r.reason);
      setMarcoSuggestions(null);
      return;
    }
    setMarcoSuggestions(r.marcos);
  }

  const hubClass = skillCardHubClass({
    stale,
    expanded: Boolean(expanded),
    practicedToday: idleDays === 0 && Boolean(skill.lastPracticedAt),
  });

  if (!archived && !expanded) {
    return (
      <li id={`skill-${skill.id}`} className="scroll-mt-6 list-none">
        <button
          type="button"
          className={`${hubClass} flex w-full flex-wrap items-center justify-between gap-3`}
          onClick={onToggleExpand}
          aria-expanded={false}
        >
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-medium text-ink">{skill.name}</p>
            <p className="mt-0.5 text-[0.82rem] text-ink/75">
              {skill.area} · nível {skill.level} · {SKILL_LEVEL_LABEL[skill.level]}
              {marco.title ? ` · ${marco.title}` : " · sem marco"}
            </p>
            {stale ? (
              <span className="badge-atrasado mt-1.5">Parada · {idleDays}d</span>
            ) : idleDays === 0 ? (
              <span className="badge-hoje mt-1.5">Praticada hoje</span>
            ) : null}
          </div>
          <span className="shrink-0 text-[0.8rem] text-moss">
            Abrir
          </span>
        </button>
      </li>
    );
  }

  return (
    <li id={`skill-${skill.id}`} className="scroll-mt-6 list-none">
      <article className={hubClass}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <input
            className="field m-0 w-full border-0 bg-transparent p-0 text-lg font-medium normal-case tracking-normal text-ink shadow-none focus:ring-0"
            value={skill.name}
            onChange={(e) => onPatch({ name: e.target.value })}
            aria-label="Nome"
            disabled={archived}
          />
          {!archived ? (
            <div className="mt-2 max-w-[14rem]">
              <AreaSelect
                value={skill.area}
                onChange={(area) => {
                  rememberCustomArea(area);
                  onPatch({ area });
                }}
                extraAreas={knownAreas}
                aria-label="Área"
              />
            </div>
          ) : (
            <p className="mt-1 text-xs text-ink/65">{skill.area}</p>
          )}
        </div>
        <div className="flex flex-wrap items-start gap-3">
          {!archived && onToggleExpand ? (
            <button
              type="button"
              className="text-xs text-ink/65 hover:text-ink"
              onClick={onToggleExpand}
              aria-expanded={true}
            >
              Minimizar
            </button>
          ) : null}
          <div className="w-[9.5rem]">
            <Select
              value={String(skill.level)}
              onChange={(v) => onPatch({ level: Number(v) as SkillLevel })}
              options={LEVEL_OPTIONS}
              aria-label="Nível"
              disabled={archived}
            />
          </div>
        </div>
      </div>

      <div className="mt-3 max-w-md">
        <LevelBar level={skill.level} />
        <p className="mt-1.5 text-[0.82rem] text-ink/65">
          {SKILL_LEVEL_LABEL[skill.level]}
          {skill.lastPracticedAt
            ? ` · última prática ${formatDatePt(skill.lastPracticedAt)}`
            : " · ainda sem prática"}
          {totalMin > 0 ? ` · ${totalMin} min registados` : ""}
        </p>
        {skill.roadmapSource ? (
          <p className="mt-1 text-[0.82rem] text-ink/70">
            Fonte Biblioteca:{" "}
            <a
              className="text-moss underline-offset-2 hover:underline"
              href={skill.roadmapSource.url || `https://roadmap.sh/${skill.roadmapSource.slug}`}
              target="_blank"
              rel="noreferrer"
            >
              {skill.roadmapSource.title}
            </a>
          </p>
        ) : null}
        {stale ? (
          <p className="mt-1 text-[0.82rem] text-rust">
            Parada · {idleDays} dias sem prática (limiar {STALE_PRACTICE_DAYS}d)
          </p>
        ) : null}
      </div>

      {!archived ? (
        <>
          {(() => {
            const statusLabel =
              marco.status === "empty"
                ? "Sem marco"
                : marco.status === "achieved"
                  ? "Alcançado"
                  : marco.status === "ready"
                    ? "Pronto"
                    : marco.status === "max"
                      ? "Máximo"
                      : "Em curso";
            return (
              <div
                className={`xp-marco-card max-w-xl ${marco.status === "ready" ? "is-active now-live-quiet" : ""} ${
                  marco.status === "achieved" ? "is-done" : ""
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[0.8rem] text-ink/65">Marco</p>
                    <p className="mt-1 text-[0.82rem] text-ink/70">
                      {marco.status === "max"
                        ? "Nível 5 · Avançado"
                        : `Rumo ao nível ${marco.toLevel} · ${marco.toLabel}`}
                    </p>
                  </div>
                  <span
                    className={`text-[0.8rem] ${
                      marco.status === "ready" || marco.status === "achieved"
                        ? "text-moss"
                        : marco.status === "empty"
                          ? "text-ink/65"
                          : "text-ink/70"
                    }`}
                  >
                    {statusLabel}
                  </span>
                </div>

                {marco.status === "achieved" ? (
                  <div className="mt-3 border border-moss/30 bg-moss/5 px-3 py-2.5">
                    <p className="text-sm text-ink">
                      Marco alcançado
                      {marco.title ? `: «${marco.title}»` : ""}
                    </p>
                    <p className="mt-1 text-[0.86rem] text-ink/70">{marco.hint}</p>
                  </div>
                ) : marco.status === "max" ? (
                  <p className="mt-3 text-sm text-ink/75">{marco.hint}</p>
                ) : marco.status === "empty" ? (
                  <p className="mt-3 text-sm text-ink/75">
                    Ainda sem marco. Gera 4 opções e escolhe uma — não se edita à mão.
                  </p>
                ) : (
                  <p className="mt-3 text-base text-ink">{marco.title}</p>
                )}

                {marco.progressTotal > 0 && marco.status !== "max" ? (
                  <div className="mt-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-[0.8rem] text-ink/65">
                        Progresso do plano
                      </p>
                      <p className="text-[0.82rem] text-ink/70">
                        {marco.progressDone}/{marco.progressTotal} etapas
                      </p>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full bg-ink/10">
                      <div
                        className="h-full bg-moss transition-[width] duration-300"
                        style={{
                          width: `${Math.round((marco.progressRatio ?? 0) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                ) : null}

                {marco.status !== "achieved" && marco.status !== "max" ? (
                  <p className="mt-2 text-[0.82rem] text-ink/65">{marco.hint}</p>
                ) : null}

                <div className="mt-3 flex flex-wrap gap-3">
                  {marco.status !== "max" ? (
                    <button
                      type="button"
                      className="text-xs text-moss hover:text-ink disabled:opacity-40"
                      disabled={marcosLoading || roadmapConfigured === false}
                      onClick={() => void onSuggestMarcos()}
                    >
                      {marcosLoading
                        ? "A gerar…"
                        : marco.status === "achieved" || marco.status === "empty"
                          ? "Sugerir 4 marcos"
                          : "Trocar marco"}
                    </button>
                  ) : null}
                  {marco.status === "ready" ? (
                    <button
                      type="button"
                      className="text-xs text-moss hover:text-ink"
                      onClick={() => onAchieveMarco?.()}
                    >
                      Confirmar marco · subir nível
                    </button>
                  ) : null}
                </div>

                {marcosErr ? <p className="mt-2 text-sm text-rust">{marcosErr}</p> : null}
                {marcoSuggestions ? (
                  <ul className="mt-3 space-y-2" role="listbox" aria-label="Escolhe um marco">
                    {marcoSuggestions.map((m, i) => (
                      <li key={`${m.title}-${i}`}>
                        <button
                          type="button"
                          role="option"
                          className="w-full border border-ink/12 bg-paper px-3 py-2.5 text-left transition-colors hover:border-ink/35"
                          onClick={() => {
                            onPatch({
                              goal: m.title,
                              goalAchievedAt: null,
                              goalTargetLevel:
                                skill.level < 5
                                  ? ((skill.level + 1) as SkillLevel)
                                  : null,
                            });
                            setMarcoSuggestions(null);
                            setMarcosErr("");
                          }}
                        >
                          <span className="text-[0.8rem] text-ink/65">
                            Opção {i + 1} · → nível{" "}
                            {Math.min(5, skill.level + 1)}
                          </span>
                          <p className="mt-0.5 text-sm text-ink">{m.title}</p>
                          <p className="text-[0.86rem] text-ink/70">{m.why}</p>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })()}

          <div className="xp-practice">
            <p className="text-[0.8rem] font-medium text-ink/80">
              Registar prática
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="field-label w-[5.5rem]">
                Min
                <input
                  className="field num text-sm font-normal normal-case tracking-normal text-ink"
                  inputMode="numeric"
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
              </label>
              <label className="field-label min-w-[10rem] flex-1">
                Nota
                <input
                  className="field text-sm font-normal normal-case tracking-normal text-ink"
                  placeholder="O que treinaste"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  const mins = Number(String(minutes).replace(",", ".")) || 0;
                  onLog({
                    minutes: mins,
                    note,
                  });
                  setNote("");
                }}
              >
                Registar
              </button>
            </div>
          </div>

          {recent.length > 0 ? (
            <ul className="xp-log-list">
              {recent.map((l) => (
                <li key={l.id}>
                  <span className="text-ink/65">{formatDatePt(l.at)}</span>
                  {l.minutes > 0 ? ` · ${l.minutes} min` : ""}
                  {" — "}
                  {l.note}
                  {l.levelAfter ? ` → nível ${l.levelAfter}` : ""}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-4">
            <button
              type="button"
              className="text-xs text-moss hover:text-ink"
              onClick={onPracticeTask}
            >
              Criar tarefa de prática
            </button>
            {onGenerateSkillRoadmap ? (
              <button
                type="button"
                className="text-xs text-moss hover:text-ink disabled:opacity-40"
                disabled={skillRoadmapLoading || roadmapConfigured === false}
                onClick={() => {
                  setShowRoadmap(true);
                  onGenerateSkillRoadmap();
                }}
              >
                {skillRoadmapLoading
                  ? "A gerar roadmap…"
                  : skillRoadmap
                    ? "Actualizar roadmap"
                    : "Roadmap desta skill"}
              </button>
            ) : null}
            <button
              type="button"
              className="text-xs text-ink/65 hover:text-ink"
              onClick={onArchive}
            >
              Arquivar (parar)
            </button>
          </div>

          {showRoadmap && skillRoadmap ? (
            <div className="xp-panel">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[0.8rem] text-ink/65">
                  Roadmap · {skillRoadmap.horizon}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  {progress ? (
                    <p className="text-[0.8rem] text-ink/70">
                      {progress.done}/{progress.total} etapas
                      {skillRoadmap.completedAt ? " · marco fechado" : ""}
                    </p>
                  ) : null}
                  {skillRoadmap.generatedAt ? (
                    <p className="text-[0.8rem] text-ink/65">
                      {formatDatePt(skillRoadmap.generatedAt.slice(0, 10))}
                    </p>
                  ) : null}
                </div>
              </div>
              <p className="mt-2 text-sm text-ink/70">{skillRoadmap.summaryPt}</p>
              {skillRoadmap.priorities.length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {skillRoadmap.priorities.map((p, i) => (
                    <li key={`${p.focus}-${i}`} className="text-[0.86rem] text-ink/75">
                      <span className="text-ink/80">{p.focus}</span>
                      {" — "}
                      {p.reason}
                    </li>
                  ))}
                </ul>
              ) : null}
              {skillRoadmap.plan.length > 0 ? (
                <PagedList className="mt-4 space-y-3" label="Páginas do plano">
                  {skillRoadmap.plan.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-start justify-between gap-3 border-b border-ink/[0.06] pb-3 last:border-0"
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={item.done}
                          disabled={archived || !onTogglePlanItem}
                          onChange={(e) => onTogglePlanItem?.(item, e.target.checked)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[0.8rem] text-ink/65">
                            {item.dayOrWeek}
                            {item.minutes > 0 ? ` · ${item.minutes} min` : ""}
                            {item.taskId ? " · tarefa ligada" : ""}
                          </span>
                          <span
                            className={`mt-0.5 block text-sm ${item.done ? "text-ink/65 line-through" : "text-ink"}`}
                          >
                            {item.title}
                          </span>
                          <span className="block text-[0.86rem] text-ink/70">{item.why}</span>
                        </span>
                      </label>
                      {onCreatePlanTask && !item.done ? (
                        <button
                          type="button"
                          className="shrink-0 text-xs text-moss hover:text-ink"
                          onClick={() => onCreatePlanTask(item)}
                        >
                          {item.taskId ? "Nova tarefa" : "Criar tarefa"}
                        </button>
                      ) : null}
                    </li>
                  ))}
                </PagedList>
              ) : null}
            </div>
          ) : null}
        </>
      ) : (
        <div className="mt-4 flex flex-wrap gap-4">
          {onRestore ? (
            <button
              type="button"
              className="text-xs text-moss hover:text-ink"
              onClick={onRestore}
            >
              Restaurar
            </button>
          ) : null}
          {onRemove ? (
            <button
              type="button"
              className="text-xs text-ink/65 hover:text-rust"
              onClick={onRemove}
            >
              Apagar definitivamente
            </button>
          ) : null}
        </div>
      )}
      </article>
    </li>
  );
}

function skillNameById(list: ExperienceSkill[], id: string) {
  return list.find((s) => s.id === id)?.name || id;
}

type ExperienciaVista = "skills" | "roadmap" | "arquivo";

function vistaFromPath(pathname: string): ExperienciaVista {
  if (pathname.includes("/experiencia/roadmap")) return "roadmap";
  if (pathname.includes("/experiencia/arquivo")) return "arquivo";
  return "skills";
}

export function Experiencia() {
  const { pathname, hash, key } = useLocation();
  const vista = vistaFromPath(pathname);
  const { state, add, update, archive, restore, remove, log } = useExperiencia();
  const { add: addTask } = useTasks();
  const [newName, setNewName] = useState("");
  const [newArea, setNewArea] = useState("tecnologia");
  const [err, setErr] = useState("");
  const [roadmap, setRoadmap] = useState<PortfolioRoadmap | null>(() => loadPortfolioRoadmap());
  const [skillRoadmaps, setSkillRoadmaps] = useState<SkillRoadmapMap>(() => loadSkillRoadmaps());
  const [skillRoadmapLoadingId, setSkillRoadmapLoadingId] = useState<string | null>(null);
  const [roadmapConfigured, setRoadmapConfigured] = useState<boolean | null>(null);
  const [roadmapLoading, setRoadmapLoading] = useState(false);
  const [roadmapErr, setRoadmapErr] = useState("");
  const [openSkillId, setOpenSkillId] = useState<string | null>(null);

  const list = useMemo(() => activeSkills(state), [state]);
  const archived = useMemo(() => archivedSkills(state), [state]);
  const staleCount = useMemo(() => list.filter((s) => isStaleSkill(s)).length, [list]);
  const byArea = useMemo(() => {
    const map = new Map<string, ExperienceSkill[]>();
    for (const s of list) {
      const k = s.area || "geral";
      const arr = map.get(k) ?? [];
      arr.push(s);
      map.set(k, arr);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt"));
  }, [list]);

  useEffect(() => {
    if (list.length === 0) {
      setOpenSkillId(null);
      return;
    }
    setOpenSkillId((cur) => {
      if (cur && list.some((s) => s.id === cur)) return cur;
      return list[0]!.id;
    });
  }, [list]);

  // O ponto de situação aponta para uma skill: abre-a.
  useEffect(() => {
    if (hash.startsWith("#skill-")) setOpenSkillId(hash.slice("#skill-".length));
  }, [hash, key]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const r = await fetchRoadmapConfigured();
      if (cancelled) return;
      if (r.ok) {
        setRoadmapConfigured(r.configured);
        return;
      }
      // Não confundir 401/rede com «GROQ em falta».
      if (r.unauthorized) {
        setRoadmapErr(r.reason);
        setRoadmapConfigured(null);
        return;
      }
      setRoadmapErr(r.reason);
      setRoadmapConfigured(null);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function reloadRoadmaps() {
      setRoadmap(loadPortfolioRoadmap());
      setSkillRoadmaps(loadSkillRoadmaps());
    }
    window.addEventListener(EXPERIENCIA_ROADMAP_UPDATED_EVENT, reloadRoadmaps);
    const off = onPrefsArrived(reloadRoadmaps);
    return () => {
      off();
      window.removeEventListener(EXPERIENCIA_ROADMAP_UPDATED_EVENT, reloadRoadmaps);
    };
  }, []);

  function onAdd() {
    const area = newArea.trim() || "geral";
    const r = add({ name: newName, area, level: 1 });
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    rememberCustomArea(area);
    setNewName("");
    setErr("");
  }

  const knownAreas = useMemo(() => {
    const set = new Set<string>();
    for (const s of state.skills) {
      if (s.area.trim()) set.add(s.area.trim());
    }
    return [...set];
  }, [state.skills]);

  function createPracticeTask(skill: ExperienceSkill) {
    const r = addTask({
      entityId: "pessoal",
      title: `Praticar: ${skill.name}`,
      note: skill.goal ? `Marco: ${skill.goal}` : "",
      area: skill.area === "negócio" ? "negocios" : skill.area === "tecnologia" ? "tecnologia" : "",
      skillId: skill.id,
      status: "para_fazer",
      timeboxMin: 45,
      focusToday: false,
    });
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    setErr("");
  }

  function createPlanTask(item: RoadmapPlanItem) {
    const skill = list.find((s) => s.id === item.skillId);
    const r = addTask({
      entityId: "pessoal",
      title: item.title,
      note: item.why,
      area:
        skill?.area === "negócio"
          ? "negocios"
          : skill?.area === "tecnologia"
            ? "tecnologia"
            : "",
      skillId: item.skillId,
      status: "para_fazer",
      timeboxMin: item.minutes || 45,
      focusToday: false,
    });
    if (!r.ok) {
      setRoadmapErr(r.reason);
      return;
    }

    const skillRm = skillRoadmaps[item.skillId];
    if (skillRm?.plan.some((p) => p.id === item.id)) {
      const next = attachTaskToPlanItem(skillRm, item.id, r.id);
      upsertSkillRoadmap(item.skillId, next);
      setSkillRoadmaps(loadSkillRoadmaps());
    } else if (roadmap?.plan.some((p) => p.id === item.id)) {
      const next = attachTaskToPlanItem(roadmap, item.id, r.id);
      savePortfolioRoadmap(next);
      setRoadmap(next);
    }
    setRoadmapErr("");
  }

  function applyMarcoAchievement(skillId: string) {
    const skill = state.skills.find((s) => s.id === skillId);
    if (!skill || skill.goalAchievedAt || skill.level >= 5) return false;
    const toLevel = marcoTargetLevel(skill);
    const marcoTitle = skill.goal.trim() || `Nível ${toLevel}`;
    log(skillId, {
      minutes: 0,
      note: `Marco alcançado: ${marcoTitle}`,
      levelAfter: toLevel,
    });
    update(skillId, {
      goalAchievedAt: new Date().toISOString(),
      goalTargetLevel: toLevel < 5 ? ((toLevel + 1) as SkillLevel) : null,
    });
    return true;
  }

  function toggleSkillPlanItem(skillId: string, item: RoadmapPlanItem, done: boolean) {
    const current = skillRoadmaps[skillId];
    if (!current) return;
    let next = markPlanItemDone(current, item.id, done);
    if (!done) {
      next = { ...next, completedAt: null };
    } else {
      const progress = roadmapProgress(next);
      if (progress.complete && !next.completedAt) {
        applyMarcoAchievement(skillId);
        next = { ...next, completedAt: new Date().toISOString() };
      }
    }
    upsertSkillRoadmap(skillId, next);
    setSkillRoadmaps(loadSkillRoadmaps());
  }

  function achieveMarcoForSkill(skillId: string) {
    const current = skillRoadmaps[skillId];
    const progress = current ? roadmapProgress(current) : null;
    if (!progress?.complete) return;
    if (!applyMarcoAchievement(skillId)) return;
    if (current && !current.completedAt) {
      const next = { ...current, completedAt: new Date().toISOString() };
      upsertSkillRoadmap(skillId, next);
      setSkillRoadmaps(loadSkillRoadmaps());
    }
  }

  function togglePortfolioPlanItem(item: RoadmapPlanItem, done: boolean) {
    if (!roadmap) return;
    const next = markPlanItemDone(roadmap, item.id, done);
    savePortfolioRoadmap(next);
    setRoadmap(next);
  }

  async function onGenerateRoadmap() {
    if (list.length === 0) {
      setRoadmapErr("Adiciona pelo menos uma skill activa.");
      return;
    }
    if (roadmapConfigured === false) {
      setRoadmapErr("GROQ_API_KEY em falta no servidor — roadmap só via LLM.");
      return;
    }
    setRoadmapLoading(true);
    setRoadmapErr("");
    const snapshot = buildSkillRoadmapSnapshot(list);
    const r = await requestPortfolioRoadmap(snapshot);
    setRoadmapLoading(false);
    if (!r.ok) {
      if (r.configured === false) setRoadmapConfigured(false);
      setRoadmapErr(r.reason);
      return;
    }
    setRoadmap(r.roadmap);
    savePortfolioRoadmap(r.roadmap);
    setRoadmapConfigured(true);
  }

  async function onGenerateSkillRoadmap(skill: ExperienceSkill) {
    if (roadmapConfigured === false) {
      setRoadmapErr("GROQ_API_KEY em falta no servidor — roadmap só via LLM.");
      return;
    }
    setSkillRoadmapLoadingId(skill.id);
    setRoadmapErr("");
    const [snap] = buildSkillRoadmapSnapshot([skill]);
    if (!snap) {
      setSkillRoadmapLoadingId(null);
      setRoadmapErr("Skill inválida para roadmap.");
      return;
    }
    const r = await requestSkillRoadmap(snap);
    setSkillRoadmapLoadingId(null);
    if (!r.ok) {
      if (r.configured === false) setRoadmapConfigured(false);
      setRoadmapErr(r.reason);
      return;
    }
    setSkillRoadmaps(upsertSkillRoadmap(skill.id, r.roadmap));
    setRoadmapConfigured(true);
  }

  if (vista === "roadmap") {
    return (
      <>
        <PageHeader title="Roadmap portfolio" mark="moss">
          O LLM lê todas as skills activas e propõe prioridades + plano. Roadmaps por skill
          ficam em Skills.
        </PageHeader>

        <ExperienciaMetrics
          items={[
            { label: "Activas", value: list.length },
            { label: "Paradas", value: staleCount, hot: staleCount > 0 },
            { label: "Horizonte", value: roadmap?.horizon ?? "—" },
          ]}
        />

        <Section
          title="Gerar"
          mark="moss"
          hint="Portfolio completo. Em cada skill (menu Skills) podes gerar um roadmap individual."
          className="mt-12"
        >
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-ghost"
              disabled={roadmapLoading || list.length === 0 || roadmapConfigured === false}
              onClick={() => void onGenerateRoadmap()}
            >
              {roadmapLoading
                ? "A gerar…"
                : roadmap
                  ? "Actualizar roadmap"
                  : "Gerar roadmap"}
            </button>
            {roadmapConfigured === false ? (
              <p className="text-sm text-rust">
                GROQ_API_KEY em falta no processo da API — confirma o .env e reinicia o
                servidor.
              </p>
            ) : null}
            {roadmap?.generatedAt ? (
              <p className="text-[0.82rem] text-ink/65">
                Gerado {formatDatePt(roadmap.generatedAt.slice(0, 10))} · horizonte{" "}
                {roadmap.horizon}
              </p>
            ) : null}
          </div>
          {roadmapErr ? <p className="mt-2 text-sm text-rust">{roadmapErr}</p> : null}

          {roadmap ? (
            <div className="hub-card hub-card-info mt-6 space-y-6">
              <p className="text-sm text-ink/70">{roadmap.summaryPt}</p>

              {roadmap.alerts.length > 0 ? (
                <ul className="xp-panel space-y-1 border-l-4 border-l-amber bg-amber/5">
                  {roadmap.alerts.map((a, i) => (
                    <li key={`${a.skillId}-${i}`} className="text-[0.86rem] text-rust">
                      {skillNameById(list, a.skillId)} — {a.message}
                    </li>
                  ))}
                </ul>
              ) : null}

              {roadmap.priorities.length > 0 ? (
                <div>
                  <p className="text-[0.8rem] text-ink/65">
                    Prioridades
                  </p>
                  <ul className="mt-2 space-y-3">
                    {roadmap.priorities.map((p, i) => (
                      <li key={`${p.skillId}-${i}`} className="text-sm text-ink/70">
                        <span className="font-medium text-ink">
                          {skillNameById(list, p.skillId)}
                        </span>
                        {" — "}
                        {p.focus}
                        <span className="block text-[0.86rem] text-ink/70">{p.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {roadmap.plan.length > 0 ? (
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-[0.8rem] text-ink/65">Plano</p>
                    <p className="text-[0.8rem] text-ink/65">
                      {roadmapProgress(roadmap).done}/{roadmapProgress(roadmap).total} etapas
                    </p>
                  </div>
                  <PagedList className="mt-2 space-y-3" label="Páginas do plano">
                    {roadmap.plan.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-start justify-between gap-3 border-b border-ink/[0.06] pb-3 last:border-0"
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={item.done}
                            onChange={(e) => togglePortfolioPlanItem(item, e.target.checked)}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[0.82rem] text-ink/65">
                              {item.dayOrWeek} · {skillNameById(list, item.skillId)}
                              {item.minutes > 0 ? ` · ${item.minutes} min` : ""}
                              {item.taskId ? " · tarefa ligada" : ""}
                            </span>
                            <span
                              className={`mt-0.5 block text-sm ${item.done ? "text-ink/65 line-through" : "text-ink"}`}
                            >
                              {item.title}
                            </span>
                            <span className="block text-[0.86rem] text-ink/70">{item.why}</span>
                          </span>
                        </label>
                        {!item.done ? (
                          <button
                            type="button"
                            className="shrink-0 text-xs text-moss hover:text-ink"
                            onClick={() => createPlanTask(item)}
                          >
                            {item.taskId ? "Nova tarefa" : "Criar tarefa"}
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </PagedList>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mt-4 text-sm text-ink/70">
              Ainda sem roadmap. Gera um a partir das skills activas.
            </p>
          )}
        </Section>
      </>
    );
  }

  if (vista === "arquivo") {
    return (
      <>
        <PageHeader title="Arquivo" mark="moss">
          Skills arquivadas / paradas. Podes restaurar ou apagar definitivamente.
        </PageHeader>

        {archived.length === 0 ? (
          <p className="mt-10 text-sm text-ink/70">Arquivo vazio.</p>
        ) : (
          <Section
            title={`${archived.length} arquivada${archived.length === 1 ? "" : "s"}`}
            mark="soft"
            className="mt-12"
          >
            <PagedList className="xp-skill-list" label="Páginas do arquivo">
              {archived.map((skill) => (
                <SkillCard
                  key={skill.id}
                  skill={skill}
                  archived
                  onPatch={(patch) => update(skill.id, patch)}
                  onLog={() => undefined}
                  onArchive={() => undefined}
                  onRestore={() => restore(skill.id)}
                  onRemove={() => remove(skill.id)}
                  onPracticeTask={() => undefined}
                />
              ))}
            </PagedList>
          </Section>
        )}
      </>
    );
  }

  return (
    <>
      <PageHeader title="Skills" mark="moss">
        O que estás a aprender: em que nível vais, quando praticaste e qual é o próximo marco.
      </PageHeader>

      <ExperienciaMetrics
        items={[
          { label: "Activas", value: list.length },
          { label: "Áreas", value: byArea.length },
          { label: "Paradas", value: staleCount, hot: staleCount > 0 },
          {
            label: "Minutos",
            value: list.reduce((s, sk) => s + practiceMinutesTotal(sk), 0),
          },
        ]}
      />

      {roadmapErr ? <p className="mt-4 text-sm text-rust">{roadmapErr}</p> : null}

      <Section
        title="Nova skill"
        mark="moss"
        hint="Nome + área. O nível sobe quando tu decidires — após práticas."
        className="mt-12"
      >
        <div className="flex flex-wrap items-end gap-3">
          <label className="field-label min-w-[10rem] flex-1">
            Nome
            <input
              className="field text-sm font-normal normal-case tracking-normal text-ink"
              placeholder="ex. TypeScript · Copywriting"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onAdd();
              }}
            />
          </label>
          <label className="field-label w-[12rem]">
            Área
            <div className="mt-1">
              <AreaSelect
                value={newArea}
                onChange={setNewArea}
                extraAreas={knownAreas}
                aria-label="Área da skill"
              />
            </div>
          </label>
          <button type="button" className="btn-ghost" onClick={onAdd}>
            Adicionar
          </button>
        </div>
        {err ? <p className="mt-2 text-sm text-rust">{err}</p> : null}
      </Section>

      {list.length === 0 ? (
        <p className="mt-14 text-sm text-ink/70">
          Ainda sem skills. Adiciona a primeira em cima — ex. uma linguagem, um stack, uma
          competência de negócio.
        </p>
      ) : (
        byArea.map(([area, skills]) => (
          <Section
            key={area}
            title={area}
            mark="soft"
            hint={`${skills.length} skill${skills.length === 1 ? "" : "s"}`}
            className="mt-14"
          >
            <PagedList className="xp-skill-list" size={6} focusKey={openSkillId} label={`Páginas de ${area}`}>
              {skills.map((skill) => (
                <SkillCard
                  key={skill.id}
                  skill={skill}
                  expanded={openSkillId === skill.id}
                  onToggleExpand={() =>
                    setOpenSkillId((cur) => (cur === skill.id ? null : skill.id))
                  }
                  onPatch={(patch) => update(skill.id, patch)}
                  onLog={(draft) => log(skill.id, draft)}
                  onArchive={() => archive(skill.id)}
                  onPracticeTask={() => createPracticeTask(skill)}
                  skillRoadmap={skillRoadmaps[skill.id] ?? null}
                  onGenerateSkillRoadmap={() => void onGenerateSkillRoadmap(skill)}
                  skillRoadmapLoading={skillRoadmapLoadingId === skill.id}
                  roadmapConfigured={roadmapConfigured}
                  onCreatePlanTask={createPlanTask}
                  onTogglePlanItem={(item, done) => toggleSkillPlanItem(skill.id, item, done)}
                  onAchieveMarco={() => achieveMarcoForSkill(skill.id)}
                  knownAreas={knownAreas}
                />
              ))}
            </PagedList>
          </Section>
        ))
      )}
    </>
  );
}
