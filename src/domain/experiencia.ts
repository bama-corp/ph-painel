/**
 * Módulo Experiência — acompanhamento de skills / competências que estás a aprender.
 * Separado das Hub Skills (atalhos URL) e do AppState financeiro.
 */

export const EXPERIENCIA_KEY = "ph-experiencia-v1";

/** 1 iniciante … 5 avançado */
export type SkillLevel = 1 | 2 | 3 | 4 | 5;

export const SKILL_LEVEL_LABEL: Record<SkillLevel, string> = {
  1: "Iniciante",
  2: "Básico",
  3: "Intermédio",
  4: "Sólido",
  5: "Avançado",
};

export type ExperienceLog = {
  id: string;
  at: string; // ISO date
  minutes: number;
  note: string;
  /** Nível após esta prática (se mudou). */
  levelAfter?: SkillLevel;
};

export type RoadmapSourceKind = "roadmap" | "project" | "guide";

export type ExperienceRoadmapSource = {
  kind: RoadmapSourceKind;
  slug: string;
  title: string;
  url: string;
};

export type ExperienceSkill = {
  id: string;
  name: string;
  /** Ex. tecnologia, negócio, comunicação */
  area: string;
  level: SkillLevel;
  /** Título do marco activo (rumo ao próximo nível). */
  goal: string;
  /** Nível-alvo deste marco (por omissão level+1). */
  goalTargetLevel: SkillLevel | null;
  /** Quando o marco actual foi alcançado (à espera do próximo). */
  goalAchievedAt: string | null;
  /** Fonte opcional do catálogo roadmap.sh */
  roadmapSource: ExperienceRoadmapSource | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  lastPracticedAt: string | null;
  logs: ExperienceLog[];
};

export type MarcoView = {
  title: string;
  fromLevel: SkillLevel;
  toLevel: SkillLevel;
  toLabel: string;
  status: "empty" | "active" | "ready" | "achieved" | "max";
  /** 0–1 se houver plano; null se não houver etapas para medir */
  progressRatio: number | null;
  progressDone: number;
  progressTotal: number;
  hint: string;
};

export function marcoTargetLevel(skill: ExperienceSkill): SkillLevel {
  if (skill.level >= 5) return 5;
  if (skill.goalTargetLevel) {
    const t = clampLevel(skill.goalTargetLevel);
    return t > skill.level ? t : (Math.min(5, skill.level + 1) as SkillLevel);
  }
  return Math.min(5, skill.level + 1) as SkillLevel;
}

export function buildMarcoView(
  skill: ExperienceSkill,
  plan?: { done: number; total: number; complete: boolean } | null,
): MarcoView {
  const fromLevel = skill.level;
  const toLevel = marcoTargetLevel(skill);
  const toLabel = SKILL_LEVEL_LABEL[toLevel];
  const title = skill.goal.trim();
  const progressDone = plan?.done ?? 0;
  const progressTotal = plan?.total ?? 0;
  const progressRatio = progressTotal > 0 ? progressDone / progressTotal : null;

  if (fromLevel >= 5) {
    return {
      title: title || "Nível máximo",
      fromLevel,
      toLevel: 5,
      toLabel: SKILL_LEVEL_LABEL[5],
      status: "max",
      progressRatio: null,
      progressDone: 0,
      progressTotal: 0,
      hint: "Chegaste ao topo desta skill.",
    };
  }

  if (skill.goalAchievedAt) {
    return {
      title: title || "Marco alcançado",
      fromLevel,
      toLevel,
      toLabel,
      status: "achieved",
      progressRatio: 1,
      progressDone: progressTotal || 1,
      progressTotal: progressTotal || 1,
      hint: "Sugere 4 marcos e escolhe o próximo para continuar a subir.",
    };
  }

  if (!title) {
    return {
      title: "",
      fromLevel,
      toLevel,
      toLabel,
      status: "empty",
      progressRatio,
      progressDone,
      progressTotal,
      hint: "Gera 4 opções e escolhe 1 — o marco não é editável.",
    };
  }

  if (progressTotal > 0 && plan?.complete) {
    return {
      title,
      fromLevel,
      toLevel,
      toLabel,
      status: "ready",
      progressRatio: 1,
      progressDone,
      progressTotal,
      hint: "Plano completo — o marco está pronto a ser alcançado (sobe o nível).",
    };
  }

  return {
    title,
    fromLevel,
    toLevel,
    toLabel,
    status: "active",
    progressRatio,
    progressDone,
    progressTotal,
    hint:
      progressTotal > 0
        ? "Conclui as etapas do roadmap para alcançar o marco e subir de nível."
        : "Gera ou usa o roadmap desta skill — o progresso do plano mede o marco.",
  };
}

