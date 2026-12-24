import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { loadChat, saveChat } from "../domain/chatLog";
import type { AssistClarifyOption, AssistProposal } from "../domain/assistCommon";
import { AssistRichText } from "./AssistRichText";
import { Mark, type MarkTone } from "./Page";
import { useAssistantSheet } from "./useAssistantSheet";

type MsgKind = "welcome" | "info" | "proposal" | "clarify" | "status" | "user";

export type ModuleChatMsg<Action> = {
  id: string;
  role: "user" | "assistant";
  kind: MsgKind;
  text: string;
  title?: string;
  body?: string;
  proposal?: AssistProposal<Action>;
  clarifyOptions?: AssistClarifyOption<Action>[];
  status?: "pending" | "done" | "skipped" | "failed" | "clarify";
  failReason?: string;
};

function uid() {
  return `mod-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function infoReply<Action>(text: string): ModuleChatMsg<Action> {
  if (text.includes("## ")) {
    return { id: uid(), role: "assistant", kind: "info", text, body: text };
  }
  const parts = text.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return {
      id: uid(),
      role: "assistant",
      kind: "info",
      text,
      title: parts[0],
      body: parts.slice(1).join("\n\n"),
    };
  }
  return { id: uid(), role: "assistant", kind: "info", text, body: text };
}

function statusReply<Action>(text: string): ModuleChatMsg<Action> {
  return { id: uid(), role: "assistant", kind: "status", text };
}

function proposalReply<Action>(
  p: AssistProposal<Action>,
  preface?: string,
): ModuleChatMsg<Action> {
  if ((p.action as { type: string }).type === "unknown") {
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

function clarifyReply<Action>(
  text: string,
  options: AssistClarifyOption<Action>[],
): ModuleChatMsg<Action> {
  return {
    id: uid(),
    role: "assistant",
    kind: "clarify",
    text,
    clarifyOptions: options,
    status: "clarify",
  };
}

type Turn<Action> =
  | { type: "info"; text: string }
  | { type: "fresh"; proposal: AssistProposal<Action> }
  | { type: "clarify"; text: string; options: AssistClarifyOption<Action>[] }
  | { type: "confirm" }
  | { type: "skip" }
  | { type: "unknown"; text: string };

export type ModuleAssistenteFabProps<Action extends { type: string }> = {
  chatKey: string;
  welcome: ModuleChatMsg<Action>;
  chips: readonly string[];
  title: string;
  subtitle: string;
  markTone?: MarkTone;
  fabClassName?: string;
  confirmPrompt?: string;
  composerIdle: string;
  composerPending: string;
  actionLabel: (action: Action) => string;
  interpret: (text: string, pending: AssistProposal<Action> | null) => Turn<Action>;
  apply: (proposal: AssistProposal<Action>) => { ok: true } | { ok: false; reason: string };
  /** Ao abrir sem conversa prévia, injecta briefing depois do welcome. */
  openBriefing?: () => string | null;
  headerExtra?: ReactNode;
  chipFillSuffix?: string;
};

export function ModuleAssistenteFab<Action extends { type: string }>({
  chatKey,
  welcome,
  chips,
  title,
  subtitle,
  markTone = "pine",
  fabClassName = "",
  confirmPrompt = "Aplicar?",
  composerIdle,
  composerPending,
  actionLabel,
  interpret,
  apply,
  openBriefing,
  headerExtra,
  chipFillSuffix = " ",
}: ModuleAssistenteFabProps<Action>) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [msgs, setMsgs] = useState<ModuleChatMsg<Action>[]>(() => loadChat(chatKey, welcome));
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useAssistantSheet(wrapRef, open);

  const talked = msgs.some((m) => m.role === "user");

  useEffect(() => saveChat(chatKey, talked ? msgs : []), [chatKey, msgs, talked]);

  useEffect(() => {
    if (!open) return;
    const list = bottomRef.current?.parentElement;
    list?.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }, [msgs, open]);

  useEffect(() => {
    if (!open || !openBriefing) return;
    setMsgs((list) => {
      if (list.some((m) => m.role === "user")) return list;
      const text = openBriefing();
      if (!text) return list;
      const w = list.find((m) => m.kind === "welcome") ?? list[0];
      if (!w) return list;
      return [w, infoReply(text)];
    });
  }, [open, openBriefing]);

  useEffect(() => {
    if (!open) return;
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

  function pendingMsg(list: ModuleChatMsg<Action>[] = msgs) {
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i]!;
      if (m.status === "pending" && m.proposal) return m;
    }
    return null;
  }

  function clearPending(list: ModuleChatMsg<Action>[], note = "(substituído)") {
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

  function applyProposal(msgId: string, p: AssistProposal<Action>) {
    const r = apply(p);
    if (!r.ok) {
      setMsgs((list) =>
        list.map((m) =>
          m.id === msgId ? { ...m, status: "failed" as const, failReason: r.reason } : m,
        ),
      );
      return;
    }
    setMsgs((list) =>
      list.map((m) =>
        m.id === msgId
          ? {
              ...m,
              kind: "status" as const,
              status: "done" as const,
              text: `Feito — ${p.summary}`,
              proposal: undefined,
              failReason: undefined,
            }
          : m,
      ),
    );
  }

  function skipProposal(msgId: string) {
    setMsgs((list) =>
      list.map((m) =>
        m.id === msgId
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
    );
  }

  function fillComposer(prefix: string) {
    setInput(prefix);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      const len = prefix.length;
      inputRef.current?.setSelectionRange(len, len);
    });
  }

  function send(text: string) {
    const line = text.trim();
    if (!line) return;
    const userMsg: ModuleChatMsg<Action> = { id: uid(), role: "user", kind: "user", text: line };
    const pend = pendingMsg();
    const turn = interpret(line, pend?.proposal ?? null);

    if (turn.type === "confirm" && pend?.proposal) {
      setMsgs((m) => [...m, userMsg]);
      setInput("");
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
        userMsg,
        statusReply("Descartado. Diz outra coisa quando quiseres."),
      ]);
      setInput("");
      return;
    }

    if (turn.type === "info") {
      setMsgs((m) => [...m, userMsg, infoReply(turn.text)]);
      setInput("");
      return;
    }

    if (turn.type === "unknown") {
      setMsgs((m) => [...m, userMsg, infoReply(turn.text)]);
      setInput("");
      return;
    }

    if (turn.type === "clarify") {
      setMsgs((list) => [...clearPending(list), userMsg, clarifyReply(turn.text, turn.options)]);
      setInput("");
      return;
    }

    if (turn.type === "fresh") {
      setMsgs((list) => [...clearPending(list), userMsg, proposalReply(turn.proposal)]);
      setInput("");
      return;
    }

    setInput("");
  }

  function pickClarify(msgId: string, option: AssistClarifyOption<Action>) {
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

  const pending = msgs.some((m) => m.status === "pending" || m.status === "clarify");
  const onlyWelcome = msgs.length === 1 && msgs[0]?.kind === "welcome";
  const tone = pending ? "copper" : markTone;

  return (
    <div
      ref={wrapRef}
      className={`assistente-fab-wrap pointer-events-none fixed z-40 flex flex-col items-end gap-3 ${fabClassName} ${
        open ? "is-open" : ""
      }`}
    >
      {open ? (
        <>
          <button
            type="button"
            className="assistente-backdrop"
            aria-label="Fechar assistente"
            onClick={() => setOpen(false)}
          />
          <div
            className="assistente-panel pointer-events-auto flex flex-col border border-ink/15 shadow-[0_12px_40px_rgb(var(--ink)/0.12)]"
            style={{ background: "rgb(var(--paper))" }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
          >
            <header className="flex shrink-0 items-center gap-3 border-b border-ink/10 px-4 py-3 sm:px-5">
              <Mark tone={tone} />
              <div className="min-w-0 flex-1">
                <p className="font-display text-[1.1rem] font-semibold tracking-tight text-ink sm:text-[1.05rem]">
                  {title}
                </p>
                <p className="flex flex-wrap items-center gap-x-3 text-[0.8rem] text-ink/65">
                  <span>{subtitle}</span>
                  {talked ? (
                    <button
                      type="button"
                      className="underline underline-offset-4 hover:text-ink"
                      onClick={() => {
                        const b = openBriefing?.();
                        setMsgs(b ? [welcome, infoReply(b)] : [welcome]);
                      }}
                    >
                      Limpar conversa
                    </button>
                  ) : null}
                </p>
                {headerExtra}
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
            >
              {msgs.map((m) => (
                <Bubble
                  key={m.id}
                  msg={m}
                  actionLabel={actionLabel}
                  confirmPrompt={confirmPrompt}
                  onConfirm={() => m.proposal && applyProposal(m.id, m.proposal)}
                  onSkip={() => skipProposal(m.id)}
                  onClarify={(opt) => pickClarify(m.id, opt)}
                />
              ))}
              {onlyWelcome ? (
                <div className="pt-1">
                  <p className="mb-2 text-[0.8rem] text-ink/65">Atalhos</p>
                  <div className="assistente-chips">
                    {chips.map((c) => (
                      <button
                        key={c}
                        type="button"
                        disabled={pending}
                        className="assistente-chip"
                        onClick={() => {
                          if (c.endsWith(chipFillSuffix) && chipFillSuffix) fillComposer(c);
                          else send(c.trimEnd());
                        }}
                      >
                        {c.trimEnd()}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              <div ref={bottomRef} />
            </div>

            <div className="shrink-0 border-t border-ink/10 px-3 py-3 sm:px-4">
              {!onlyWelcome ? (
                <div className="mb-2.5 assistente-chips">
                  {chips.map((c) => (
                    <button
                      key={c}
                      type="button"
                      disabled={pending}
                      className="assistente-chip"
                      onClick={() => {
                        if (c.endsWith(chipFillSuffix) && chipFillSuffix) fillComposer(c);
                        else send(c.trimEnd());
                      }}
                    >
                      {c.trimEnd()}
                    </button>
                  ))}
                </div>
              ) : null}
              <form className="flex gap-2" onSubmit={onSubmit}>
                <input
                  ref={inputRef}
                  className="assistente-composer-input"
                  placeholder={pending ? composerPending : composerIdle}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={onKeyDown}
                  enterKeyHint="send"
                  autoComplete="off"
                />
                <button
                  type="submit"
                  className="btn-solid shrink-0 px-4 py-2.5 text-base sm:px-3 sm:py-2 sm:text-sm"
                  disabled={!input.trim()}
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
        aria-label={open ? "Fechar" : `Abrir ${title}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? (
          <span className="text-lg leading-none">✕</span>
        ) : (
          <span className="relative flex items-center justify-center">
            <Mark tone={tone} />
            {pending ? (
              <span
                className="absolute -right-1.5 -top-1.5 h-2.5 w-2.5 rounded-full sm:h-2 sm:w-2"
                style={{ background: "rgb(var(--copper))" }}
              />
            ) : null}
          </span>
        )}
      </button>
    </div>
  );
}

