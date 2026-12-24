import { useState } from "react";
import { Link } from "react-router-dom";
import { lessonState, type Lesson } from "../domain/licoes";
import { relativeDue } from "../domain/tasksDay";
import { useLessons } from "./useLessons";

/** Ideia, exemplo, pergunta. Depois de responderes, o porquê e quando volta. */
export function LessonView({
  lesson,
  today,
  onAnswer,
}: {
  lesson: Lesson;
  today: string;
  onAnswer: (choice: number) => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const state = lessonState(lesson, today);
  const asking = picked === null && (state === "nova" || state === "rever");
  const back = lesson.next ? relativeDue(lesson.next, today) : "";

  return (
    <article>
      <p className="text-sm text-ink/70">
        {lesson.subjectName}
        {state === "rever" && asking ? " · para rever" : ""}
      </p>
      <h3 className="lesson-title">{lesson.title}</h3>
      <p className="lesson-text">{lesson.idea}</p>
      {lesson.example ? (
        <div className="lesson-example">
          <p className="text-sm font-medium text-ink/75">Exemplo</p>
          <p className="mt-1 whitespace-pre-wrap">{lesson.example}</p>
        </div>
      ) : null}

      <p className="mt-6 font-medium text-ink">{lesson.question}</p>
      <ul className="mt-3 space-y-2">
        {lesson.options.map((o, i) => {
          const right = !asking && i === lesson.correct;
          const wrong = !asking && i === picked && !right;
          return (
            <li key={o}>
              <button
                type="button"
                className={right ? "lesson-opt lesson-opt-right" : wrong ? "lesson-opt lesson-opt-wrong" : "lesson-opt"}
                disabled={!asking}
                onClick={() => {
                  setPicked(i);
                  onAnswer(i);
                }}
              >
                <span>{o}</span>
                {right ? <span className="lesson-mark">Certa</span> : null}
                {wrong ? <span className="lesson-mark">A tua</span> : null}
              </button>
            </li>
          );
        })}
      </ul>

      <div role="status">
        {!asking ? (
          <div className="mt-4 text-[0.95rem] leading-relaxed">
            {picked !== null ? (
              <p className="font-medium text-ink">{lesson.lastOk ? "Certo." : "Ainda não."}</p>
            ) : null}
            {lesson.why ? <p className="mt-1 text-ink/85">{lesson.why}</p> : null}
            <p className="mt-2 text-sm text-ink/70">
              {back ? `Volta para rever: ${back}.` : "Acertaste todas as vezes: esta já sabes."}
            </p>
          </div>
        ) : null}
      </div>
    </article>
  );
}

/** Início: uma lição por dia. Só pede à IA quando carregas. */
export function LessonOfDay() {
  const l = useLessons();
  const lesson = l.open ?? (l.doneToday ? null : l.pending);
  if (!lesson && !l.suggested) return null;

  return (
    <section className="lesson-card" aria-label="Lição do dia">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-display text-[1.25rem] font-semibold tracking-tight">Aprende em 3 minutos</h2>
        <Link to="/experiencia/licoes" className="text-sm text-ink/75 underline underline-offset-4 hover:text-ink">
          Todas as lições
        </Link>
      </div>
      <div className="mt-3">
        {lesson ? (
          <LessonView key={lesson.id} lesson={lesson} today={l.today} onAnswer={(c) => l.answer(lesson, c)} />
        ) : l.doneToday ? (
          <p className="text-[0.95rem] text-ink/80">
            A lição de hoje está feita.
            {l.toReview > 0 ? ` Tens mais ${l.toReview} para rever, se quiseres.` : " Amanhã há outra."}
          </p>
        ) : l.suggested ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[0.95rem] text-ink/80">
              Hoje: <span className="font-medium text-ink">{l.suggested.name}</span>
            </p>
            <button
              type="button"
              className="btn-solid"
              disabled={l.busy !== null}
              onClick={() => l.suggested && void l.create(l.suggested)}
            >
              {l.busy ? "A escrever a lição…" : "Começar"}
            </button>
          </div>
        ) : null}
      </div>
      {l.err ? (
        <p className="mt-3 text-sm text-rust" role="alert">
          {l.err}
        </p>
      ) : null}
    </section>
  );
}
