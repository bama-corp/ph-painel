import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  CADERNO_DRAFT_EVENT,
  clearCadernoDraft,
  draftFromPage,
  draftHasContent,
  readCadernoDraft,
  sameCadernoDraft,
  writeCadernoDraft,
} from "../domain/cadernoDraft";
import { cadernoPlaceFromPath, pageRefFromLocation } from "../domain/cadernoNotebook";
import { stripRefLine } from "../domain/cadernoFormat";
import type { CadernoModuleId, NotebookRef } from "../domain/types";
import { CadernoEditor } from "../ui/CadernoEditor";
import { CadernoNoteBody } from "../ui/CadernoNoteBody";
import { useConfirm } from "../ui/ConfirmDialog";
import {
  DISTINCOES,
  GLOSSARIO,
  MENUS,
  REGRAS,
  RITMO,
  type ManualSection,
} from "../domain/cadernoManual";
import {
  compareBackup,
  downloadBackup,
  dropBeforeImport,
  keepBeforeImport,
  parseBackup,
  readBeforeImport,
  restoreLists,
  type Backup,
} from "../domain/backup";
import { formatOfflineBytes, formatOfflineWhen } from "../domain/offline";
import { formatDatePt, todayIso } from "../domain/money";
import { useStore } from "../domain/store";
import { Mark, PageHeader, Section, Sep } from "../ui/Page";
import { PagedList } from "../ui/Pager";
import { useUndo } from "../ui/Undo";

type Vista = "fundamentos" | "glossario" | "mapa" | "notas";

const VISTAS: { id: Vista; label: string }[] = [
  { id: "fundamentos", label: "Fundamentos" },
  { id: "glossario", label: "Glossário" },
  { id: "mapa", label: "Mapa" },
  { id: "notas", label: "Notas" },
];

function orderGlossarioTopics(secs: ManualSection[]): ManualSection[] {
  const como = secs.filter((s) => s.id === "como");
  const rest = secs.filter((s) => s.id !== "como");
  const mapaIdx = rest.findIndex((s) => s.id === "mapa");
  if (mapaIdx >= 0) {
    return [...rest.slice(0, mapaIdx + 1), ...como, ...rest.slice(mapaIdx + 1)];
  }
  return [...como, ...rest];
}

function filterSection(section: ManualSection, q: string): ManualSection | null {
  if (!q) return section;
  const terms = section.terms.filter(
    (t) => t.t.toLowerCase().includes(q) || t.d.toLowerCase().includes(q),
  );
  if (terms.length === 0) return null;
  return { ...section, terms };
}

function TermBody({ text }: { text: string }) {
  const lines = text.split("\n");
  const hasSteps = lines.some((l) => /^\d+[.)]\s/.test(l) || /^[·•]\s/.test(l));
  if (!hasSteps) {
    return <p className="glossario-term-body">{text}</p>;
  }
  return (
    <div className="glossario-term-body space-y-2">
      {lines.map((line, i) => {
        const step = /^(\d+)[.)]\s+(.*)$/.exec(line);
        const bullet = /^[·•]\s*(.*)$/.exec(line);
        if (step) {
          return (
            <p key={i} className="glossario-step">
              <span className="glossario-step-num">{step[1]}.</span>
              <span className="min-w-0 flex-1">{step[2]}</span>
            </p>
          );
        }
        if (bullet) {
          return (
            <p key={i} className="glossario-step">
              <span className="shrink-0 text-ink/65">·</span>
              <span className="min-w-0 flex-1">{bullet[1]}</span>
            </p>
          );
        }
        if (!line.trim()) return <div key={i} className="h-1" />;
        return (
          <p key={i} className="leading-[1.65]">
            {line}
          </p>
        );
      })}
    </div>
  );
}

/** Glossário / como fazer — tipografia folgada; passos com indentação. */
function CompactTerms({ terms }: { terms: { t: string; d: string }[] }) {
  return (
    <PagedList size={10} resetKey={terms[0]?.t} label="Páginas dos termos">
      {terms.map((r) => (
        <li key={r.t} className="glossario-term">
          <p className="glossario-term-title">{r.t}</p>
          <TermBody text={r.d} />
        </li>
      ))}
    </PagedList>
  );
}

