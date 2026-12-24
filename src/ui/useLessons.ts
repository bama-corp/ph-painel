import { useEffect, useMemo, useRef, useState } from "react";
import { onPrefsArrived } from "../domain/cloudPrefs";
import { useExperiencia } from "../domain/experienciaStore";
import {
  answerLesson,
  createLesson,
  LESSON_MINUTES,
  lessonState,
  lessonSubjects,
  loadLessons,
  pendingLesson,
  requestLesson,
  saveLessons,
  subjectOfDay,
  type Lesson,
  type LessonSubject,
} from "../domain/licoes";
import { todayYmd } from "../domain/routines";

export function useLessons() {
  const { state, log } = useExperiencia();
  const [lessons, setLessons] = useState<Lesson[]>(() => loadLessons());
  /** A lição no ecrã: continua lá depois de respondida, para se ler o porquê. */
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const alive = useRef(true);
  const today = todayYmd();

  useEffect(() => {
    alive.current = true;
    const off = onPrefsArrived(() => setLessons(loadLessons()));
    return () => {
      alive.current = false;
      off();
    };
  }, []);

  const subjects = useMemo(() => lessonSubjects(state), [state]);

  /** Parte sempre do que está gravado: pode ter chegado outra lição da nuvem. */
  function commit(change: (list: Lesson[]) => Lesson[]) {
    saveLessons(change(loadLessons()));
    if (alive.current) setLessons(loadLessons());
  }

  /** Devolve se a lição ficou criada. */
  async function create(subject: LessonSubject): Promise<boolean> {
    if (busy) return false;
    setBusy(subject.id);
    setErr("");
    const seen = loadLessons().filter((l) => l.subjectId === subject.id).map((l) => l.title);
    const r = await requestLesson(subject, seen);
    // Mesmo que tenhas saído da página, a lição já foi paga: fica guardada.
    if (r.ok) {
      const lesson = createLesson(subject, r.content);
      commit((list) => [lesson, ...list]);
      if (alive.current) setOpenId(lesson.id);
    } else if (alive.current) setErr(r.reason);
    if (alive.current) setBusy(null);
    return r.ok;
  }

  function answer(lesson: Lesson, choice: number) {
    setOpenId(lesson.id);
    commit((list) => list.map((l) => (l.id === lesson.id ? answerLesson(l, choice, today) : l)));
    if (lesson.subjectId.startsWith("skill:")) {
      log(lesson.subjectId.slice("skill:".length), { minutes: LESSON_MINUTES, note: `Lição: ${lesson.title}` });
    }
  }

  return {
    lessons,
    subjects,
    today,
    busy,
    err,
    open: lessons.find((l) => l.id === openId) ?? null,
    pending: pendingLesson(lessons, today),
    suggested: subjectOfDay(subjects, lessons),
    doneToday: lessons.some((l) => l.lastAt === today),
    toReview: lessons.filter((l) => lessonState(l, today) === "rever").length,
    setOpenId,
    create,
    answer,
  };
}
