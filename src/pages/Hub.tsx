import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../domain/authStore";
import {
  addSkill,
  loadSkills,
  removeSkill,
  saveSkills,
  updateSkill,
  type HubSkill,
} from "../domain/hubSkills";
import { nextActionsAcrossProjects } from "../domain/projectStats";
import { useProjects } from "../domain/projectsStore";
import { STATUS_LABEL } from "../domain/tasks";
import { useTasks } from "../domain/tasksStore";
import { Mark } from "../ui/Page";

const MODULES = [
  {
    to: "/eu",
    title: "Finanças",
    line: "De quem é o dinheiro.",
    hint: "Pessoal + quatro empresas. Um painel.",
    tone: "pine" as const,
  },
  {
    to: "/tarefas",
    title: "Tarefas",
    line: "O que fazer a seguir.",
    hint: "Prioridades e acompanhamento.",
    tone: "soft" as const,
  },
  {
    to: "/projectos",
    title: "Projectos",
    line: "O trabalho com nome.",
    hint: "Progresso, quadro, prazos e as tarefas de cada um.",
    tone: "copper" as const,
  },
  {
    to: "/experiencia",
    title: "Experiência",
    line: "O que estás a aprender.",
    hint: "Skills, nível, práticas e evolução.",
    tone: "moss" as const,
  },
] as const;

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

  const projectNext = useMemo(
    () => nextActionsAcrossProjects(projects, tasks, 5),
    [projects, tasks],
  );

  useEffect(() => {
    setSkills(loadSkills());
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
    <div className="flex min-h-screen flex-col px-4 pb-16 pt-8 sm:px-12 sm:pt-12 lg:px-16">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-1 sm:gap-1.5">
            <p className="brand text-[clamp(4.5rem,18vw,8.5rem)] text-ink">PH</p>
            <img
              src="/logo.png?v=3"
              alt=""
              width={140}
              height={140}
              className="-ml-1 mb-[0.15em] h-[clamp(3.5rem,12vw,6rem)] w-auto shrink-0 select-none"
              decoding="async"
            />
          </div>
          {configured && user ? (
            <div className="mb-3 text-right text-xs text-ink/45">
              <p className="text-ink/70">{user.name}</p>
              <button
                type="button"
                onClick={() => void onLogout()}
                className="mt-1 border-b border-ink/20 pb-px hover:border-ink hover:text-ink"
              >
                Sair
              </button>
            </div>
          ) : null}
        </div>

        <div className="mt-4 flex max-w-md items-center gap-3">
          <Mark />
          <span className="sep-line flex-1" />
        </div>

        <p className="mt-5 max-w-sm text-[0.95rem] leading-relaxed text-ink/60">
          Escolhe o módulo.
        </p>

        {projectNext.length > 0 ? (
          <section className="mt-10 border-t border-ink/15 pt-8" aria-label="Próximas acções">
            <p className="eyebrow flex items-center gap-2">
              <Mark tone="copper" />
              Projectos
            </p>
            <h2 className="mt-2 font-display text-[1.35rem] font-semibold tracking-tight text-ink">
              Próximas acções
            </h2>
            <ul className="mt-4 divide-y divide-ink/10 border-y border-ink/10">
              {projectNext.map(({ project, task }) => (
                <li key={project.id}>
                  <Link
                    to={`/projectos/${project.id}`}
                    className="block py-3.5 transition-colors hover:bg-wash/40"
                  >
                    <p className="text-[0.65rem] uppercase tracking-[0.12em] text-ink/40">
                      {project.name}
                    </p>
                    <p className="mt-1 font-display text-lg tracking-tight text-ink">{task.title}</p>
                    <p className="mt-0.5 text-xs text-ink/45">
                      {STATUS_LABEL[task.status]}
                      {task.due ? ` · prazo ${task.due}` : ""}
                      {task.focusToday ? " · foco hoje" : ""}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
            <Link
              to="/projectos"
              className="mt-3 inline-block text-[0.72rem] uppercase tracking-[0.14em] text-ink/40 hover:text-ink"
            >
              Ver projectos →
            </Link>
          </section>
        ) : null}

        <nav
          className="mt-12 grid gap-0 border-t border-ink/15 sm:grid-cols-2 lg:grid-cols-4"
          aria-label="Módulos"
        >
          {MODULES.map((m, i) => (
            <Link
              key={m.to}
              to={m.to}
              className={`group block border-b border-ink/15 py-8 transition-colors hover:bg-wash/40 sm:py-10 lg:border-b-0 ${
                i % 2 === 0 ? "sm:border-r sm:pr-8" : "sm:pl-8"
              } ${i < MODULES.length - 1 ? "lg:border-r lg:px-6" : "lg:pl-6"} ${
                i === 0 ? "lg:pl-0 lg:pr-6" : ""
              }`}
            >
              <p className="eyebrow flex items-center gap-2">
                <Mark tone={m.tone} />
                Módulo
              </p>
              <h2 className="mt-3 font-display text-[1.85rem] font-semibold tracking-tight text-ink sm:text-[2.1rem]">
                {m.title}
              </h2>
              <p className="mt-2 text-[0.95rem] leading-relaxed text-ink/70">{m.line}</p>
              <p className="mt-1.5 text-sm text-ink/40">{m.hint}</p>
              <span className="mt-5 inline-block text-[0.72rem] uppercase tracking-[0.16em] text-ink/35 transition-colors group-hover:text-ink">
                Entrar →
              </span>
            </Link>
          ))}
        </nav>

        {/* Skills — links a outras aplicações */}
        <section className="mt-14 border-t border-ink/15 pt-10" aria-label="Skills">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow flex items-center gap-2">
                <Mark tone="moss" />
                Skills
              </p>
              <h2 className="mt-2 font-display text-[1.45rem] font-semibold tracking-tight text-ink sm:text-[1.65rem]">
                Outras aplicações
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-ink/45">
                Atalhos para apps ligadas ao PH (Plural, etc.). Só links — chaves API ficam no servidor.
              </p>
            </div>
            <button
              type="button"
              className="btn-ghost text-sm"
              onClick={() => {
                setConfigOpen((v) => !v);
                setErr("");
              }}
            >
              {configOpen ? "Fechar" : "Add Skills"}
            </button>
          </div>

          {activeSkills.length > 0 ? (
            <ul className="mt-6 space-y-0 border-t border-ink/10">
              {activeSkills.map((s) => (
                <li
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/[0.07] py-4"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{s.name}</p>
                    <p className="truncate text-xs text-ink/40">{s.url}</p>
                  </div>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 text-[0.72rem] uppercase tracking-[0.16em] text-ink/40 transition-colors hover:text-ink"
                  >
                    Abrir →
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-6 text-sm text-ink/40">
              Nenhuma skill activa. Usa <strong className="font-medium text-ink/60">Add Skills</strong> para
              ligar uma app.
            </p>
          )}

          {configOpen ? (
            <div className="mt-8 space-y-6 border border-ink/12 bg-wash/30 p-4 sm:p-5">
              <p className="text-[0.7rem] uppercase tracking-[0.14em] text-ink/40">Configurar</p>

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
                    <label className="flex items-center gap-2 pb-2 text-sm text-ink/60">
                      <input
                        type="checkbox"
                        checked={s.active}
                        onChange={(e) => onPatch(s.id, { active: e.target.checked })}
                      />
                      Activa
                    </label>
                    <button
                      type="button"
                      className="btn-ghost py-1.5 text-sm text-ink/45 hover:text-rust"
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
