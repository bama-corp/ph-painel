import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../domain/authStore";
import { onPrefsArrived } from "../domain/cloudPrefs";
import {
  addSkill,
  loadSkills,
  removeSkill,
  saveSkills,
  updateSkill,
  type HubSkill,
} from "../domain/hubSkills";
import {
  experienceBrief,
  financeBrief,
  greeting,
  longDatePt,
  pickLead,
  projectsBrief,
  tasksBrief,
  type Brief,
  type BriefTone,
} from "../domain/briefing";
import { useExperiencia } from "../domain/experienciaStore";
import { useProjects } from "../domain/projectsStore";
import { loadRoutines } from "../domain/routines";
import { useStore } from "../domain/store";
import { useTasks } from "../domain/tasksStore";
import { BRIEF_TAG, Briefing, useNow } from "../ui/Briefing";
import { LessonOfDay } from "../ui/LessonCard";
import { Mark } from "../ui/Page";

const MODULES = [
  { id: "financas", to: "/eu", title: "Finanças" },
  { id: "tarefas", to: "/tarefas", title: "Tarefas" },
  { id: "projectos", to: "/projectos", title: "Projectos" },
  { id: "experiencia", to: "/experiencia", title: "Experiência" },
] as const;

type ModuleId = (typeof MODULES)[number]["id"];

// Nomes por extenso: o Tailwind apaga do CSS as classes montadas por concatenação.
const CARD_CLASS: Record<BriefTone, string> = {
  live: "hub-card-live",
  bad: "hub-card-bad",
  warn: "hub-card-warn",
  info: "hub-card-info",
  ok: "",
};

const LOADING: Brief = { lead: null, calm: { headline: "A carregar…" }, also: [], waiting: 0 };

