import { notifyPrefsSaved, PREF_LESSONS } from "./cloudPrefs";
import { activeSkills, type ExperienceState } from "./experiencia";
import { uid } from "./money";
import { isoWeekday } from "./routines";
import { WEEKDAY_AREA_FOCUS, type TaskArea } from "./tasks";
import { addDays } from "./tasksDay";

/** Uma competência tua ou uma área de estudo da rotina. */
export type LessonSubject = {
  /** `skill:<id>` ou `area:<área>` */
  id: string;
  kind: "skill" | "area";
  name: string;
  area: string;
  level?: number;
  goal?: string;
};

export type LessonContent = {
  title: string;
  idea: string;
  example: string;
  question: string;
  options: string[];
  correct: number;
  why: string;
};

export type Lesson = LessonContent & {
  id: string;
  subjectId: string;
  subjectName: string;
  createdAt: string;
  /** Acertos seguidos. */
  step: number;
  /** Quando volta; vazio = por responder ou já sabida. */
  next: string;
  lastAt: string;
  lastOk: boolean;
};

export const LESSON_MINUTES = 3;
/** Dias até voltar, depois de cada acerto seguido. A seguir ao último, fica sabida. */
const GAPS = [3, 7, 21, 60];
const GAP_WRONG = 2;
const KEEP = 200;

/** Só as áreas da rotina que se estudam. */
const STUDY_AREAS: [Exclude<TaskArea, "">, string][] = [
  ["ingles", "Inglês"],
  ["academico", "TCC e escrita académica"],
  ["tecnologia", "Tecnologia"],
  ["ia", "Inteligência artificial"],
  ["financas", "Finanças pessoais"],
  ["negocios", "Negócios"],
];

export function lessonSubjects(xp: ExperienceState): LessonSubject[] {
  const skills = activeSkills(xp).map<LessonSubject>((s) => ({
    id: `skill:${s.id}`,
    kind: "skill",
    name: s.name,
    area: s.area,
    level: s.level,
    goal: s.goal,
  }));
  const names = new Set(skills.map((s) => s.name.trim().toLowerCase()));
  const areas = STUDY_AREAS.filter(([, name]) => !names.has(name.toLowerCase())).map<LessonSubject>(
    ([area, name]) => ({ id: `area:${area}`, kind: "area", name, area }),
  );
  return [...skills, ...areas];
}

/** O assunto de hoje: entre as competências e as áreas deste dia da rotina, o que há mais tempo não tem lição. */
export function subjectOfDay(
  subjects: LessonSubject[],
  lessons: Lesson[],
  date = new Date(),
): LessonSubject | null {
  const areas = WEEKDAY_AREA_FOCUS[isoWeekday(date)].areas as string[];
  const today = subjects.filter((s) => s.kind === "skill" || areas.includes(s.area));
  const last = (s: LessonSubject) =>
    lessons.reduce((max, l) => (l.subjectId === s.id && l.createdAt > max ? l.createdAt : max), "");
  return [...(today.length ? today : subjects)].sort((a, b) => last(a).localeCompare(last(b)))[0] ?? null;
}

export function createLesson(subject: LessonSubject, content: LessonContent, now = new Date()): Lesson {
  return {
    ...content,
    id: uid("licao"),
    subjectId: subject.id,
    subjectName: subject.name,
    createdAt: now.toISOString(),
    step: 0,
    next: "",
    lastAt: "",
    lastOk: false,
  };
}

export function answerLesson(lesson: Lesson, choice: number, today: string): Lesson {
  const ok = choice === lesson.correct;
  const step = ok ? lesson.step + 1 : 0;
  const gap = ok ? GAPS[step - 1] : GAP_WRONG;
  return { ...lesson, step, next: gap ? addDays(today, gap) : "", lastAt: today, lastOk: ok };
}

export type LessonState = "nova" | "rever" | "espera" | "sabida";

export function lessonState(l: Lesson, today: string): LessonState {
  if (!l.lastAt) return "nova";
  if (!l.next) return "sabida";
  return l.next <= today ? "rever" : "espera";
}