export type ExperienceState = {
  version: 1;
  skills: ExperienceSkill[];
};

function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nowIso() {
  return new Date().toISOString();
}

/** Dias sem prática a partir dos quais a skill fica «parada». */
export const STALE_PRACTICE_DAYS = 14;

function clampLevel(n: number): SkillLevel {
  const v = Math.round(Number(n) || 1);
  if (v <= 1) return 1;
  if (v >= 5) return 5;
  return v as SkillLevel;
}

function emptyState(): ExperienceState {
  return { version: 1, skills: [] };
}

function normalizeLog(raw: unknown): ExperienceLog | null {
  if (!raw || typeof raw !== "object") return null;
  const l = raw as Record<string, unknown>;
  const note = String(l.note ?? "").trim();
  const at = String(l.at ?? "").trim() || todayIso();
  const minutes = Math.max(0, Math.round(Number(l.minutes) || 0));
  return {
    id: String(l.id ?? "").trim() || uid("log"),
    at,
    minutes,
    note,
    levelAfter: l.levelAfter !== undefined ? clampLevel(Number(l.levelAfter)) : undefined,
  };
}

export function coerceExperienceSkill(raw: unknown): ExperienceSkill | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const name = String(s.name ?? "").trim();
  if (!name) return null;
  const logsRaw = Array.isArray(s.logs) ? s.logs : [];
  const logs = logsRaw.map(normalizeLog).filter((x): x is ExperienceLog => Boolean(x));
  const now = todayIso();
  const updatedAt =
    typeof s.updatedAt === "string" && s.updatedAt
      ? s.updatedAt
      : typeof s.updated_at === "string" && s.updated_at
        ? s.updated_at
        : now;
  const lastRaw = s.lastPracticedAt ?? s.last_practiced_at;
  const goalTargetRaw = s.goalTargetLevel ?? s.goal_target_level;
  const goalAchievedRaw = s.goalAchievedAt ?? s.goal_achieved_at;
  return {
    id: String(s.id ?? "").trim() || uid("xp"),
    name,
    area: String(s.area ?? "geral").trim() || "geral",
    level: clampLevel(Number(s.level) || 1),
    goal: String(s.goal ?? "").trim(),
    goalTargetLevel:
      goalTargetRaw !== undefined && goalTargetRaw !== null && String(goalTargetRaw).trim() !== ""
        ? clampLevel(Number(goalTargetRaw))
        : null,
    goalAchievedAt: goalAchievedRaw ? String(goalAchievedRaw) : null,
    roadmapSource: coerceRoadmapSource(s.roadmapSource ?? s.roadmap_source),
    active: s.active !== false,
    createdAt: String(s.createdAt ?? s.created_at ?? now).trim() || now,
    updatedAt,
    lastPracticedAt: lastRaw ? String(lastRaw) : null,
    logs,
  };
}

function coerceRoadmapSource(raw: unknown): ExperienceRoadmapSource | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const kind = o.kind;
  if (kind !== "roadmap" && kind !== "project" && kind !== "guide") return null;
  const slug = String(o.slug ?? o.id ?? "").trim();
  const title = String(o.title ?? "").trim();
  if (!slug || !title) return null;
  return {
    kind,
    slug,
    title,
    url: String(o.url ?? "").trim(),
  };
}

