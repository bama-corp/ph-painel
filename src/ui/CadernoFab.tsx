import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  CADERNO_REF_EVENT,
  clearCadernoRef,
  peekCadernoRef,
} from "../domain/cadernoBridge";
import {
  cadernoPlaceFromPath,
  filterNotebookNotes,
  formatRefLine,
  pageRefFromLocation,
} from "../domain/cadernoNotebook";
import {
  CADERNO_DRAFT_EVENT,
  clearCadernoDraft,
  draftFromFab,
  draftHasContent,
  readCadernoDraft,
  sameCadernoDraft,
  writeCadernoDraft,
} from "../domain/cadernoDraft";
import { stripRefLine } from "../domain/cadernoFormat";
import { formatDatePt, todayIso } from "../domain/money";
import { useProjects } from "../domain/projectsStore";
import { useStore } from "../domain/store";
import type { NotebookEntry, NotebookRef } from "../domain/types";
import { CadernoEditor } from "./CadernoEditor";
import { CadernoNoteBody } from "./CadernoNoteBody";
import { useConfirm } from "./ConfirmDialog";
import { useAssistantSheet } from "./useAssistantSheet";

function mergeRefs(existing: NotebookRef[] | undefined, extra: NotebookRef): NotebookRef[] {
  const list = [...(existing ?? [])];
  if (list.some((r) => r.kind === extra.kind && r.id === extra.id)) return list;
  return [...list, extra];
}