export function Caderno() {
  const {
    state,
    addNote,
    setNote,
    removeNote,
    restoreState,
    offlineMeta,
    offlineLog,
    syncStatus,
  } = useStore();
  const confirm = useConfirm();
  const boot = useRef(readCadernoDraft());
  const [title, setTitle] = useState(boot.current.title);
  const [body, setBody] = useState(boot.current.body);
  const [editing, setEditing] = useState<string | null>(boot.current.editingId);
  const [importMsg, setImportMsg] = useState("");
  const [incoming, setIncoming] = useState<{ name: string; backup: Backup } | null>(null);
  const [previous, setPrevious] = useState<Backup | null>(readBeforeImport);
  const offerUndo = useUndo();
  const [showBackup, setShowBackup] = useState(false);
  const [vista, setVista] = useState<Vista>("notas");
  const [query, setQuery] = useState("");
  const [topicId, setTopicId] = useState(GLOSSARIO[0]?.id ?? "mapa");
  const { pathname, search } = useLocation();
  const place = cadernoPlaceFromPath(pathname);
  const [noteModule, setNoteModule] = useState<CadernoModuleId>("geral");
  const [noteTopic, setNoteTopic] = useState("glossario");
  const [noteRefs, setNoteRefs] = useState<NotebookRef[]>(boot.current.refs);
  const bodyRef = useRef<HTMLDivElement>(null);
  const pageRef = pageRefFromLocation({ pathname, search });
  const unsaved = draftHasContent(draftFromPage(title, body, noteRefs, editing));

  useEffect(() => {
    const next = draftFromPage(title, body, noteRefs, editing);
    if (sameCadernoDraft(next, readCadernoDraft())) return;
    writeCadernoDraft(next);
  }, [title, body, noteRefs, editing]);

  useEffect(() => {
    function sync() {
      const stored = readCadernoDraft();
      setTitle((cur) => (cur === stored.title ? cur : stored.title));
      setBody((cur) => (cur === stored.body ? cur : stored.body));
      setNoteRefs((cur) => (JSON.stringify(cur) === JSON.stringify(stored.refs) ? cur : stored.refs));
      setEditing((cur) => (cur === stored.editingId ? cur : stored.editingId));
    }
    window.addEventListener(CADERNO_DRAFT_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CADERNO_DRAFT_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const q = query.trim().toLowerCase();
  const searching = q.length > 0;
  const glossarioFiltrado = orderGlossarioTopics(
    GLOSSARIO.map((s) => filterSection(s, q)).filter((s): s is ManualSection => s !== null),
  );
  const activeTopic =
    glossarioFiltrado.find((s) => s.id === topicId) ?? glossarioFiltrado[0] ?? null;

  function onImportFile(file: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const r = parseBackup(String(reader.result ?? ""));
      if (!r.ok) {
        setIncoming(null);
        setImportMsg(r.reason);
        return;
      }
      setImportMsg("");
      setIncoming({ name: file.name, backup: r.backup });
    };
    reader.readAsText(file);
  }

  /** As listas gravam-se mesmo antes de recarregar, para nenhum módulo aberto as repor. */
  function applyBackup(b: Backup, exact: boolean) {
    restoreState({
      ...b.finance,
      prefs: b.finance.prefs ?? state.prefs,
      bankVault: b.finance.bankVault?.length ? b.finance.bankVault : state.bankVault,
    });
    const { lists } = b;
    if (!lists) return;
    window.setTimeout(() => {
      restoreLists(lists, { exact });
      window.location.reload();
    }, 900);
  }

  function onConfirmImport() {
    if (!incoming) return;
    if (!keepBeforeImport(state)) {
      setImportMsg("Sem espaço para guardar o estado de agora. Descarrega primeiro uma cópia.");
      return;
    }
    setPrevious(readBeforeImport());
    applyBackup(incoming.backup, false);
    setImportMsg(`Importado: ${incoming.name}`);
    setIncoming(null);
  }

  function onUndoImport() {
    if (!previous) return;
    applyBackup(previous, true);
    dropBeforeImport();
    setPrevious(null);
    setImportMsg("Voltou ao que estava antes da importação.");
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const t = title.trim();
    const b = body.trim();
    if (!t && !b) return;
    if (editing) {
      setNote(editing, {
        title: t || "Sem título",
        body: b,
        module: noteModule,
        topicId: noteTopic,
        refs: noteRefs.length ? noteRefs : undefined,
      });
      setEditing(null);
      setNoteRefs([]);
    } else {
      addNote({
        at: todayIso(),
        title: t || "Sem título",
        body: b,
        module: place.module,
        topicId: place.topicId,
        refs: noteRefs.length ? noteRefs : undefined,
      });
      setNoteRefs([]);
    }
    setTitle("");
    setBody("");
    setNoteRefs([]);
    clearCadernoDraft();
  }

  function clearForm() {
    setEditing(null);
    setTitle("");
    setBody("");
    setNoteRefs([]);
    clearCadernoDraft();
  }

  async function discardDraft() {
    const yes = await confirm({
      eyebrow: "Caderno",
      title: editing ? "Cancelar a edição?" : "Descartar o rascunho?",
      body: "O texto por guardar sai do Caderno.",
      confirmLabel: editing ? "Cancelar edição" : "Descartar",
      danger: true,
    });
    if (!yes) return;
    clearForm();
  }

  async function startEdit(id: string) {
    const n = state.notes.find((x) => x.id === id);
    if (!n) return;
    if (unsaved && editing !== id) {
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
    setEditing(id);
    setTitle(n.title);
    setBody(n.body);
    setNoteModule(n.module ?? "geral");
    setNoteTopic(n.topicId ?? "glossario");
    setNoteRefs(n.refs ?? []);
  }

  function cancelEdit() {
    clearForm();
  }

  return (
    <div className="page pb-16 sm:pb-0">
      <PageHeader title="Caderno">
        As tuas notas, em qualquer sítio do painel. O botão «C» ao lado do assistente abre o mesmo
        caderno.
      </PageHeader>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2">
        <div className="caderno-tabs" role="tablist" aria-label="Secções do caderno">
          {VISTAS.map((v) => {
            const on = vista === v.id;
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setVista(v.id)}
                className={`caderno-tab ${
                  on
                    ? "border-b-2 border-ink text-ink"
                    : "border-b-2 border-transparent text-ink/65 hover:text-ink/70"
                }`}
              >
                {v.label}
                {v.id === "notas" && state.notes.length > 0 ? (
                  <span className="ml-1.5 num text-ink/65">{state.notes.length}</span>
                ) : null}
              </button>
            );
          })}
        </div>
        <span className="sep-line hidden min-w-[2rem] flex-1 sm:block" />
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            type="button"
            className="btn-ghost !min-h-10 !px-3 !py-2 text-xs sm:!min-h-0 sm:!py-1.5"
            onClick={() => downloadBackup(state)}
          >
            Descarregar tudo
          </button>
          <label className="btn-ghost !min-h-10 !px-3 !py-2 cursor-pointer text-xs sm:!min-h-0 sm:!py-1.5">
            Importar
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                onImportFile(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
          </label>
          <button
            type="button"
            className="min-h-10 px-2 text-[0.8rem] text-ink/65 hover:text-ink/75 sm:min-h-0"
            onClick={() => setShowBackup((x) => !x)}
          >
            {showBackup ? "Ocultar backup" : "Backup"}
          </button>
          {importMsg ? (
            <span className="text-xs text-pine" role="status">
              {importMsg}
            </span>
          ) : null}
        </div>
      </div>

      {incoming ? (
        <section className="panel mt-4 max-w-xl" aria-label="Confirmar importação">
          <h2 className="font-display text-lg font-semibold tracking-tight">Importar «{incoming.name}»?</h2>
          <p className="mt-1 text-sm text-ink/75">
            {incoming.backup.exportedAt
              ? `Cópia de ${formatDatePt(incoming.backup.exportedAt.slice(0, 10))}. `
              : ""}
            {incoming.backup.lists
              ? "As Finanças ficam como no ficheiro. Nas listas, o que criaste depois mantém-se."
              : "Este ficheiro só tem Finanças: as tarefas e o resto ficam como estão."}{" "}
            Podes voltar atrás.
          </p>
          <table className="mt-4 w-full text-sm">
            <thead>
              <tr className="border-b border-ink/15 text-left text-ink/70">
                <th className="py-1.5 font-medium" aria-label="Módulo" />
                <th className="py-1.5 text-right font-medium">Agora</th>
                <th className="py-1.5 text-right font-medium">No ficheiro</th>
              </tr>
            </thead>
            <tbody>
              {compareBackup(state, incoming.backup).map((c) => (
                <tr key={c.label} className="border-b border-ink/[0.07]">
                  <td className="py-1.5">{c.label}</td>
                  <td className="num py-1.5 text-right">{c.now}</td>
                  <td className={`num py-1.5 text-right ${c.file !== null && c.file < c.now ? "text-rust" : ""}`}>
                    {c.file ?? "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" className="btn-solid" onClick={onConfirmImport}>
              Importar
            </button>
            <button type="button" className="btn-ghost" onClick={() => setIncoming(null)}>
              Cancelar
            </button>
          </div>
        </section>
      ) : previous ? (
        <p className="mt-4 text-sm text-ink/75">
          Fizeste uma importação.{" "}
          <button type="button" className="border-b border-ink/30 hover:border-ink" onClick={onUndoImport}>
            Voltar ao que estava antes
          </button>
          {" · "}
          <button
            type="button"
            className="border-b border-ink/30 hover:border-ink"
            onClick={() => {
              dropBeforeImport();
              setPrevious(null);
            }}
          >
            Está tudo bem, esquecer
          </button>
        </p>
      ) : null}

      {showBackup ? (
        <div className="mt-3 max-w-xl space-y-3 border border-ink/10 bg-wash/40 p-3 text-xs leading-relaxed text-ink/75">
          <p>
            «Descarregar tudo» junta Finanças, notas, tarefas, rotinas, projectos e skills num
            ficheiro. Inclui os dados dos Bancos: guarda-o num sítio seguro.
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[0.82rem]">
            <dt className="text-ink/65">Última gravação offline</dt>
            <dd className="text-ink/75">{formatOfflineWhen(offlineMeta.lastWriteAt)}</dd>
            <dt className="text-ink/65">Tamanho</dt>
            <dd className="num text-ink/75">{formatOfflineBytes(offlineMeta.bytes)}</dd>
            <dt className="text-ink/65">Sync Neon</dt>
            <dd className="text-ink/75">{syncStatus}</dd>
          </dl>
          {offlineMeta.lastOccurrence ? (
            <p>
              <span className="text-ink/65">Última ocorrência · </span>
              <span className="text-ink/80">{offlineMeta.lastOccurrence.label}</span>
              <span className="mt-0.5 block text-[0.8rem] text-ink/65">
                {formatOfflineWhen(offlineMeta.lastOccurrence.at)}
              </span>
            </p>
          ) : null}
          {offlineLog.length > 0 ? (
            <ul className="max-h-40 space-y-1 overflow-y-auto border-t border-ink/8 pt-2">
              {offlineLog.slice(0, 10).map((o) => (
                <li key={o.id} className="text-[0.82rem]">
                  <span className="text-ink/75">{o.label}</span>
                  <span className="ml-2 text-ink/65">{formatOfflineWhen(o.at)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {vista === "fundamentos" ? (
        <div className="mt-10 grid gap-10 lg:grid-cols-2 lg:gap-x-14">
          <section>
            <div className="section-head">
              <Mark />
              <h2 className="section-title text-xl">Seis regras</h2>
            </div>
            <p className="mt-2 text-sm text-ink/70">Se só te lembrares disto, o painel já funciona.</p>
            <ol className="mt-5">
              {REGRAS.map((r, i) => (
                <li key={r.t} className="border-b border-ink/[0.07] py-3.5 first:pt-0">
                  <p className="eyebrow">
                    {String(i + 1).padStart(2, "0")} · {r.t}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink/65">{r.d}</p>
                </li>
              ))}
            </ol>
          </section>
          <section>
            <div className="section-head">
              <Mark tone="pine" />
              <h2 className="section-title text-xl">Distinções</h2>
            </div>
            <p className="mt-2 text-sm text-ink/70">
              Confundir estes pares é a forma mais rápida de mentir aos números.
            </p>
            <div className="mt-5">
              <CompactTerms terms={DISTINCOES} />
            </div>
          </section>
        </div>
      ) : null}

      {vista === "glossario" ? (
        <Section
          title="Glossário"
          mark="soft"
          hint="Definições e guias «como fazer». Uma área de cada vez — ou procura."
          className="!mt-10"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <label className="field-label block max-w-sm flex-1">
              Procurar
              <input
                className="field"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="custódia, lucro, pró-labore…"
                autoComplete="off"
              />
            </label>
            {!searching && activeTopic ? (
              <p className="text-xs text-ink/65">{activeTopic.terms.length} termos nesta área</p>
            ) : null}
            {searching ? (
              <p className="text-xs text-ink/65">
                {glossarioFiltrado.reduce((n, s) => n + s.terms.length, 0)} resultados
              </p>
            ) : null}
          </div>

          {glossarioFiltrado.length === 0 ? (
            <p className="mt-8 text-sm text-ink/70">Nenhum termo bate com «{query.trim()}».</p>
          ) : searching ? (
            <div className="mt-6">
              <CompactTerms terms={glossarioFiltrado.flatMap((s) => s.terms)} />
            </div>
          ) : (
            <>
              <div
                className="caderno-topic-tabs mt-6"
                role="tablist"
                aria-label="Áreas do glossário"
              >
                {glossarioFiltrado.map((sec) => {
                  const on = activeTopic?.id === sec.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      onClick={() => setTopicId(sec.id)}
                      className={`caderno-topic-tab ${
                        on
                          ? "border-b-2 border-ink text-ink"
                          : "border-b-2 border-transparent text-ink/65 hover:text-ink/70"
                      }`}
                    >
                      {sec.title}
                    </button>
                  );
                })}
              </div>

              {activeTopic ? (
                <div className="mt-6">
                  {activeTopic.hint ? (
                    <p className="mb-4 max-w-xl text-sm text-ink/70">{activeTopic.hint}</p>
                  ) : null}
                  <CompactTerms terms={activeTopic.terms} />
                </div>
              ) : null}
            </>
          )}
        </Section>
      ) : null}

      {vista === "mapa" ? (
        <div className="mt-10 grid gap-10 lg:grid-cols-2 lg:gap-x-14">
          <section>
            <div className="section-head">
              <Mark tone="pine" />
              <h2 className="section-title text-xl">Ritmo</h2>
            </div>
            <p className="mt-2 text-sm text-ink/70">Gatilhos, não disciplina infinita.</p>
            <div className="mt-5">
              <CompactTerms terms={RITMO} />
            </div>
          </section>
          <section>
            <div className="section-head">
              <Mark tone="soft" />
              <h2 className="section-title text-xl">Onde fazer</h2>
            </div>
            <p className="mt-2 text-sm text-ink/70">Cada página tem um trabalho.</p>
            <ul className="mt-5">
              {MENUS.map((m) => (
                <li
                  key={m.to}
                  className="flex flex-col gap-1 border-b border-ink/[0.07] py-3.5 first:pt-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6 sm:border-ink/10 sm:py-2.5"
                >
                  <Link
                    to={m.to}
                    className="shrink-0 border-b border-ink/25 pb-px font-display text-[1.05rem] tracking-tight hover:border-ink sm:text-[0.95rem]"
                  >
                    {m.label}
                  </Link>
                  <p className="text-sm leading-snug text-ink/75 sm:max-w-[16rem] sm:text-right">
                    {m.d}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-5 text-sm leading-relaxed text-ink/70">
              O <span className="text-ink/70">Assistente</span> é o botão flutuante no canto — propõe;
              tu confirmas no ledger.
            </p>
          </section>
        </div>
      ) : null}

      {vista === "notas" ? (
        <>
          <Sep />
          <Section
            title="As tuas notas"
            mark="ink"
            hint="O que queres lembrar. O manual fica nas outras abas."
            className="mt-0"
          >
            <form onSubmit={submit} className="caderno-page-write max-w-2xl space-y-3">
              <input
                className="w-full border-b border-ink/15 bg-transparent py-2 font-display text-xl tracking-tight text-ink outline-none placeholder:text-ink/40 focus:border-ink"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={editing ? "Título" : "Título da nota"}
                aria-label="Título"
              />
              <CadernoEditor
                editorRef={bodyRef}
                value={body}
                onChange={setBody}
                placeholder="Escreve com calma. Liga ao painel se precisares."
                className="min-h-[10rem]"
              />
              {noteRefs.length > 0 ? (
                <ul className="caderno-draft-refs">
                  {noteRefs.map((r) => (
                    <li key={`${r.kind}-${r.id}`}>
                      <span>↗ {r.label}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setNoteRefs((list) => list.filter((x) => !(x.kind === r.kind && x.id === r.id)));
                          setBody((b) => stripRefLine(b, r.label));
                        }}
                      >
                        Desligar
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="caderno-page-write-actions flex flex-wrap gap-4 text-sm">
                {unsaved ? <span className="caderno-draft-flag">Rascunho</span> : null}
                <button type="submit" className="text-ink underline-offset-2 hover:underline">
                  {editing ? "Guardar" : "Guardar nota"}
                </button>
                {noteRefs.some((r) => r.kind === pageRef.kind && r.id === pageRef.id) ? (
                  <button
                    type="button"
                    className="text-ink/60 hover:text-ink"
                    onClick={() => {
                      setNoteRefs((list) => list.filter((x) => !(x.kind === pageRef.kind && x.id === pageRef.id)));
                      setBody((b) => stripRefLine(b, pageRef.label));
                    }}
                  >
                    Desligar desta página
                  </button>
                ) : (
                  <button
                    type="button"
                    className="text-ink/60 hover:text-ink"
                    onClick={() => {
                      setNoteRefs((list) =>
                        list.some((x) => x.kind === pageRef.kind && x.id === pageRef.id)
                          ? list
                          : [...list, pageRef],
                      );
                    }}
                  >
                    Ligar a esta página
                  </button>
                )}
                {unsaved ? (
                  <button type="button" className="text-ink/60 hover:text-ink" onClick={() => void discardDraft()}>
                    {editing ? "Cancelar" : "Descartar"}
                  </button>
                ) : null}
              </div>
            </form>

            {state.notes.length === 0 ? (
              <p className="mt-10 text-sm text-ink/70">Ainda sem notas tuas.</p>
            ) : (
              <PagedList className="mt-10 space-y-0" size={6} label="Páginas das notas">
                {state.notes.map((n) => (
                  <li
                    key={n.id}
                    className={`border-b border-ink/10 py-6 first:pt-0 ${
                      n.at === todayIso() ? "is-today px-3" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <p className="eyebrow flex items-center gap-2">
                        <Mark tone={n.at === todayIso() ? "live" : "soft"} />
                        {formatDatePt(n.at)}
                        {n.at === todayIso() ? <span className="badge-hoje">Hoje</span> : null}
                      </p>
                      <div className="flex gap-4 text-[0.82rem] text-ink/65">
                        <button type="button" className="hover:text-ink" onClick={() => void startEdit(n.id)}>
                          Editar
                        </button>
                        <button
                          type="button"
                          className="hover:text-rust"
                          onClick={() => {
                            if (editing === n.id) cancelEdit();
                            removeNote(n.id);
                            offerUndo("Nota apagada", () =>
                              addNote({ at: n.at, title: n.title, body: n.body }),
                            );
                          }}
                        >
                          Apagar
                        </button>
                      </div>
                    </div>
                    <h2 className="mt-2 font-display text-xl font-semibold tracking-tight">{n.title}</h2>
                    {n.body ? (
                      <CadernoNoteBody
                        text={n.body}
                        className="mt-2 max-w-2xl text-sm leading-relaxed text-ink/65"
                      />
                    ) : null}
                    {n.refs?.length ? (
                      <ul className="caderno-note-refs mt-2">
                        {n.refs.map((r) => (
                          <li key={`${r.kind}-${r.id}`}>
                            {r.href ? (
                              <Link to={r.href} className="text-copper hover:text-ink">
                                ↗ {r.label}
                              </Link>
                            ) : (
                              <span className="text-ink/60">↗ {r.label}</span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const refs = (n.refs ?? []).filter(
                                  (x) => !(x.kind === r.kind && x.id === r.id),
                                );
                                setNote(n.id, {
                                  refs: refs.length ? refs : undefined,
                                  body: stripRefLine(n.body, r.label),
                                });
                              }}
                            >
                              Desligar
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </PagedList>
            )}
          </Section>
        </>
      ) : null}
    </div>
  );
}
