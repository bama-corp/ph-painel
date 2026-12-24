import { useCallback } from "react";
import { formatBriefMarkdown, experienceBrief } from "../domain/briefing";
import { rememberCadernoRef } from "../domain/cadernoBridge";
import { CHAT_EXPERIENCIA_KEY } from "../domain/chatLog";
import {
  experienciaAssistActionLabel,
  interpretExperienciaChat,
  type ExperienciaAssistAction,
  type ExperienciaAssistProposal,
} from "../domain/experienciaAssist";
import { useExperiencia } from "../domain/experienciaStore";
import { todayIso } from "../domain/money";
import { ModuleAssistenteFab, type ModuleChatMsg } from "../ui/ModuleAssistenteFab";
import { useNow } from "../ui/Briefing";

const WELCOME =
  "Sou o **Auto** da Experiência — skills, prática e marcos. Nunca registo prática nem crio skills sem confirmares.";

const WELCOME_MSG: ModuleChatMsg<ExperienciaAssistAction> = {
  id: "welcome",
  role: "assistant",
  kind: "welcome",
  text: WELCOME,
};

const CHIPS = [
  "Briefing",
  "Skills paradas",
  "Lista skills",
  "Regista 45 min ",
  "Adiciona skill ",
] as const;

export function ExperienciaAssistenteFab() {
  const { state, add, log } = useExperiencia();
  const now = useNow();

  const openBriefing = useCallback(() => {
    const brief = experienceBrief(state, now);
    return formatBriefMarkdown(brief);
  }, [state, now]);

  const interpret = useCallback(
    (text: string, pending: ExperienciaAssistProposal | null) =>
      interpretExperienciaChat(text, state, { pending, today: todayIso(now) }),
    [state, now],
  );

  const apply = useCallback(
    (p: ExperienciaAssistProposal) => {
      const a = p.action;
      if (a.type === "logPractice") {
        log(a.skillId, { minutes: a.minutes, note: a.note });
        rememberCadernoRef({
          kind: "skill",
          id: a.skillId,
          label: a.note?.trim() || `Prática · ${a.minutes ?? "?"} min`,
          href: "/experiencia",
        });
        return { ok: true as const };
      }
      if (a.type === "addSkill") {
        const r = add({ name: a.name, area: a.area });
        if (!r.ok) return { ok: false as const, reason: r.reason };
        rememberCadernoRef({
          kind: "skill",
          id: r.id,
          label: a.name,
          href: "/experiencia",
        });
        return { ok: true as const };
      }
      return { ok: false as const, reason: a.reason || "Acção desconhecida." };
    },
    [add, log],
  );

  return (
    <ModuleAssistenteFab
      chatKey={CHAT_EXPERIENCIA_KEY}
      welcome={WELCOME_MSG}
      chips={CHIPS}
      title="Auto · Experiência"
      subtitle="Skills e prática · tu confirmas"
      markTone="moss"
      fabClassName="assistente-fab-experiencia"
      confirmPrompt="Aplicar na Experiência?"
      composerIdle="Briefing · skills paradas · regista prática…"
      composerPending="sim · não · ou outra frase…"
      actionLabel={experienciaAssistActionLabel}
      interpret={interpret}
      apply={apply}
      openBriefing={openBriefing}
    />
  );
}