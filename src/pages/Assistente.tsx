import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { fetchAssistLlmStatus, interpretAssistant } from "../domain/assistLlm";
import { rememberCadernoRef } from "../domain/cadernoBridge";
import { CHAT_FINANCE_KEY, loadChat, saveChat } from "../domain/chatLog";
import {
  proposalKindLabel,
  type ClarifyOption,
  type ReportProposal,
} from "../domain/dailyReport";
import { kz, todayIso } from "../domain/money";
import { useStore } from "../domain/store";
import { AssistRichText } from "../ui/AssistRichText";
import { AutoIcon } from "../ui/AutoIcon";
import { DateField } from "../ui/DateField";
import { Mark } from "../ui/Page";
import { useAssistantSheet } from "../ui/useAssistantSheet";

type MsgKind = "welcome" | "info" | "proposal" | "clarify" | "status" | "user";

type ChatMsg = {
  id: string;
  role: "user" | "assistant";
  kind: MsgKind;
  text: string;
  title?: string;
  body?: string;
  footer?: string;
  proposal?: ReportProposal;
  clarifyOptions?: ClarifyOption[];
  status?: "pending" | "done" | "skipped" | "failed" | "clarify";
  failReason?: string;
};

const WELCOME =
  "Sou o **Auto** — monitorizo saúde financeira, variações e riscos com dados ao vivo do ledger. Distingo factos, hipóteses e recomendações. Nunca pago, cobro ou lanço sem a tua confirmação. Experimenta: briefing, caixa 30/60/90, inadimplência, orçado vs realizado.";

const WELCOME_MSG: ChatMsg = { id: "welcome", role: "assistant", kind: "welcome", text: WELCOME };

const CHIPS = [
  "Briefing executivo",
  "Caixa 30/60/90",
  "Porque a margem caiu",
  "Inadimplência",
  "Orçado vs realizado",
  "Simular reduzir 10% despesas",
  "O que pagar esta semana",
  "Alertas de risco",
] as const;

