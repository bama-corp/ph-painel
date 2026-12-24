/**
 * Assistente da Experiência — skills, prática e marcos (regras PT).
 */
import {
  activeSkills,
  archivedSkills,
  daysSincePractice,
  isStaleSkill,
  STALE_PRACTICE_DAYS,
  type ExperienceSkill,
  type ExperienceState,
} from "./experiencia";
import { experienceBrief, formatBriefMarkdown } from "./briefing";
import {
  assistUid,
  fold,
  isConfirm,
  isSkip,
  type AssistChatTurn,
  type AssistProposal,
} from "./assistCommon";

export type ExperienciaAssistAction =
  | { type: "logPractice"; skillId: string; skillName: string; minutes: number; note: string }
  | { type: "addSkill"; name: string; area: string }
  | { type: "unknown"; reason: string };

export type ExperienciaAssistProposal = AssistProposal<ExperienciaAssistAction>;
export type ExperienciaChatTurn = AssistChatTurn<ExperienciaAssistAction>;

function proposal(p: Omit<ExperienciaAssistProposal, "id">): ExperienciaAssistProposal {
  return { ...p, id: assistUid("xa") };
}

function findSkill(q: string, skills: ExperienceSkill[]): ExperienceSkill | null {
  const f = fold(q);
  if (!f) return null;
  return (
    skills.find((s) => fold(s.name) === f) ??
    skills.find((s) => fold(s.name).includes(f) || f.includes(fold(s.name))) ??
    null
  );
}

function staleList(state: ExperienceState): string {
  const stale = activeSkills(state).filter((s) => isStaleSkill(s));
  if (stale.length === 0) {
    return `Nenhuma skill parada (limiar ${STALE_PRACTICE_DAYS} dias).`;
  }
  return stale
    .slice(0, 8)
    .map((s) => `· **${s.name}** — ${daysSincePractice(s)}d sem prática`)
    .join("\n");
}

export function experienciaAssistActionLabel(a: ExperienciaAssistAction): string {
  switch (a.type) {
    case "logPractice":
      return "Registar prática";
    case "addSkill":
      return "Nova skill";
    default:
      return "—";
  }
}

export function interpretExperienciaChat(
  text: string,
  state: ExperienceState,
  opts: { pending?: ExperienciaAssistProposal | null; today?: string } = {},
): ExperienciaChatTurn {
  const trimmed = text.trim();
  const f = fold(trimmed);
  const now = opts.today ? new Date(`${opts.today}T12:00:00`) : new Date();

  if (opts.pending) {
    if (isConfirm(trimmed)) return { type: "confirm" };
    if (isSkip(trimmed)) return { type: "skip" };
  }

  if (/\b(briefing|situacao|situação|como estou|resumo)\b/.test(f)) {
    const brief = experienceBrief(state, now);
    return { type: "info", text: formatBriefMarkdown(brief) };
  }

  if (/\b(parad|stale|sem pratic)\b/.test(f)) {
    return { type: "info", text: `## Skills paradas\n\n${staleList(state)}` };
  }

  if (/\b(arquivad|arquivo)\b/.test(f)) {
    const n = archivedSkills(state).length;
    return {
      type: "info",
      text:
        n === 0
          ? "Nada no arquivo de skills."
          : `## Arquivo\n\n${archivedSkills(state)
              .slice(0, 6)
              .map((s) => `· ${s.name}`)
              .join("\n")}`,
    };
  }

  if (/\b(lista|skills|activas)\b/.test(f)) {
    const list = activeSkills(state);
    if (list.length === 0) return { type: "info", text: "Ainda sem skills activas." };
    return {
      type: "info",
      text: `## Skills activas\n\n${list
        .slice(0, 10)
        .map((s) => `· **${s.name}** — nível ${s.level} · ${s.area}`)
        .join("\n")}`,
    };
  }

  if (/\b(regista|registar|pratica|praticar)\b/.test(f)) {
    const minMatch = trimmed.match(/(\d+)\s*(min|minutos?)/i);
    const minutes = minMatch ? Number(minMatch[1]) : 45;
    let q = trimmed
      .replace(/\b(regista|registar|pratica|praticar|minutos?|min)\b/gi, " ")
      .replace(/\d+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const skill = findSkill(q, activeSkills(state));
    if (!skill) {
      return {
        type: "unknown",
        text: "Diz qual a skill. Ex.: «regista 30 min TypeScript».",
      };
    }
    const note = "Prática (assistente)";
    return {
      type: "fresh",
      proposal: proposal({
        summary: `${minutes} min em «${skill.name}»`,
        detail: note,
        confidence: "high",
        action: {
          type: "logPractice",
          skillId: skill.id,
          skillName: skill.name,
          minutes,
          note,
        },
      }),
    };
  }

  if (/\b(adiciona|cria|nova)\b/.test(f) && /\bskill\b/.test(f)) {
    let name = trimmed
      .replace(/\b(adiciona|adicionar|cria|criar|nova|skill)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    name = name.replace(/^[:=-]\s*/, "").trim();
    if (name.length < 2) {
      return { type: "unknown", text: "Ex.: «adiciona skill Copywriting»." };
    }
    return {
      type: "fresh",
      proposal: proposal({
        summary: `Criar skill «${name}»`,
        detail: "Área geral · nível 1",
        confidence: "high",
        action: { type: "addSkill", name, area: "geral" },
      }),
    };
  }

  return {
    type: "unknown",
    text:
      "Tenta: «briefing», «skills paradas», «lista skills», «regista 45 min …», «adiciona skill …».",
  };
}