/** O que fazer já: primeiro a que ficou a meio, depois a revisão mais atrasada. */
export function pendingLesson(lessons: Lesson[], today: string): Lesson | null {
  const fresh = lessons.find((l) => lessonState(l, today) === "nova");
  if (fresh) return fresh;
  return (
    lessons
      .filter((l) => lessonState(l, today) === "rever")
      .sort((a, b) => a.next.localeCompare(b.next))[0] ?? null
  );
}

export function coerceContent(raw: unknown): LessonContent | null {
  const r = raw as Partial<LessonContent> | null;
  if (!r || typeof r.title !== "string" || typeof r.idea !== "string" || typeof r.question !== "string") return null;
  const options = Array.isArray(r.options) ? r.options.filter((o): o is string => typeof o === "string") : [];
  if (options.length < 2 || typeof r.correct !== "number" || options[r.correct] === undefined) return null;
  return {
    title: r.title,
    idea: r.idea,
    example: typeof r.example === "string" ? r.example : "",
    question: r.question,
    options,
    correct: r.correct,
    why: typeof r.why === "string" ? r.why : "",
  };
}

export function coerceLessons(raw: unknown): Lesson[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const l = x as Partial<Lesson> | null;
    const content = coerceContent(x);
    if (!l || !content || typeof l.id !== "string" || typeof l.subjectId !== "string") return [];
    return [
      {
        ...content,
        id: l.id,
        subjectId: l.subjectId,
        subjectName: l.subjectName ?? "",
        createdAt: l.createdAt ?? "",
        step: Number(l.step) || 0,
        next: l.next ?? "",
        lastAt: l.lastAt ?? "",
        lastOk: Boolean(l.lastOk),
      },
    ];
  });
}

/** Acima do limite saem primeiro as sabidas mais antigas. A lista vem da mais recente para a mais antiga. */
export function trimLessons(list: Lesson[], keep = KEEP): Lesson[] {
  let extra = list.length - keep;
  if (extra <= 0) return list;
  const known = (l: Lesson) => Boolean(l.lastAt) && !l.next;
  const drop = new Set<string>();
  for (const l of [...[...list].reverse().filter(known), ...[...list].reverse().filter((x) => !known(x))]) {
    if (extra-- <= 0) break;
    drop.add(l.id);
  }
  return list.filter((l) => !drop.has(l.id));
}

export function loadLessons(storage: Storage = localStorage): Lesson[] {
  try {
    return coerceLessons(JSON.parse(storage.getItem(PREF_LESSONS) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveLessons(list: Lesson[], storage: Storage = localStorage) {
  storage.setItem(PREF_LESSONS, JSON.stringify(trimLessons(list)));
  notifyPrefsSaved();
}

/* —— Pedido ao servidor —— */

const API_BASE = (import.meta.env?.VITE_PH_API_URL as string | undefined)?.replace(/\/$/, "") || "";
const API_KEY = (import.meta.env?.VITE_PH_API_KEY as string | undefined) || "";

export async function requestLesson(
  subject: LessonSubject,
  seen: string[],
): Promise<{ ok: true; content: LessonContent } | { ok: false; reason: string }> {
  try {
    const res = await fetch(`${API_BASE}/api/experiencia/licao`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(API_KEY ? { Authorization: `Bearer ${API_KEY}` } : {}),
      },
      credentials: "include",
      body: JSON.stringify({ subject, seen }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; lesson?: unknown };
    if (res.status === 404 || res.status === 405) {
      return { ok: false, reason: "O servidor ainda é a versão antiga. Reinicia-o e tenta outra vez." };
    }
    if (!res.ok) return { ok: false, reason: body.error || `Erro ${res.status}` };
    const content = coerceContent(body.lesson);
    return content ? { ok: true, content } : { ok: false, reason: "A lição veio incompleta. Tenta outra vez." };
  } catch {
    return { ok: false, reason: "Sem ligação ao servidor." };
  }
}