function splitTitleBody(raw: string): { title: string; body: string } {
  const t = raw.replace(/\r/g, "").trim();
  if (!t) return { title: "", body: "" };
  const nl = t.indexOf("\n");
  const first = (nl < 0 ? t : t.slice(0, nl)).replace(/^##\s+/, "").replace(/\*\*/g, "").trim();
  if (nl < 0) return { title: first.slice(0, 120), body: "" };
  return { title: first.slice(0, 120) || t.slice(0, 120), body: t.slice(nl + 1).trim() };
}

export function CadernoFab({ fabClassName = "" }: { fabClassName?: string }) {
  const { pathname, search } = useLocation();
  const place = useMemo(() => cadernoPlaceFromPath(pathname), [pathname]);
  const { state, addNote, setNote, removeNote } = useStore();
  const { projects } = useProjects();
  const confirm = useConfirm();

  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [hereOnly, setHereOnly] = useState(false);
  const [query, setQuery] = useState("");
  const boot = useRef(readCadernoDraft());
  const [draft, setDraft] = useState(boot.current.text);
  const [draftRefs, setDraftRefs] = useState<NotebookRef[]>(boot.current.refs);
  const [editingId, setEditingId] = useState<string | null>(boot.current.editingId);
  const [pendingRef, setPendingRef] = useState<NotebookRef | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const writeRef = useRef<HTMLDivElement>(null);
  useAssistantSheet(wrapRef, open);

  const projectId = pathname.match(/\/projectos\/([^/]+)/)?.[1];
  const projectName = projectId ? projects.find((p) => p.id === projectId)?.name : undefined;
  const pageRef = useMemo(
    () => pageRefFromLocation({ pathname, search, projectName }),
    [pathname, search, projectName],
  );

  useEffect(() => {
    function onRef(e: Event) {
      const ref = (e as CustomEvent<NotebookRef>).detail;
      if (ref?.id) setPendingRef(ref);
    }
    window.addEventListener(CADERNO_REF_EVENT, onRef);
    setPendingRef(peekCadernoRef());
    return () => window.removeEventListener(CADERNO_REF_EVENT, onRef);
  }, []);

  useEffect(() => {
    if (!open) return;
    const peeked = peekCadernoRef();
    if (peeked) {
      setPendingRef(peeked);
      setDraftRefs((r) => mergeRefs(r, peeked));
      setDraft((d) => (d.trim() ? d : `Sobre «${peeked.label}»\n\n`));
    }
    requestAnimationFrame(() => writeRef.current?.focus());
  }, [open]);

  const notes = useMemo(
    () =>
      filterNotebookNotes(state.notes, {
        module: hereOnly ? place.module : "all",
        topicId: "all",
        query,
      }),
    [state.notes, hereOnly, place.module, query],
  );

  function resetDraft() {
    setDraft("");
    setDraftRefs([]);
    setEditingId(null);
    clearCadernoDraft();
  }

  const unsaved = draftHasContent(draftFromFab(draft, draftRefs, editingId));

  useEffect(() => {
    const stored = readCadernoDraft();
    const next = draftFromFab(draft, draftRefs, editingId);
    if (stored.text === draft) {
      next.title = stored.title;
      next.body = stored.body;
    }
    if (sameCadernoDraft(next, stored)) return;
    writeCadernoDraft(next);
  }, [draft, draftRefs, editingId]);

  useEffect(() => {
    function sync() {
      const stored = readCadernoDraft();
      setDraft((cur) => (cur === stored.text ? cur : stored.text));
      setDraftRefs((cur) => (JSON.stringify(cur) === JSON.stringify(stored.refs) ? cur : stored.refs));
      setEditingId((cur) => (cur === stored.editingId ? cur : stored.editingId));
    }
    window.addEventListener(CADERNO_DRAFT_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CADERNO_DRAFT_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  async function discardDraft() {
    const yes = await confirm({
      eyebrow: "Caderno",
      title: editingId ? "Cancelar a edição?" : "Descartar o rascunho?",
      body: "O texto por guardar sai do Caderno.",
      confirmLabel: editingId ? "Cancelar edição" : "Descartar",
      danger: true,
    });
    if (!yes) return;
    resetDraft();
  }

  async function startEdit(n: NotebookEntry) {
    if (unsaved && editingId !== n.id) {
      const yes = await confirm({
        eyebrow: "Caderno",
        title: "Há texto por guardar",
        body: "Se abrires esta nota, o rascunho actual perde-se.",
        confirmLabel: "Abrir na mesma",
        cancelLabel: "Manter o rascunho",
        danger: false,
      });
      if (!yes) return;
    }
    setEditingId(n.id);
    setDraft(n.body ? `${n.title}\n${n.body}` : n.title);
    setDraftRefs(n.refs ?? []);
    writeRef.current?.focus();
  }

  function attach(ref: NotebookRef) {
    setDraftRefs((r) => mergeRefs(r, ref));
    setDraft((d) => {
      const line = formatRefLine(ref);
      if (d.includes(ref.label)) return d;
      return d.trim() ? `${d.trim()}\n${line}` : line;
    });
  }

  function detachDraft(ref: NotebookRef) {
    setDraftRefs((r) => r.filter((x) => !(x.kind === ref.kind && x.id === ref.id)));
    setDraft((d) => stripRefLine(d, ref.label));
  }

  function detachSaved(note: NotebookEntry, ref: NotebookRef) {
    const refs = (note.refs ?? []).filter((x) => !(x.kind === ref.kind && x.id === ref.id));
    setNote(note.id, {
      refs: refs.length ? refs : undefined,
      body: stripRefLine(note.body, ref.label),
    });
    if (editingId === note.id) detachDraft(ref);
  }

  const linkedHere = draftRefs.some((r) => r.kind === pageRef.kind && r.id === pageRef.id);

  function takePending() {
    if (!pendingRef) return;
    attach(pendingRef);
    clearCadernoRef();
    setPendingRef(null);
  }

  function onSubmit(e?: FormEvent) {
    e?.preventDefault();
    const { title, body } = splitTitleBody(draft);
    if (!title && !body) return;
    const payload = {
      at: todayIso(),
      title: title || "Sem título",
      body,
      module: place.module,
      topicId: place.topicId,
      refs: draftRefs.length ? draftRefs : undefined,
    };
    if (editingId) {
      setNote(editingId, payload);
      resetDraft();
      return;
    }
    addNote(payload);
    if (pendingRef) {
      clearCadernoRef();
      setPendingRef(null);
    }
    resetDraft();
  }

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div
      ref={wrapRef}
      className={`assistente-fab-wrap caderno-fab-wrap pointer-events-none fixed z-40 flex flex-col items-end gap-3 ${
        open ? "is-open" : ""
      } ${expanded ? "is-expanded" : ""} ${fabClassName}`}
    >
      {open ? (
        <>
          <button
            type="button"
            className="assistente-backdrop"
            aria-label="Fechar caderno"
            onClick={() => setOpen(false)}
          />
          <div
            className={`caderno-panel pointer-events-auto flex flex-col ${expanded ? "is-expanded" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label="Caderno"
          >
            <header className="caderno-page-head">
              <p className="font-display text-[1.15rem] font-semibold tracking-tight text-ink">Caderno</p>
              <div className="flex items-center gap-3 text-[0.8rem] text-ink/55">
                <button
                  type="button"
                  className={hereOnly ? "text-ink" : "hover:text-ink"}
                  onClick={() => setHereOnly((v) => !v)}
                >
                  {hereOnly ? "Só esta página" : "Todas as notas"}
                </button>
                <button
                  type="button"
                  className="hover:text-ink"
                  aria-pressed={expanded}
                  onClick={() => setExpanded((v) => !v)}
                >
                  {expanded ? "Reduzir" : "Expandir"}
                </button>
                <Link to="/caderno" className="hover:text-ink">
                  Manual
                </Link>
              </div>
            </header>

            {pendingRef ? (
              <button type="button" className="caderno-pending" onClick={takePending}>
                Acabaste de gravar <span className="text-ink">{pendingRef.label}</span>. Escrever nota?
              </button>
            ) : null}

            <form
              className="caderno-write"
              onSubmit={onSubmit}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  onSubmit();
                }
              }}
            >
              <CadernoEditor
                editorRef={writeRef}
                value={draft}
                onChange={setDraft}
                placeholder="Escreve. A primeira linha é o título."
              />
              {draftRefs.length > 0 ? (
                <ul className="caderno-draft-refs">
                  {draftRefs.map((r) => (
                    <li key={`${r.kind}-${r.id}`}>
                      <span>↗ {r.label}</span>
                      <button type="button" onClick={() => detachDraft(r)} aria-label={`Desligar ${r.label}`}>
                        Desligar
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="caderno-write-actions">
                {unsaved ? <span className="caderno-draft-flag">Rascunho</span> : null}
                <button type="submit" className="text-ink hover:underline">
                  {editingId ? "Guardar" : "Guardar nota"}
                </button>
                {linkedHere ? (
                  <button type="button" className="text-ink/55 hover:text-ink" onClick={() => detachDraft(pageRef)}>
                    Desligar desta página
                  </button>
                ) : (
                  <button type="button" className="text-ink/55 hover:text-ink" onClick={() => attach(pageRef)}>
                    Ligar a esta página
                  </button>
                )}
                {unsaved ? (
                  <button type="button" className="text-ink/55 hover:text-ink" onClick={() => void discardDraft()}>
                    {editingId ? "Cancelar" : "Descartar"}
                  </button>
                ) : null}
              </div>
            </form>

            {state.notes.length > 3 ? (
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Procurar…"
                aria-label="Procurar no caderno"
                className="caderno-search"
              />
            ) : null}

            <ul className="caderno-pages">
              {notes.length === 0 ? (
                <li className="caderno-empty">Folha em branco. Escreve em cima.</li>
              ) : (
                notes.map((n) => (
                  <li key={n.id}>
                    <p className="caderno-note-date">{formatDatePt(n.at)}</p>
                    <h3 className="caderno-note-title">{n.title}</h3>
                    {n.body ? <CadernoNoteBody text={n.body} className="caderno-note-body" /> : null}
                    {n.refs?.length ? (
                      <ul className="caderno-note-refs">
                        {n.refs.map((r) => (
                          <li key={`${r.kind}-${r.id}`}>
                            {r.href ? (
                              <Link to={r.href} className="text-copper hover:text-ink">
                                ↗ {r.label}
                              </Link>
                            ) : (
                              <span>↗ {r.label}</span>
                            )}
                            <button type="button" onClick={() => detachSaved(n, r)}>
                              Desligar
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <div className="caderno-note-actions">
                      <button type="button" onClick={() => void startEdit(n)}>
                        Editar
                      </button>
                      <button
                        type="button"
                        className="hover:text-rust"
                        onClick={() => {
                          if (editingId === n.id) resetDraft();
                          removeNote(n.id);
                        }}
                      >
                        Apagar
                      </button>
                    </div>
                  </li>
                ))
              )}
            </ul>
          </div>
        </>
      ) : null}

      <button
        type="button"
        className={`caderno-fab pointer-events-auto flex h-12 w-12 items-center justify-center border bg-paper text-ink shadow-md sm:h-11 sm:w-11 ${
          pendingRef || unsaved ? "border-copper" : "border-ink/20 hover:border-ink"
        }`}
        aria-label={open ? "Fechar caderno" : unsaved ? "Abrir caderno · rascunho" : "Abrir caderno"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title={unsaved ? "Caderno · rascunho" : "Caderno"}
      >
        <span className="font-display text-lg font-semibold leading-none">C</span>
      </button>
    </div>
  );
}