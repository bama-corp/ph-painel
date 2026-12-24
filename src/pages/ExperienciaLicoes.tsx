import { useRef } from "react";
import { lessonState, type Lesson } from "../domain/licoes";
import { relativeDue } from "../domain/tasksDay";
import { LessonView } from "../ui/LessonCard";
import { PageHeader, Section } from "../ui/Page";
import { PagedList } from "../ui/Pager";
import { useLessons } from "../ui/useLessons";

function stateText(l: Lesson, today: string): string {
  const s = lessonState(l, today);
  if (s === "nova") return "por responder";
  if (s === "rever") return "para rever hoje";
  if (s === "sabida") return "já sabes";
  return `volta ${relativeDue(l.next, today)}`;
}

export function ExperienciaLicoes() {
  const l = useLessons();
  const topRef = useRef<HTMLDivElement>(null);
  const lesson = l.open ?? l.pending;
  const waiting = (x: Lesson) => ["nova", "rever"].includes(lessonState(x, l.today));
  const list = [...l.lessons.filter(waiting), ...l.lessons.filter((x) => !waiting(x))];

  function toLesson() {
    window.requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: "start" }));
  }

  function show(id: string | null) {
    l.setOpenId(id);
    toLesson();
  }

  return (
    <>
      <PageHeader title="Lições" mark="moss">
        Três minutos de cada vez: uma ideia, um exemplo e uma pergunta. O que falhares volta mais cedo.
      </PageHeader>

      <div ref={topRef} className="scroll-mt-6">
        {lesson ? (
          <div className="lesson-card mt-8">
            <LessonView key={lesson.id} lesson={lesson} today={l.today} onAnswer={(c) => l.answer(lesson, c)} />
            {l.open && !waiting(l.open) && l.pending ? (
              <button type="button" className="btn-solid mt-5" onClick={() => show(null)}>
                Seguinte
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <Section title="Nova lição" mark="moss" hint="Escolhe o assunto. As tuas competências contam 3 minutos de prática.">
        <div className="flex flex-wrap gap-2">
          {l.subjects.map((s) => (
            <button
              key={s.id}
              type="button"
              className={l.busy === s.id ? "tchip tchip-on" : "tchip"}
              disabled={l.busy !== null}
              onClick={() => void l.create(s).then((ok) => ok && toLesson())}
            >
              {l.busy === s.id ? "A escrever…" : s.name}
            </button>
          ))}
        </div>
        {l.err ? (
          <p className="mt-3 text-sm text-rust" role="alert">
            {l.err}
          </p>
        ) : null}
        <p className="mt-4 max-w-xl text-sm text-ink/70">
          As lições são escritas por IA e podem ter erros. Confirma antes de usares no TCC ou em decisões de dinheiro.
        </p>
      </Section>

      <Section title="As tuas lições" mark="soft">
        {list.length === 0 ? (
          <p className="text-sm text-ink/70">Ainda nenhuma. Escolhe um assunto em cima.</p>
        ) : (
          <PagedList className="tlist" size={8} label="Páginas das lições">
            {list.map((x) => (
              <li key={x.id} className="trow">
                <button type="button" className="trow-main" onClick={() => show(x.id)}>
                  <span className="trow-title">{x.title}</span>
                  <span className="trow-meta">
                    {x.subjectName} · {stateText(x, l.today)}
                  </span>
                </button>
              </li>
            ))}
          </PagedList>
        )}
      </Section>
    </>
  );
}