export function Hub() {
  const { user, logout, configured } = useAuth();
  const { projects } = useProjects();
  const { tasks } = useTasks();
  const navigate = useNavigate();
  const [skills, setSkills] = useState<HubSkill[]>([]);
  const [configOpen, setConfigOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [err, setErr] = useState("");

  const { state: finance, ready } = useStore();
  const { state: xp } = useExperiencia();
  const now = useNow();

  const briefs = useMemo<Record<ModuleId, Brief>>(
    () => ({
      financas: (ready ? financeBrief(finance, "/eu", now) : null) ?? LOADING,
      // Só leitura da cópia local: o Início não gera as tarefas da rotina.
      tarefas: tasksBrief(tasks, loadRoutines(), "pessoal", now, finance),
      projectos: projectsBrief(projects, tasks),
      experiencia: experienceBrief(xp, now),
    }),
    [ready, finance, now, tasks, projects, xp],
  );
  const lead = pickLead(briefs);
  const waiting = MODULES.reduce((s, m) => s + briefs[m.id].waiting, 0);
  const top: Brief = {
    lead: lead?.item ?? null,
    calm: { headline: "Está tudo em ordem.", detail: "Nada te pede acção neste momento." },
    also: [],
    waiting,
  };

  useEffect(() => {
    setSkills(loadSkills());
    return onPrefsArrived(() => setSkills(loadSkills()));
  }, []);

  function persist(next: HubSkill[]) {
    setSkills(next);
    saveSkills(next);
  }

  async function onLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  function onAddSkill() {
    const r = addSkill(skills, { name: newName, url: newUrl, active: true });
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    persist(r.skills);
    setNewName("");
    setNewUrl("");
    setErr("");
  }

  function onPatch(id: string, patch: Partial<Omit<HubSkill, "id">>) {
    const r = updateSkill(skills, id, patch);
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    persist(r.skills);
    setErr("");
  }

  function onRemove(id: string) {
    const r = removeSkill(skills, id);
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    persist(r.skills);
    setErr("");
  }

  const activeSkills = skills.filter((s) => s.active);

  return (
    <div className="flex min-h-[100dvh] flex-col px-4 pb-8 pt-8 sm:px-12 sm:pb-16 sm:pt-12 lg:px-16">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="hub-app mx-auto flex w-full max-w-5xl flex-1 flex-col"
      >
        <div className="flex items-end justify-between gap-3">
          <div className="flex items-end gap-1">
            <p className="brand text-[2.75rem] text-ink sm:text-[3.5rem]">PH</p>
            <img
              src="/logo.png?v=3"
              alt=""
              width={64}
              height={64}
              className="-ml-0.5 mb-[0.1em] h-[2.35rem] w-auto shrink-0 select-none sm:h-[2.9rem]"
              decoding="async"
            />
          </div>
          {configured && user ? (
            <button
              type="button"
              onClick={() => void onLogout()}
              title={user.email}
              className="min-h-10 text-sm text-ink/65 underline underline-offset-4 hover:text-ink"
            >
              Sair
            </button>
          ) : null}
        </div>

        <div className="mt-6 sm:mt-8">
          <Briefing
            brief={top}
            kicker={longDatePt(now)}
            intro={
              <>
                {greeting(now, user?.name)}{" "}
                {waiting === 0
                  ? "Nada te pede acção."
                  : waiting === 1
                    ? "Há uma coisa à tua espera."
                    : `Há ${waiting} coisas à tua espera. Começa por esta:`}
              </>
            }
          />
        </div>

        <nav className="grid gap-3 sm:grid-cols-2 sm:gap-4" aria-label="Módulos">
          {MODULES.map((m) => {
            const b = briefs[m.id];
            // O que já é manchete não se repete no cartão.
            const next = lead?.module === m.id ? (b.also[0] ?? null) : b.lead;
            const tone = next?.tone ?? "ok";
            const text = next?.short ?? (lead?.module === m.id ? "Só o que está em cima." : b.calm.headline);
            return (
              <Link key={m.id} to={m.to} className={`hub-card ${CARD_CLASS[tone]}`}>
                <span className="flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-[1.4rem] font-semibold tracking-tight text-ink sm:text-[1.6rem]">
                    {m.title}
                  </h2>
                  {b.waiting > 0 ? (
                    <span className="shrink-0 text-sm text-ink/70">
                      <span className="num font-semibold text-ink">{b.waiting}</span> à espera
                    </span>
                  ) : null}
                </span>
                <span className="text-[0.95rem] leading-snug text-ink/80">
                  {next ? <span className="sr-only">{BRIEF_TAG[tone]}: </span> : null}
                  {text}
                </span>
              </Link>
            );
          })}
        </nav>

        <LessonOfDay />

        <section className="mt-10 border-t border-ink/15 pt-8 sm:mt-14 sm:pt-10" aria-label="Skills">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow flex items-center gap-2">
                <Mark tone="moss" />
                Skills
              </p>
              <h2 className="mt-2 font-display text-[1.25rem] font-semibold tracking-tight text-ink sm:text-[1.65rem]">
                Outras aplicações
              </h2>
              <p className="mt-1.5 hidden max-w-md text-sm text-ink/70 sm:block">
                Atalhos para apps ligadas ao PH. Só links — chaves API ficam no servidor.
              </p>
            </div>
            <button
              type="button"
              className="btn-ghost min-h-11 text-sm sm:min-h-0"
              onClick={() => {
                setConfigOpen((v) => !v);
                setErr("");
              }}
            >
              {configOpen ? "Fechar" : "Add Skills"}
            </button>
          </div>

          {activeSkills.length > 0 ? (
            <ul className="mt-5 space-y-0 border-t border-ink/10 sm:mt-6">
              {activeSkills.map((s) => (
                <li
                  key={s.id}
                  className="flex min-h-[3.5rem] items-center justify-between gap-3 border-b border-ink/[0.07] py-3.5"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{s.name}</p>
                    <p className="truncate text-xs text-ink/65">{s.url}</p>
                  </div>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 text-[0.82rem] text-ink/65 transition-colors hover:text-ink"
                  >
                    Abrir →
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-5 text-sm text-ink/65 sm:mt-6">
              Nenhuma skill activa. Usa{" "}
              <strong className="font-medium text-ink/75">Add Skills</strong> para ligar uma app.
            </p>
          )}

          {configOpen ? (
            <div className="mt-6 space-y-5 border border-ink/12 bg-wash/30 p-4 sm:mt-8 sm:space-y-6 sm:p-5">
              <p className="text-[0.82rem] text-ink/65">Configurar</p>

              <ul className="space-y-4">
                {skills.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-end gap-3 border-b border-ink/[0.07] pb-4">
                    <label className="field-label min-w-[8rem] flex-1">
                      Nome
                      <input
                        className="field text-sm font-normal normal-case tracking-normal text-ink"
                        value={s.name}
                        onChange={(e) => onPatch(s.id, { name: e.target.value })}
                      />
                    </label>
                    <label className="field-label min-w-[12rem] flex-[2]">
                      URL
                      <input
                        className="field text-sm font-normal normal-case tracking-normal text-ink"
                        value={s.url}
                        onChange={(e) => onPatch(s.id, { url: e.target.value })}
                      />
                    </label>
                    <label className="flex min-h-11 items-center gap-2 pb-2 text-sm text-ink/75 sm:min-h-0">
                      <input
                        type="checkbox"
                        checked={s.active}
                        onChange={(e) => onPatch(s.id, { active: e.target.checked })}
                      />
                      Activa
                    </label>
                    <button
                      type="button"
                      className="btn-ghost py-1.5 text-sm text-ink/70 hover:text-rust"
                      onClick={() => onRemove(s.id)}
                    >
                      Remover
                    </button>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap items-end gap-3">
                <label className="field-label min-w-[8rem] flex-1">
                  Nova skill
                  <input
                    className="field text-sm font-normal normal-case tracking-normal text-ink"
                    placeholder="ex. Plural"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </label>
                <label className="field-label min-w-[12rem] flex-[2]">
                  URL
                  <input
                    className="field text-sm font-normal normal-case tracking-normal text-ink"
                    placeholder="https://…"
                    value={newUrl}
                    onChange={(e) => setNewUrl(e.target.value)}
                  />
                </label>
                <button type="button" className="btn-ghost" onClick={onAddSkill}>
                  Adicionar
                </button>
              </div>

              {err ? <p className="text-sm text-rust">{err}</p> : null}
            </div>
          ) : null}
        </section>
      </motion.div>
    </div>
  );
}