function uid() {
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Parte respostas em título · corpo · rodapé. Markdown estruturado fica todo no body. */
function parseInfoText(text: string): Pick<ChatMsg, "title" | "body" | "footer" | "text"> {
  const parts = text.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return { text };

  const rich =
    /^##\s/m.test(text) ||
    /^\|\s*.+\|/m.test(text) ||
    /```bars/.test(text) ||
    /\*\*[^*]+\*\*/.test(text);

  const last = parts[parts.length - 1]!;
  const footer = last.startsWith("—") && parts.length >= 2 ? last : undefined;
  const core = footer ? parts.slice(0, -1) : parts;

  // Briefing / tabelas / negrito: não meter markdown no título (senão aparece cru).
  if (rich) {
    return {
      text,
      body: core.join("\n\n") || text,
      footer,
    };
  }

  if (footer && core.length >= 1) {
    const title = core[0];
    const body = core.slice(1).join("\n\n") || undefined;
    return { text, title, body, footer };
  }
  if (parts.length >= 2) {
    return { text, title: parts[0], body: parts.slice(1).join("\n\n") };
  }
  return { text, body: text };
}

function infoReply(text: string): ChatMsg {
  return {
    id: uid(),
    role: "assistant",
    kind: "info",
    ...parseInfoText(text),
  };
}

function statusReply(text: string): ChatMsg {
  return { id: uid(), role: "assistant", kind: "status", text };
}

function proposalReply(p: ReportProposal, preface?: string): ChatMsg {
  if (p.action.type === "unknown") {
    return {
      id: uid(),
      role: "assistant",
      kind: "info",
      text: `${p.summary}.\n${p.detail}`,
      title: p.summary,
      body: p.detail,
    };
  }
  return {
    id: uid(),
    role: "assistant",
    kind: "proposal",
    text: preface ? `${preface}\n${p.summary}\n${p.detail}` : `${p.summary}\n${p.detail}`,
    title: preface,
    proposal: p,
    status: "pending",
  };
}

function clarifyReply(text: string, options: ClarifyOption[]): ChatMsg {
  return {
    id: uid(),
    role: "assistant",
    kind: "clarify",
    text,
    clarifyOptions: options,
    status: "clarify",
  };
}

function BodyLines({ text }: { text: string }) {
  return <AssistRichText text={text} />;
}

function ChipRow({ onPick, disabled }: { onPick: (t: string) => void; disabled?: boolean }) {
  return (
    <div className="assistente-chips">
      {CHIPS.map((c) => (
        <button
          key={c}
          type="button"
          disabled={disabled}
          className="assistente-chip"
          onClick={() => onPick(c)}
        >
          {c}
        </button>
      ))}
    </div>
  );
}

export function AssistenteFab() {
  const { state, addMovement, payParty, collectParty, addNote } = useStore();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(todayIso);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState<ChatMsg[]>(() => loadChat(CHAT_FINANCE_KEY, WELCOME_MSG));
  /** `null` = ainda não se sabe se o servidor tem IA ligada. */
  const [ai, setAi] = useState<boolean | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useAssistantSheet(wrapRef, open);

  useEffect(() => saveChat(CHAT_FINANCE_KEY, msgs), [msgs]);

  useEffect(() => {
    if (open) void fetchAssistLlmStatus().then(setAi);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Só a lista rola; scrollIntoView também empurrava a página no telemóvel.
    const list = bottomRef.current?.parentElement;
    list?.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }, [msgs, open]);

  useEffect(() => {
    if (!open) return;
    // No telemóvel o teclado a abrir logo cobre o sheet; no desktop focamos.
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 640px)").matches) {
      inputRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  function pendingMsg(list: ChatMsg[] = msgs) {
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i]!;
      if (m.status === "pending" && m.proposal) return m;
    }
    return null;
  }

  function clearPending(list: ChatMsg[], note = "(substituído)") {
    return list.map((m) =>
      m.status === "pending" || m.status === "clarify"
        ? {
            ...m,
            kind: "status" as const,
            status: "skipped" as const,
            text:
              m.status === "pending"
                ? `${m.proposal?.summary ?? m.text}\n\n${note}`
                : `${m.text}\n\n${note}`,
            title: undefined,
            body: undefined,
            proposal: undefined,
            clarifyOptions: undefined,
          }
        : m,
    );
  }

  async function send(text: string) {
    const line = text.trim();
    if (!line || busy) return;
    const userMsg: ChatMsg = { id: uid(), role: "user", kind: "user", text: line };
    const pend = pendingMsg();
    setMsgs((m) => [...m, userMsg]);
    setInput("");
    setBusy(true);
    try {
      const turn = await interpretAssistant(line, state, at, pend?.proposal ?? null);

      if (turn.type === "confirm" && pend?.proposal) {
        applyProposal(pend.id, pend.proposal);
        return;
      }

      if (turn.type === "skip" && pend) {
        setMsgs((list) => [
          ...list.map((m) =>
            m.id === pend.id
              ? {
                  ...m,
                  kind: "status" as const,
                  status: "skipped" as const,
                  text: "Ok, ignorei.",
                  proposal: undefined,
                  clarifyOptions: undefined,
                }
              : m,
          ),
          statusReply("Descartado. Diz outra coisa do dia quando quiseres."),
        ]);
        return;
      }

      if (turn.type === "revise" && pend) {
        setMsgs((list) => [
          ...list.map((m) =>
            m.id === pend.id
              ? {
                  ...m,
                  kind: "status" as const,
                  status: "skipped" as const,
                  text: `Actualizado (${turn.tip}).`,
                  proposal: undefined,
                }
              : m,
          ),
          proposalReply(turn.proposal, `Actualizei (${turn.tip}):`),
        ]);
        return;
      }

      if (turn.type === "orphan_fix") {
        setMsgs((m) => [...m, infoReply(turn.text)]);
        return;
      }

      if (turn.type === "info") {
        setMsgs((m) => [...m, infoReply(turn.text)]);
        return;
      }

      if (turn.type === "clarify") {
        setMsgs((list) => [...clearPending(list), clarifyReply(turn.text, turn.options)]);
        return;
      }

      const proposal = turn.type === "fresh" ? turn.proposal : null;
      if (!proposal) return;

      setMsgs((list) => [...clearPending(list), proposalReply(proposal)]);
    } finally {
      setBusy(false);
    }
  }

  function pickClarify(msgId: string, option: ClarifyOption) {
    setMsgs((list) => [
      ...list.map((m) =>
        m.id === msgId
          ? {
              ...m,
              kind: "status" as const,
              status: "skipped" as const,
              text: `Escolheste: ${option.label}`,
              clarifyOptions: undefined,
            }
          : m,
      ),
      proposalReply(option.proposal, `Ok — ${option.label}:`),
    ]);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    send(input);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  }

  function applyProposal(msgId: string, p: ReportProposal) {
    const r = applyOne(p);
    if (!r.ok) {
      setMsgs((list) => [
        ...list.map((m) =>
          m.id === msgId
            ? {
                ...m,
                status: "pending" as const,
                failReason: r.reason,
                text: `Não deu.\n${r.reason}`,
                proposal: p,
              }
            : m,
        ),
      ]);
      return;
    }
    setMsgs((list) => [
      ...list.map((m) =>
        m.id === msgId
          ? {
              ...m,
              kind: "status" as const,
              status: "done" as const,
              text: `Gravado.\n${p.summary}\n${p.detail}`,
              title: "Gravado",
              body: `${p.summary}\n${p.detail}`,
              proposal: undefined,
              failReason: undefined,
            }
          : m,
      ),
      statusReply("Feito. Mais alguma coisa?"),
    ]);
  }

  function skipProposal(msgId: string) {
    setMsgs((list) =>
      list.map((m) =>
        m.id === msgId
          ? {
              ...m,
              kind: "status" as const,
              status: "skipped",
              text: "Ok, ignorei. Diz de outra forma se quiseres.",
              proposal: undefined,
              clarifyOptions: undefined,
            }
          : m,
      ),
    );
  }

  function applyOne(p: ReportProposal): { ok: true } | { ok: false; reason: string } {
    const a = p.action;
    if (a.type === "movement") {
      const r = addMovement(a.draft);
      if (!r.ok) return { ok: false, reason: r.reason };
      const label = r.movement.note?.trim() || `${r.movement.kind} · ${kz(r.movement.amount)}`;
      rememberCadernoRef({
        kind: "movement",
        id: r.movement.id,
        label,
        href: `/movimentos?id=${encodeURIComponent(r.movement.id)}`,
      });
      return { ok: true };
    }
    if (a.type === "payParty") {
      const r = payParty({
        partyId: a.partyId,
        accountId: a.accountId,
        amount: a.amount,
        at: a.at,
        note: a.note,
      });
      if (!r.ok) return { ok: false, reason: r.reason };
      rememberCadernoRef({
        kind: "movement",
        id: r.movement.id,
        label: a.note?.trim() || `Pagamento · ${kz(a.amount)}`,
        href: `/movimentos?id=${encodeURIComponent(r.movement.id)}`,
      });
      return { ok: true };
    }
    if (a.type === "collectParty") {
      const r = collectParty({
        partyId: a.partyId,
        accountId: a.accountId,
        amount: a.amount,
        at: a.at,
        note: a.note,
      });
      if (!r.ok) return { ok: false, reason: r.reason };
      rememberCadernoRef({
        kind: "movement",
        id: r.movement.id,
        label: a.note?.trim() || `Cobrança · ${kz(a.amount)}`,
        href: `/movimentos?id=${encodeURIComponent(r.movement.id)}`,
      });
      return { ok: true };
    }
    if (a.type === "addNote") {
      addNote({
        at: a.at,
        title: a.title,
        body: a.body,
        module: "geral",
        topicId: "glossario",
        refs: [{ kind: "glossary", id: a.title, label: a.title, href: "/caderno" }],
      });
      return { ok: true };
    }
    return { ok: false, reason: "Acção desconhecida." };
  }

  const pending = msgs.some((m) => m.status === "pending" || m.status === "clarify");
  const onlyWelcome = msgs.length === 1 && msgs[0]?.kind === "welcome";

  return (
    <div
      ref={wrapRef}
      className={`assistente-fab-wrap pointer-events-none fixed z-40 flex flex-col items-end gap-3 ${
        open ? "is-open" : ""
      }`}
    >
      {open ? (
        <>
          <button
            type="button"
            className="assistente-backdrop"
            aria-label="Fechar Auto"
            onClick={() => setOpen(false)}
          />
          <div
            className="assistente-panel pointer-events-auto flex flex-col border border-ink/15 shadow-[0_12px_40px_rgb(var(--ink)/0.12)]"
            style={{ background: "rgb(var(--paper))" }}
            role="dialog"
            aria-modal="true"
            aria-label="Auto"
          >
            <header className="flex shrink-0 items-center gap-3 border-b border-ink/10 px-4 py-3 sm:px-5">
              <span className={pending ? "text-copper" : "text-pine"}>
                <AutoIcon className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="font-display text-[1.1rem] font-semibold tracking-tight text-ink sm:text-[1.05rem]">
                    Auto · Finanças
                  </p>
                  <label className="flex items-center gap-2 text-[0.8rem] text-ink/65">
                    <span className="">Data</span>
                    <DateField inline value={at} onChange={setAt} className="min-w-[7.5rem]" />
                  </label>
                </div>
                <p className="flex flex-wrap items-center gap-x-3 text-[0.8rem] text-ink/65">
                  {ai === null ? null : (
                    <span>{ai ? "Com IA quando as regras não chegam" : "Sem IA: responde só por regras"}</span>
                  )}
                  {onlyWelcome ? null : (
                    <button
                      type="button"
                      className="underline underline-offset-4 hover:text-ink"
                      onClick={() => setMsgs([WELCOME_MSG])}
                    >
                      Limpar conversa
                    </button>
                  )}
                </p>
              </div>
              <button
                type="button"
                className="flex h-10 w-10 shrink-0 items-center justify-center text-ink/65 transition-colors hover:text-ink sm:h-auto sm:w-auto"
                aria-label="Fechar"
                onClick={() => setOpen(false)}
              >
                ✕
              </button>
            </header>

            <div
              className="scroll-panel min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5"
              aria-live="polite"
              aria-relevant="additions"
            >
              {msgs.map((m) => (
                <MessageBubble
                  key={m.id}
                  msg={m}
                  onConfirm={() => m.proposal && applyProposal(m.id, m.proposal)}
                  onSkip={() => skipProposal(m.id)}
                  onClarify={(opt) => pickClarify(m.id, opt)}
                />
              ))}
              {onlyWelcome ? (
                <div className="pt-1">
                  <p className="mb-2 text-[0.8rem] text-ink/65">
                    Atalhos
                  </p>
                  <ChipRow onPick={send} disabled={pending || busy} />
                </div>
              ) : null}
              <div ref={bottomRef} />
            </div>

            <div className="shrink-0 border-t border-ink/10 px-3 py-3 sm:px-4">
              {!onlyWelcome ? (
                <div className="mb-2.5">
                  <ChipRow onPick={send} disabled={pending || busy} />
                </div>
              ) : null}
              <form className="flex gap-2" onSubmit={onSubmit}>
                <input
                  ref={inputRef}
                  className="assistente-composer-input"
                  placeholder={
                    busy
                      ? "A interpretar…"
                      : pending
                        ? "na caixa · foi 25000 · sim…"
                        : "Emprestei 2000kz… ou um conceito"
                  }
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={onKeyDown}
                  enterKeyHint="send"
                  autoComplete="off"
                  autoCorrect="off"
                  disabled={busy}
                />
                <button
                  type="submit"
                  className="btn-solid shrink-0 px-4 py-2.5 text-base sm:px-3 sm:py-2 sm:text-sm"
                  disabled={!input.trim() || busy}
                >
                  →
                </button>
              </form>
            </div>
          </div>
        </>
      ) : null}

      <button
        type="button"
        className={`pointer-events-auto flex h-14 w-14 items-center justify-center border border-ink/20 text-ink transition-colors hover:border-ink hover:bg-wash sm:h-12 sm:w-12 ${
          open ? "hidden sm:flex" : ""
        } ${pending ? "now-live" : ""}`}
        style={{ background: "rgb(var(--paper))" }}
        aria-label={open ? "Fechar Auto" : "Abrir Auto"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? (
          <span className="text-lg leading-none">✕</span>
        ) : (
          <span className={`relative flex items-center justify-center ${pending ? "text-copper" : "text-ink"}`}>
            <AutoIcon className="h-6 w-6 sm:h-5 sm:w-5" />
            {pending ? (
              <span
                className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full sm:h-2 sm:w-2"
                style={{ background: "rgb(var(--copper))" }}
                aria-hidden
              />
            ) : null}
          </span>
        )}
      </button>
    </div>
  );
}

function MessageBubble({
  msg,
  onConfirm,
  onSkip,
  onClarify,
}: {
  msg: ChatMsg;
  onConfirm: () => void;
  onSkip: () => void;
  onClarify: (opt: ClarifyOption) => void;
}) {
  if (msg.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[88%] border border-ink/12 bg-wash/80 px-3 py-2 text-[0.8rem] leading-relaxed text-ink">
          <p className="whitespace-pre-wrap">{msg.text}</p>
        </div>
      </div>
    );
  }

  const markTone =
    msg.status === "done"
      ? "pine"
      : msg.status === "failed"
        ? "rust"
        : msg.status === "pending" || msg.status === "clarify"
          ? "copper"
          : "soft";

  const label =
    msg.kind === "proposal" && msg.status === "pending" && msg.proposal
      ? proposalKindLabel(msg.proposal)
      : msg.kind === "clarify"
        ? "Clarificar"
        : "Auto";

  if (msg.kind === "proposal" && msg.proposal && msg.status === "pending") {
    return (
      <div className="flex justify-start">
        <div className="w-full max-w-[98%] border border-ink/15 px-3.5 py-3">
          <p className="eyebrow mb-2 flex items-center gap-1.5 text-[0.74rem]">
            <Mark tone="copper" />
            {label}
          </p>
          {msg.title ? (
            <p className="mb-2 text-[0.84rem] leading-snug text-ink/70">{msg.title}</p>
          ) : null}
          <p className="font-display text-[1rem] font-semibold tracking-tight text-ink">
            {msg.proposal.summary}
          </p>
          <p className="mt-1.5 text-[0.86rem] leading-relaxed text-ink/75 whitespace-pre-wrap">
            {msg.proposal.detail}
          </p>
          {msg.failReason ? (
            <p className="mt-2 text-[0.82rem] leading-snug text-rust">{msg.failReason}</p>
          ) : null}
          <p className="mt-3 text-[0.82rem] text-ink/65">Gravo no ledger?</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button type="button" className="btn-solid min-h-11 flex-1 py-2.5 text-sm sm:min-h-0 sm:flex-none sm:py-1.5 sm:text-xs" onClick={onConfirm}>
              Confirmar
            </button>
            <button type="button" className="btn-ghost min-h-11 flex-1 py-2.5 text-sm sm:min-h-0 sm:flex-none sm:py-1.5 sm:text-xs" onClick={onSkip}>
              Ignorar
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (msg.kind === "clarify" && msg.clarifyOptions && msg.status === "clarify") {
    return (
      <div className="flex justify-start">
        <div className="w-full max-w-[98%] border border-ink/15 px-3.5 py-3">
          <p className="eyebrow mb-2 flex items-center gap-1.5 text-[0.74rem]">
            <Mark tone="copper" />
            Clarificar
          </p>
          <AssistRichText text={msg.text} />
          <div className="mt-3 flex flex-wrap gap-2">
            {msg.clarifyOptions.map((opt) => (
              <button
                key={opt.label}
                type="button"
                className="btn-ghost min-h-11 py-2.5 text-sm sm:min-h-0 sm:py-1.5 sm:text-xs"
                onClick={() => onClarify(opt)}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              className="btn-ghost min-h-11 py-2.5 text-sm text-ink/70 sm:min-h-0 sm:py-1.5 sm:text-xs"
              onClick={onSkip}
            >
              Ignorar
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (msg.kind === "info" || (msg.title && msg.body)) {
    return (
      <div className="flex justify-start">
        <div className="max-w-[98%]">
          <p className="eyebrow mb-2 flex items-center gap-1.5 text-[0.74rem]">
            <Mark tone={markTone} />
            {label}
          </p>
          {msg.title ? (
            <p className="font-display text-[1.05rem] font-semibold tracking-tight text-ink">
              {msg.title}
            </p>
          ) : null}
          {msg.body ? (
            <div className={msg.title ? "mt-2.5" : undefined}>
              <BodyLines text={msg.body} />
            </div>
          ) : (
            <BodyLines text={msg.text} />
          )}
          {msg.footer ? (
            <p className="mt-3 text-[0.8rem] text-ink/65">
              {msg.footer.replace(/^—\s*/, "")}
            </p>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="max-w-[95%]">
        <p className="eyebrow mb-1.5 flex items-center gap-1.5 text-[0.74rem]">
          <Mark tone={markTone} />
          {label}
        </p>
        <AssistRichText text={msg.text} />
      </div>
    </div>
  );
}