export function loadExperience(storage: Storage = localStorage): ExperienceState {
  try {
    const raw = storage.getItem(EXPERIENCIA_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return emptyState();
    const obj = parsed as Record<string, unknown>;
    const list = Array.isArray(obj.skills) ? obj.skills : Array.isArray(parsed) ? parsed : [];
    return {
      version: 1,
      skills: list.map(coerceExperienceSkill).filter((x): x is ExperienceSkill => Boolean(x)),
    };
  } catch {
    return emptyState();
  }
}

export function saveExperience(state: ExperienceState, storage: Storage = localStorage): void {
  storage.setItem(EXPERIENCIA_KEY, JSON.stringify({ version: 1, skills: state.skills }));
}

export type AddExperienceSkillDraft = {
  name: string;
  area?: string;
  level?: SkillLevel;
  goal?: string;
  goalTargetLevel?: SkillLevel | null;
  goalAchievedAt?: string | null;
  roadmapSource?: ExperienceRoadmapSource | null;
};

/** Rascunho de skill a partir de um item da Biblioteca PH. */
export function draftSkillFromCatalogItem(item: {
  kind: RoadmapSourceKind;
  id: string;
  title: string;
  url: string;
  description?: string;
}): AddExperienceSkillDraft {
  const title = item.title.trim() || item.id;
  let goal: string;
  if (item.kind === "project") {
    goal = `Concluir o projecto «${title}»`;
  } else if (item.kind === "guide") {
    goal = `Aplicar o guia «${title}» numa prática`;
  } else {
    goal = `Fundações de «${title}»`;
  }
  return {
    name: title,
    area: "tecnologia",
    level: 1,
    goal,
    goalTargetLevel: 2,
    goalAchievedAt: null,
    roadmapSource: {
      kind: item.kind,
      slug: item.id,
      title,
      url: item.url,
    },
  };
}

export function findActiveSkillByCatalogSlug(
  state: ExperienceState,
  slug: string,
): ExperienceSkill | undefined {
  const id = slug.trim();
  if (!id) return undefined;
  return state.skills.find((s) => s.active && s.roadmapSource?.slug === id);
}

export function addExperienceSkill(
  state: ExperienceState,
  draft: AddExperienceSkillDraft,
): { ok: true; state: ExperienceState; id: string } | { ok: false; reason: string } {
  const name = draft.name.trim();
  if (!name) return { ok: false, reason: "Indica o nome da skill." };
  const day = todayIso();
  const now = nowIso();
  const id = uid("xp");
  const level = clampLevel(draft.level ?? 1);
  const skill: ExperienceSkill = {
    id,
    name,
    area: (draft.area ?? "geral").trim() || "geral",
    level,
    goal: (draft.goal ?? "").trim(),
    goalTargetLevel:
      draft.goalTargetLevel !== undefined
        ? draft.goalTargetLevel === null
          ? null
          : clampLevel(draft.goalTargetLevel)
        : level < 5
          ? ((level + 1) as SkillLevel)
          : null,
    goalAchievedAt: draft.goalAchievedAt ?? null,
    roadmapSource: draft.roadmapSource ?? null,
    active: true,
    createdAt: day,
    updatedAt: now,
    lastPracticedAt: null,
    logs: [],
  };
  return { ok: true, id, state: { ...state, skills: [skill, ...state.skills] } };
}

export function updateExperienceSkill(
  state: ExperienceState,
  id: string,
  patch: Partial<Omit<ExperienceSkill, "id" | "createdAt" | "logs">>,
): { ok: true; state: ExperienceState } | { ok: false; reason: string } {
  if (!state.skills.some((s) => s.id === id)) return { ok: false, reason: "Skill inexistente." };
  const now = nowIso();
  return {
    ok: true,
    state: {
      ...state,
      skills: state.skills.map((s) => {
        if (s.id !== id) return s;
        return {
          ...s,
          name: patch.name !== undefined ? patch.name.trim() || s.name : s.name,
          area: patch.area !== undefined ? patch.area.trim() || s.area : s.area,
          level: patch.level !== undefined ? clampLevel(patch.level) : s.level,
          goal: patch.goal !== undefined ? patch.goal.trim() : s.goal,
          goalTargetLevel:
            patch.goalTargetLevel !== undefined
              ? patch.goalTargetLevel === null
                ? null
                : clampLevel(patch.goalTargetLevel)
              : s.goalTargetLevel,
          goalAchievedAt:
            patch.goalAchievedAt !== undefined ? patch.goalAchievedAt : s.goalAchievedAt,
          roadmapSource:
            patch.roadmapSource !== undefined ? patch.roadmapSource : s.roadmapSource,
          active: patch.active !== undefined ? patch.active : s.active,
          lastPracticedAt:
            patch.lastPracticedAt !== undefined ? patch.lastPracticedAt : s.lastPracticedAt,
          updatedAt: now,
        };
      }),
    },
  };
}

/** Define o marco activo (limpa estado «alcançado»). */
export function setSkillMarco(
  state: ExperienceState,
  skillId: string,
  title: string,
  targetLevel?: SkillLevel,
): { ok: true; state: ExperienceState } | { ok: false; reason: string } {
  const skill = state.skills.find((s) => s.id === skillId);
  if (!skill) return { ok: false, reason: "Skill inexistente." };
  const to =
    targetLevel ??
    (skill.level < 5 ? ((skill.level + 1) as SkillLevel) : skill.level);
  return updateExperienceSkill(state, skillId, {
    goal: title.trim(),
    goalTargetLevel: to,
    goalAchievedAt: null,
  });
}

/**
 * Após plano 100%: sobe nível, marca marco alcançado.
 * O utilizador define depois o próximo marco.
 */
export function achieveSkillMarco(
  state: ExperienceState,
  skillId: string,
): {
  ok: true;
  state: ExperienceState;
  leveledUp: boolean;
  fromLevel: SkillLevel;
  toLevel: SkillLevel;
  marcoTitle: string;
} | { ok: false; reason: string } {
  const skill = state.skills.find((s) => s.id === skillId);
  if (!skill) return { ok: false, reason: "Skill inexistente." };
  if (skill.level >= 5) {
    return {
      ok: true,
      state,
      leveledUp: false,
      fromLevel: 5,
      toLevel: 5,
      marcoTitle: skill.goal,
    };
  }
  if (skill.goalAchievedAt) {
    return {
      ok: true,
      state,
      leveledUp: false,
      fromLevel: skill.level,
      toLevel: skill.level,
      marcoTitle: skill.goal,
    };
  }
  const fromLevel = skill.level;
  const toLevel = marcoTargetLevel(skill);
  const marcoTitle = skill.goal.trim() || `Nível ${toLevel}`;
  const logged = logPractice(state, skillId, {
    minutes: 0,
    note: `Marco alcançado: ${marcoTitle}`,
    levelAfter: toLevel,
  });
  if (!logged.ok) return { ok: false, reason: logged.reason };
  const stamped = updateExperienceSkill(logged.state, skillId, {
    goalAchievedAt: nowIso(),
    goalTargetLevel: toLevel < 5 ? ((toLevel + 1) as SkillLevel) : null,
  });
  if (!stamped.ok) return stamped;
  return {
    ok: true,
    state: stamped.state,
    leveledUp: toLevel > fromLevel,
    fromLevel,
    toLevel,
    marcoTitle,
  };
}

/** Arquiva (active=false) — não apaga histórico. */
export function archiveExperienceSkill(
  state: ExperienceState,
  id: string,
): { ok: true; state: ExperienceState } | { ok: false; reason: string } {
  return updateExperienceSkill(state, id, { active: false });
}

/** Reactiva skill arquivada. */
export function restoreExperienceSkill(
  state: ExperienceState,
  id: string,
): { ok: true; state: ExperienceState } | { ok: false; reason: string } {
  return updateExperienceSkill(state, id, { active: true });
}

export function removeExperienceSkill(
  state: ExperienceState,
  id: string,
): { ok: true; state: ExperienceState } | { ok: false; reason: string } {
  if (!state.skills.some((s) => s.id === id)) return { ok: false, reason: "Skill inexistente." };
  return { ok: true, state: { ...state, skills: state.skills.filter((s) => s.id !== id) } };
}

/** Regista uma prática e actualiza lastPracticedAt (+ nível opcional). */
export function logPractice(
  state: ExperienceState,
  skillId: string,
  draft: { minutes?: number; note?: string; levelAfter?: SkillLevel; at?: string },
): { ok: true; state: ExperienceState } | { ok: false; reason: string } {
  const skill = state.skills.find((s) => s.id === skillId);
  if (!skill) return { ok: false, reason: "Skill inexistente." };
  const at = (draft.at ?? todayIso()).trim() || todayIso();
  const note = (draft.note ?? "").trim() || "Prática";
  const minutes = Math.max(0, Math.round(Number(draft.minutes) || 0));
  const levelAfter = draft.levelAfter !== undefined ? clampLevel(draft.levelAfter) : undefined;
  const log: ExperienceLog = {
    id: uid("log"),
    at,
    minutes,
    note,
    levelAfter,
  };
  const now = nowIso();
  return {
    ok: true,
    state: {
      ...state,
      skills: state.skills.map((s) => {
        if (s.id !== skillId) return s;
        return {
          ...s,
          level: levelAfter ?? s.level,
          lastPracticedAt: at,
          updatedAt: now,
          logs: [log, ...s.logs].slice(0, 100),
        };
      }),
    },
  };
}

/** Quando uma tarefa ligada a skill passa a «feita». */
export function applyTaskDoneToExperience(
  state: ExperienceState,
  task: { skillId: string; title: string; timeboxMin?: number },
): { ok: true; state: ExperienceState } | { ok: false; reason: string } {
  const skillId = (task.skillId || "").trim();
  if (!skillId) return { ok: false, reason: "Sem skill ligada." };
  return logPractice(state, skillId, {
    minutes: Math.max(0, Math.round(Number(task.timeboxMin) || 0)),
    note: `Tarefa concluída: ${task.title.trim() || "prática"}`,
  });
}

export function practiceMinutesTotal(skill: ExperienceSkill): number {
  return skill.logs.reduce((sum, l) => sum + (l.minutes || 0), 0);
}

export function activeSkills(state: ExperienceState): ExperienceSkill[] {
  return state.skills.filter((s) => s.active);
}

export function archivedSkills(state: ExperienceState): ExperienceSkill[] {
  return state.skills.filter((s) => !s.active);
}

function parseDayMs(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd.trim());
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Dias desde última prática (ou criação). */
export function daysSincePractice(skill: ExperienceSkill, today = todayIso()): number {
  const ref = skill.lastPracticedAt || skill.createdAt;
  const a = parseDayMs(ref);
  const b = parseDayMs(today);
  if (a === null || b === null) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

export function isStaleSkill(
  skill: ExperienceSkill,
  days = STALE_PRACTICE_DAYS,
  today = todayIso(),
): boolean {
  if (!skill.active) return false;
  return daysSincePractice(skill, today) >= days;
}

export function mergeExperienceSkills(
  local: ExperienceSkill[],
  remote: ExperienceSkill[],
): ExperienceSkill[] {
  const map = new Map<string, ExperienceSkill>();
  for (const s of remote) map.set(s.id, s);
  for (const s of local) {
    const cur = map.get(s.id);
    if (!cur || s.updatedAt >= cur.updatedAt) map.set(s.id, s);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "pt"));
}
