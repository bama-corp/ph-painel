import { useCallback, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { formatBriefMarkdown, projectsBrief } from "../domain/briefing";
import { rememberCadernoRef } from "../domain/cadernoBridge";
import { CHAT_PROJECTS_KEY } from "../domain/chatLog";
import { entityFromProjectsPath, isProjectsNavSegment } from "../domain/projects";
import {
  interpretProjectsChat,
  projectsAssistActionLabel,
  type ProjectsAssistAction,
  type ProjectsAssistProposal,
} from "../domain/projectsAssist";
import { useProjects } from "../domain/projectsStore";
import { useStore } from "../domain/store";
import { useTasks } from "../domain/tasksStore";
import { ModuleAssistenteFab, type ModuleChatMsg } from "../ui/ModuleAssistenteFab";

const WELCOME =
  "Sou o **Auto** de Projectos — prioridades, atrasos e próximos passos. Nunca crio nem fecho projectos sem confirmares.";

const WELCOME_MSG: ModuleChatMsg<ProjectsAssistAction> = {
  id: "welcome",
  role: "assistant",
  kind: "welcome",
  text: WELCOME,
};

const CHIPS = [
  "Briefing",
  "Projectos em atraso",
  "Próximo passo",
  "Lista activos",
  "Adiciona projecto ",
] as const;

export function ProjectosAssistenteFab() {
  const { pathname } = useLocation();
  const { projects, add, update } = useProjects();
  const { tasks } = useTasks();
  const { state } = useStore();
  const hidden = state.hiddenCompanyIds ?? [];
  const entityHint = useMemo(() => {
    const seg = pathname.replace(/^\/projectos\/?/, "").split("/")[0];
    if (seg && !isProjectsNavSegment(seg, state)) {
      const p = projects.find((x) => x.id === seg);
      if (p) return p.entityId;
    }
    if (!seg || isProjectsNavSegment(seg, state)) return "all" as const;
    const e = entityFromProjectsPath(seg, state);
    if (e && e !== "all" && hidden.includes(e)) return "all" as const;
    return e ?? ("all" as const);
  }, [pathname, projects, state, hidden]);

  const openBriefing = useCallback(() => {
    const brief = projectsBrief(projects, tasks, entityHint);
    return formatBriefMarkdown(brief);
  }, [projects, tasks, entityHint]);

  const interpret = useCallback(
    (text: string, pending: ProjectsAssistProposal | null) =>
      interpretProjectsChat(text, projects, tasks, { entityHint, pending }),
    [projects, tasks, entityHint],
  );

  const apply = useCallback(
    (p: ProjectsAssistProposal) => {
      const a = p.action;
      if (a.type === "add") {
        const r = add({
          name: a.name,
          entityId: a.entityId,
          status: "activo",
          due: a.due,
        });
        if (!r.ok) return { ok: false as const, reason: r.reason };
        rememberCadernoRef({
          kind: "project",
          id: r.id,
          label: a.name,
          href: `/projectos/${encodeURIComponent(r.id)}`,
        });
        return { ok: true as const };
      }
      if (a.type === "setStatus") {
        return update(a.id, { status: a.status });
      }
      return { ok: false as const, reason: a.reason || "Acção desconhecida." };
    },
    [add, update],
  );

  return (
    <ModuleAssistenteFab
      chatKey={CHAT_PROJECTS_KEY}
      welcome={WELCOME_MSG}
      chips={CHIPS}
      title="Auto · Projectos"
      subtitle="Regras ao vivo · tu confirmas"
      markTone="copper"
      fabClassName="assistente-fab-projectos"
      confirmPrompt="Aplicar nos projectos?"
      composerIdle="Briefing · atrasos · adiciona projecto…"
      composerPending="sim · não · ou outra frase…"
      actionLabel={projectsAssistActionLabel}
      interpret={interpret}
      apply={apply}
      openBriefing={openBriefing}
    />
  );
}