function Bubble<Action extends { type: string }>({
  msg,
  actionLabel,
  confirmPrompt,
  onConfirm,
  onSkip,
  onClarify,
}: {
  msg: ModuleChatMsg<Action>;
  actionLabel: (a: Action) => string;
  confirmPrompt: string;
  onConfirm: () => void;
  onSkip: () => void;
  onClarify: (opt: AssistClarifyOption<Action>) => void;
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
      ? actionLabel(msg.proposal.action)
      : msg.kind === "clarify"
        ? "Clarificar"
        : msg.kind === "welcome"
          ? "Auto"
          : msg.kind === "info"
            ? "Briefing"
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
          <div className="mt-1.5 text-[0.86rem] leading-relaxed text-ink/75">
            {msg.proposal.detail.includes("## ") ? (
              <AssistRichText text={msg.proposal.detail} />
            ) : (
              <p className="whitespace-pre-wrap">{msg.proposal.detail}</p>
            )}
          </div>
          {msg.failReason ? (
            <p className="mt-2 text-[0.82rem] leading-snug text-rust">{msg.failReason}</p>
          ) : null}
          <p className="mt-3 text-[0.82rem] text-ink/65">{confirmPrompt}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-solid min-h-11 flex-1 py-2.5 text-sm sm:min-h-0 sm:flex-none sm:py-1.5 sm:text-xs"
              onClick={onConfirm}
            >
              Confirmar
            </button>
            <button
              type="button"
              className="btn-ghost min-h-11 flex-1 py-2.5 text-sm sm:min-h-0 sm:flex-none sm:py-1.5 sm:text-xs"
              onClick={onSkip}
            >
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
          <p className="whitespace-pre-wrap text-[0.85rem] leading-relaxed text-ink/75">{msg.text}</p>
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
          {msg.title && !msg.text.includes("## ") ? (
            <p className="font-display text-[1.05rem] font-semibold tracking-tight text-ink">
              {msg.title}
            </p>
          ) : null}
          <div className="mt-1.5 text-[0.85rem] leading-relaxed text-ink/65">
            {(msg.body ?? msg.text).includes("## ") ? (
              <AssistRichText text={msg.body ?? msg.text} />
            ) : (
              <p className="whitespace-pre-wrap">{msg.body ?? msg.text}</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="max-w-[92%]">
        <p className="eyebrow mb-1.5 flex items-center gap-1.5 text-[0.74rem]">
          <Mark tone={markTone} />
          {label}
        </p>
        {msg.text.includes("**") || msg.text.includes("## ") ? (
          <AssistRichText text={msg.text} />
        ) : (
          <p className="whitespace-pre-wrap text-[0.85rem] leading-relaxed text-ink/70">{msg.text}</p>
        )}
      </div>
    </div>
  );
}