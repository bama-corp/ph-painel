import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../domain/authStore";
import {
  activeCompanies,
  archiveTransferDestinations,
  archivedCompanies,
  restoreTransferSources,
} from "../domain/companies";
import { KIND_LABEL, liquidityByEntity } from "../domain/engine";
import { navLinksFor, redirectIfHiddenCompany, visibleCompanies } from "../domain/labels";
import { formatOfflineBytes, formatOfflineWhen } from "../domain/offline";
import { monthLabel, parseKzInput } from "../domain/money";
import { useStore } from "../domain/store";
import type { CompanyId, EntityId } from "../domain/types";
import { AssistenteFab } from "../pages/Assistente";
import { useConfirm } from "./ConfirmDialog";

function SyncBadge() {
  const {
    syncStatus,
    syncError,
    pushNow,
    ready,
    offlineMeta,
    offlineLog,
    refreshOffline,
    state,
    downloadJson,
  } = useStore();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    refreshOffline();
    function onDoc(e: PointerEvent) {
      if (!panelRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    const t = window.setTimeout(() => document.addEventListener("pointerdown", onDoc), 0);
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("pointerdown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
    // Só ao abrir — refreshOffline muda a cada render do store
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!ready) return <span className="text-ink/35">A carregar BD…</span>;
  const label =
    syncStatus === "synced"
      ? "Neon · sync"
      : syncStatus === "saving"
        ? "A gravar…"
        : syncStatus === "loading"
          ? "A carregar…"
          : syncStatus === "offline"
            ? "Offline (local)"
            : "Erro sync";

  const lastMoves = state.movements.slice(0, 5);

  return (
    <div className="relative">
      <button
        type="button"
        title={syncError ?? "Consultar versão offline / forçar sync"}
        onClick={() => setOpen((v) => !v)}
        className={`min-h-10 tracking-wide sm:min-h-0 ${
          syncStatus === "error" || syncStatus === "offline" ? "text-rust" : "hover:text-ink"
        }`}
      >
        {label}
      </button>
      {open ? (
        <div
          ref={panelRef}
          className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-md border border-ink/12 bg-[rgb(var(--paper))] p-3 shadow-sm"
          role="dialog"
          aria-label="Versão offline"
        >
          <p className="font-display text-[0.95rem] tracking-tight text-ink">Offline local</p>
          <p className="mt-1 text-[0.72rem] leading-snug text-ink/50">
            Cada movimento grava já no browser. A BD (Neon) sincroniza a seguir.
          </p>

          <dl className="mt-3 space-y-1.5 text-[0.72rem]">
            <div className="flex justify-between gap-3">
              <dt className="text-ink/40">Última gravação</dt>
              <dd className="text-right text-ink/75">
                {formatOfflineWhen(offlineMeta.lastWriteAt)}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink/40">Tamanho</dt>
              <dd className="num text-ink/75">{formatOfflineBytes(offlineMeta.bytes)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink/40">Movimentos</dt>
              <dd className="num text-ink/75">{offlineMeta.movements}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink/40">Sync</dt>
              <dd className="text-ink/75">{label}</dd>
            </div>
          </dl>

          {offlineMeta.lastOccurrence ? (
            <div className="mt-3 border-t border-ink/8 pt-2.5">
              <p className="text-[0.62rem] font-medium uppercase tracking-[0.14em] text-ink/35">
                Última ocorrência
              </p>
              <p className="mt-1 text-[0.82rem] text-ink">{offlineMeta.lastOccurrence.label}</p>
              {offlineMeta.lastOccurrence.detail ? (
                <p className="mt-0.5 text-[0.7rem] text-ink/45">
                  {offlineMeta.lastOccurrence.detail}
                </p>
              ) : null}
              <p className="mt-0.5 text-[0.65rem] text-ink/35">
                {formatOfflineWhen(offlineMeta.lastOccurrence.at)}
              </p>
            </div>
          ) : null}

          {offlineLog.length > 0 ? (
            <div className="mt-3 border-t border-ink/8 pt-2.5">
              <p className="text-[0.62rem] font-medium uppercase tracking-[0.14em] text-ink/35">
                Histórico offline
              </p>
              <ul className="mt-1.5 max-h-36 space-y-1.5 overflow-y-auto">
                {offlineLog.slice(0, 12).map((o) => (
                  <li key={o.id} className="text-[0.72rem] leading-snug">
                    <span className="text-ink/80">{o.label}</span>
                    <span className="mt-0.5 block text-[0.62rem] text-ink/35">
                      {formatOfflineWhen(o.at)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {lastMoves.length > 0 ? (
            <div className="mt-3 border-t border-ink/8 pt-2.5">
              <p className="text-[0.62rem] font-medium uppercase tracking-[0.14em] text-ink/35">
                No snapshot actual
              </p>
              <ul className="mt-1.5 space-y-1">
                {lastMoves.map((m) => (
                  <li key={m.id} className="flex justify-between gap-2 text-[0.72rem]">
                    <span className="truncate text-ink/70">
                      {KIND_LABEL[m.kind] ?? m.kind}
                    </span>
                    <span className="num shrink-0 text-ink/55">
                      {m.amount.toLocaleString("pt-PT")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap gap-2 border-t border-ink/8 pt-2.5">
            <button
              type="button"
              className="min-h-8 rounded-full bg-ink px-3 text-[0.7rem] text-[rgb(var(--paper))]"
              onClick={() => void pushNow()}
            >
              Forçar sync
            </button>
            <button
              type="button"
              className="min-h-8 px-2 text-[0.7rem] text-ink/45 hover:text-ink"
              onClick={() => downloadJson()}
            >
              Exportar JSON
            </button>
          </div>
          {syncError ? <p className="mt-2 text-[0.68rem] text-rust">{syncError}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function CompaniesManagePanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    state,
    setCompanyHidden,
    addCompany,
    updateCompany,
    archiveCompany,
    restoreCompany,
    pushNow,
  } = useStore();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const panelRef = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<CompanyId | null>(null);
  const [editShort, setEditShort] = useState("");
  const [editFull, setEditFull] = useState("");
  const [newShort, setNewShort] = useState("");
  const [newFull, setNewFull] = useState("");
  const [formErr, setFormErr] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createProgress, setCreateProgress] = useState(0);
  const [createOk, setCreateOk] = useState<string | null>(null);
  const [archiveId, setArchiveId] = useState<CompanyId | null>(null);
  const [archiveDest, setArchiveDest] = useState<EntityId>("");
  const [restoreId, setRestoreId] = useState<CompanyId | null>(null);
  const [restoreAmount, setRestoreAmount] = useState("");
  const [restoreFrom, setRestoreFrom] = useState<EntityId>("");

  const active = activeCompanies(state);
  const archived = archivedCompanies(state);
  const archiveLive = archiveId ? liquidityByEntity(state, archiveId) : 0;
  const archiveDestinations = archiveId
    ? archiveTransferDestinations(state, archiveId)
    : [];
  const restoreCompanyRec = restoreId
    ? archived.find((c) => c.id === restoreId) ?? null
    : null;
  const restoreSources = restoreId ? restoreTransferSources(state, restoreId) : [];

  useEffect(() => {
    if (!open) return;
    function onDoc(e: PointerEvent) {
      if (creating) return;
      if (!panelRef.current?.contains(e.target as Node)) onClose();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !creating) onClose();
    }
    // Depois do pointer que abriu o painel — senão fecha logo ao clicar em Gerir
    const t = window.setTimeout(() => {
      document.addEventListener("pointerdown", onDoc);
    }, 0);
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("pointerdown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose, creating]);

  useEffect(() => {
    if (!open) {
      setEditingId(null);
      setShowCreate(false);
      setFormErr("");
      setCreating(false);
      setCreateProgress(0);
      setCreateOk(null);
      setArchiveId(null);
      setArchiveDest("");
      setRestoreId(null);
      setRestoreAmount("");
      setRestoreFrom("");
    }
  }, [open]);

  if (!open) return null;

  function startEdit(id: CompanyId, short: string, full: string) {
    setEditingId(id);
    setEditShort(short);
    setEditFull(full);
    setFormErr("");
    setShowCreate(false);
    setCreateOk(null);
  }

  function saveEdit() {
    if (!editingId) return;
    const r = updateCompany(editingId, { short: editShort, full: editFull });
    if (!r.ok) {
      setFormErr(r.reason);
      return;
    }
    setEditingId(null);
    setFormErr("");
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (creating) return;
    const short = newShort.trim();
    if (!short) {
      setFormErr("Indica o nome curto da empresa.");
      return;
    }
    setCreating(true);
    setFormErr("");
    setCreateOk(null);
    setCreateProgress(20);
    try {
      const r = addCompany({ short, full: newFull.trim() || undefined });
      if (!r.ok) {
        setFormErr(r.reason);
        return;
      }
      setCreateProgress(55);
      // Timeout — não bloquear a UI se o Neon estiver lento
      await Promise.race([
        pushNow(),
        new Promise<void>((resolve) => setTimeout(resolve, 8000)),
      ]);
      setCreateProgress(100);
      setCreateOk(short);
      setNewShort("");
      setNewFull("");
      await new Promise((resolve) => setTimeout(resolve, 350));
      setShowCreate(false);
      setCreateOk(null);
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : "Falha ao gravar a empresa.");
    } finally {
      setCreating(false);
      setCreateProgress(0);
    }
  }

  function beginArchive(id: CompanyId) {
    setFormErr("");
    setShowCreate(false);
    setEditingId(null);
    setRestoreId(null);
    const live = liquidityByEntity(state, id);
    const dests = archiveTransferDestinations(state, id);
    setArchiveId(id);
    setArchiveDest(live > 0.001 ? (dests[0]?.id ?? "") : "");
  }

  function beginRestore(id: CompanyId) {
    setFormErr("");
    setShowCreate(false);
    setEditingId(null);
    setArchiveId(null);
    const company = archived.find((c) => c.id === id);
    const suggested = company?.archivedSaldo ?? 0;
    const sources = restoreTransferSources(state, id);
    const preferred =
      (company?.archivedSaldoTo && sources.some((s) => s.id === company.archivedSaldoTo)
        ? company.archivedSaldoTo
        : sources.find((s) => s.live > 0.001)?.id) ??
      sources[0]?.id ??
      "";
    setRestoreId(id);
    setRestoreAmount(
      suggested > 0.001
        ? suggested.toLocaleString("pt-PT", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })
        : "",
    );
    setRestoreFrom(preferred);
  }

  async function confirmRestore() {
    if (!restoreId || !restoreCompanyRec) return;
    const amount = parseKzInput(restoreAmount) ?? 0;
    if (Number.isNaN(amount) || amount < 0) {
      setFormErr("Indica um saldo válido (0 para reactivar sem dinheiro).");
      return;
    }
    if (amount > 0.001 && !restoreFrom) {
      setFormErr("Escolhe de onde tirar o saldo.");
      return;
    }

    const fromLabel =
      restoreSources.find((s) => s.id === restoreFrom)?.short ?? restoreFrom;
    const ok = await confirm({
      eyebrow: "Empresas",
      title: `Reactivar ${restoreCompanyRec.short}?`,
      body:
        amount > 0.001
          ? `Repõe ${amount.toLocaleString("pt-PT")} Kz a partir de «${fromLabel}» (interempresa) e volta às tabs.`
          : "Volta às tabs sem trazer saldo. Histórico mantém-se.",
      confirmLabel: "Reactivar",
    });
    if (!ok) return;

    const r = restoreCompany(
      restoreId,
      amount > 0.001 ? { amount, transferFrom: restoreFrom } : { amount: 0 },
    );
    if (!r.ok) {
      setFormErr(r.reason);
      return;
    }
    setRestoreId(null);
    setRestoreAmount("");
    setRestoreFrom("");
  }

  async function confirmArchive() {
    if (!archiveId) return;
    const company = active.find((c) => c.id === archiveId);
    const short = company?.short ?? archiveId;
    const live = liquidityByEntity(state, archiveId);

    if (live > 0.001 && !archiveDest) {
      setFormErr("Escolhe para onde enviar o saldo.");
      return;
    }

    const destLabel =
      archiveDestinations.find((d) => d.id === archiveDest)?.short ?? archiveDest;
    const ok = await confirm({
      eyebrow: "Empresas",
      title: `Arquivar ${short}?`,
      body:
        live > 0.001
          ? `Saldo ${live.toLocaleString("pt-PT")} Kz vai para «${destLabel}» (interempresa). A empresa sai das tabs — podes reactivar depois.`
          : "Sai das tabs e menus. Histórico fica — podes reactivar depois.",
      confirmLabel: "Arquivar",
    });
    if (!ok) return;

    const r = archiveCompany(
      archiveId,
      live > 0.001 ? { transferTo: archiveDest } : undefined,
    );
    if (!r.ok) {
      setFormErr(r.reason);
      return;
    }
    const pathHit =
      pathname === `/e/${archiveId}` ||
      company?.path === pathname ||
      pathname === company?.path;
    setArchiveId(null);
    setArchiveDest("");
    if (pathHit) navigate("/eu", { replace: true });
  }

  return (
    <div
      ref={panelRef}
      className="absolute left-0 right-0 top-full z-40 mt-2 max-h-[70vh] overflow-y-auto rounded-md border border-ink/12 bg-[rgb(var(--paper))] p-3 shadow-sm sm:left-auto sm:right-0 sm:w-[22rem]"
      role="dialog"
      aria-label="Gerir empresas"
    >
      <p className="text-[0.7rem] leading-snug text-ink/45">
        Ocultar tira das tabs. Arquivar é soft-delete — os dados ficam.
      </p>

      {archiveId ? (
        <div className="mt-3 space-y-3 rounded-md border border-ink/10 bg-ink/[0.03] p-3">
          <p className="font-display text-[0.95rem] tracking-tight text-ink">
            Arquivar «{active.find((c) => c.id === archiveId)?.short ?? archiveId}»
          </p>
          {archiveLive > 0.001 ? (
            <>
              <p className="text-[0.75rem] leading-snug text-ink/55">
                Saldo vivo:{" "}
                <span className="tabular-nums text-ink">
                  {archiveLive.toLocaleString("pt-PT", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{" "}
                  Kz
                </span>
                . Para onde enviar?
              </p>
              <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Destino do saldo">
                {archiveDestinations.map((d) => (
                  <label
                    key={d.id}
                    className={`flex min-h-9 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-sm ${
                      archiveDest === d.id
                        ? "border-ink bg-ink text-[rgb(var(--paper))]"
                        : "border-ink/12 text-ink/70 hover:border-ink/30"
                    }`}
                  >
                    <input
                      type="radio"
                      name="archive-dest"
                      className="sr-only"
                      checked={archiveDest === d.id}
                      onChange={() => setArchiveDest(d.id)}
                    />
                    {d.short}
                  </label>
                ))}
              </div>
            </>
          ) : (
            <p className="text-[0.75rem] text-ink/55">Sem saldo vivo — só arquivar.</p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => void confirmArchive()}
              className="min-h-8 rounded-full bg-rust px-3 text-[0.7rem] text-[rgb(var(--paper))]"
            >
              Confirmar arquivo
            </button>
            <button
              type="button"
              onClick={() => {
                setArchiveId(null);
                setArchiveDest("");
                setFormErr("");
              }}
              className="min-h-8 px-2 text-[0.7rem] text-ink/45 hover:text-ink"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      <ul className="mt-3 space-y-2">
        {active.map((c) => {
          const hidden = (state.hiddenCompanyIds ?? []).includes(c.id);
          const editing = editingId === c.id;
          const archiving = archiveId === c.id;
          return (
            <li key={c.id} className="border-b border-ink/[0.06] pb-2 last:border-0">
              {editing ? (
                <div className="space-y-2">
                  <input
                    value={editShort}
                    onChange={(e) => setEditShort(e.target.value)}
                    placeholder="Nome curto"
                    className="w-full border-b border-ink/20 bg-transparent py-1 text-sm outline-none focus:border-ink"
                    aria-label="Nome curto"
                  />
                  <input
                    value={editFull}
                    onChange={(e) => setEditFull(e.target.value)}
                    placeholder="Nome completo (opcional)"
                    className="w-full border-b border-ink/15 bg-transparent py-1 text-sm outline-none focus:border-ink"
                    aria-label="Nome completo"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={saveEdit}
                      className="min-h-8 rounded-full bg-ink px-3 text-[0.7rem] text-[rgb(var(--paper))]"
                    >
                      Guardar
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="min-h-8 px-2 text-[0.7rem] text-ink/45 hover:text-ink"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-[0.95rem] tracking-tight text-ink">
                      {c.short}
                      {archiving ? (
                        <span className="ml-2 font-sans text-[0.65rem] text-rust">a arquivar…</span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={!hidden}
                      onClick={() => setCompanyHidden(c.id, !hidden)}
                      className={`min-h-8 shrink-0 rounded-full px-2.5 text-[0.65rem] tracking-wide ${
                        hidden
                          ? "bg-ink/5 text-ink/45 hover:text-ink"
                          : "bg-ink text-[rgb(var(--paper))]"
                      }`}
                    >
                      {hidden ? "Oculta" : "Visível"}
                    </button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[0.68rem] text-ink/40">
                    <button
                      type="button"
                      className="hover:text-ink"
                      onClick={() => startEdit(c.id, c.short, c.full)}
                    >
                      Renomear
                    </button>
                    <button
                      type="button"
                      className="hover:text-rust"
                      onClick={() => beginArchive(c.id)}
                      disabled={archiving}
                    >
                      Arquivar
                    </button>
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>

      {archived.length > 0 ? (
        <div className="mt-4 border-t border-ink/10 pt-3">
          <p className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/35">Arquivadas</p>
          {restoreId && restoreCompanyRec ? (
            <div className="mt-2 space-y-3 rounded-md border border-ink/10 bg-ink/[0.03] p-3">
              <p className="font-display text-[0.95rem] tracking-tight text-ink">
                Reactivar «{restoreCompanyRec.short}»
              </p>
              <label className="block space-y-1">
                <span className="text-[0.7rem] text-ink/45">
                  Saldo a repor
                  {restoreCompanyRec.archivedSaldo && restoreCompanyRec.archivedSaldo > 0.001
                    ? ` (tinha ${restoreCompanyRec.archivedSaldo.toLocaleString("pt-PT", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })} Kz)`
                    : ""}
                </span>
                <input
                  value={restoreAmount}
                  onChange={(e) => setRestoreAmount(e.target.value)}
                  inputMode="decimal"
                  placeholder="0,00"
                  className="w-full border-b border-ink/20 bg-transparent py-1 text-sm tabular-nums outline-none focus:border-ink"
                  aria-label="Saldo a repor"
                />
              </label>
              {(parseKzInput(restoreAmount) ?? 0) > 0.001 ? (
                <div className="space-y-1.5">
                  <p className="text-[0.7rem] text-ink/45">De onde tirar?</p>
                  <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Origem do saldo">
                    {restoreSources.map((s) => (
                      <label
                        key={s.id}
                        className={`flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 text-sm ${
                          restoreFrom === s.id
                            ? "border-ink bg-ink text-[rgb(var(--paper))]"
                            : "border-ink/12 text-ink/70 hover:border-ink/30"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="restore-from"
                            className="sr-only"
                            checked={restoreFrom === s.id}
                            onChange={() => setRestoreFrom(s.id)}
                          />
                          {s.short}
                        </span>
                        <span className="tabular-nums text-[0.7rem] opacity-70">
                          {s.live.toLocaleString("pt-PT", {
                            minimumFractionDigits: 0,
                            maximumFractionDigits: 0,
                          })}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-[0.75rem] text-ink/55">
                  0 Kz — reactiva sem trazer dinheiro.
                </p>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void confirmRestore()}
                  className="min-h-8 rounded-full bg-ink px-3 text-[0.7rem] text-[rgb(var(--paper))]"
                >
                  Confirmar reactivação
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRestoreId(null);
                    setRestoreAmount("");
                    setRestoreFrom("");
                    setFormErr("");
                  }}
                  className="min-h-8 px-2 text-[0.7rem] text-ink/45 hover:text-ink"
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : null}
          <ul className="mt-2 space-y-2">
            {archived.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2">
                <span className="text-sm text-ink/50">
                  {c.short}
                  {c.archivedSaldo && c.archivedSaldo > 0.001 ? (
                    <span className="ml-1.5 tabular-nums text-[0.65rem] text-ink/35">
                      · tinha{" "}
                      {c.archivedSaldo.toLocaleString("pt-PT", {
                        minimumFractionDigits: 0,
                        maximumFractionDigits: 0,
                      })}{" "}
                      Kz
                    </span>
                  ) : null}
                </span>
                <button
                  type="button"
                  onClick={() => beginRestore(c.id)}
                  disabled={restoreId === c.id}
                  className="min-h-8 text-[0.68rem] text-ink/45 hover:text-ink disabled:opacity-40"
                >
                  Reactivar
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-4 border-t border-ink/10 pt-3">
        {showCreate ? (
          <form onSubmit={(e) => void onCreate(e)} className="space-y-2" onClick={(e) => e.stopPropagation()}>
            <input
              value={newShort}
              onChange={(e) => setNewShort(e.target.value)}
              placeholder="Nome curto (ex. Nova Lda)"
              required
              disabled={creating}
              className="w-full border-b border-ink/20 bg-transparent py-1 text-sm outline-none focus:border-ink disabled:opacity-50"
            />
            <input
              value={newFull}
              onChange={(e) => setNewFull(e.target.value)}
              placeholder="Nome completo (opcional)"
              disabled={creating}
              className="w-full border-b border-ink/15 bg-transparent py-1 text-sm outline-none focus:border-ink disabled:opacity-50"
            />
            {creating || createProgress > 0 ? (
              <div className="space-y-1.5 pt-1" aria-live="polite">
                <div className="h-1.5 overflow-hidden rounded-full bg-ink/10">
                  <div
                    className="h-full rounded-full bg-ink transition-[width] duration-200 ease-out"
                    style={{ width: `${Math.max(createProgress, creating ? 8 : 0)}%` }}
                  />
                </div>
                <p className="text-[0.68rem] text-ink/45">
                  {createProgress >= 100
                    ? createOk
                      ? `«${createOk}» criada.`
                      : "Feito."
                    : createProgress >= 65
                      ? "A gravar na base…"
                      : "A criar empresa…"}
                </p>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={creating}
                className="min-h-8 rounded-full bg-ink px-3 text-[0.7rem] text-[rgb(var(--paper))] disabled:opacity-50"
              >
                {creating ? "A criar…" : "Criar"}
              </button>
              <button
                type="button"
                disabled={creating}
                onClick={() => {
                  setShowCreate(false);
                  setFormErr("");
                  setCreateOk(null);
                }}
                className="min-h-8 px-2 text-[0.7rem] text-ink/45 hover:text-ink disabled:opacity-50"
              >
                Cancelar
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setShowCreate(true);
              setEditingId(null);
              setFormErr("");
              setCreateOk(null);
            }}
            className="text-[0.75rem] text-ink/50 hover:text-ink"
          >
            + Empresa
          </button>
        )}
      </div>

      {formErr ? <p className="mt-2 text-[0.7rem] text-rust">{formErr}</p> : null}
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { state, setMonth, reset } = useStore();
  const confirm = useConfirm();
  const { user, logout, configured } = useAuth();
  const navigate = useNavigate();
  const onEu = pathname === "/eu";
  const navRef = useRef<HTMLElement>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const links = navLinksFor(state);
  const visibleCount = visibleCompanies(state).length;

  useEffect(() => {
    const dest = redirectIfHiddenCompany(pathname, state);
    if (dest) navigate(dest, { replace: true });
  }, [pathname, state, navigate]);

  useEffect(() => {
    const active = navRef.current?.querySelector(".nav-link-active, .app-seg-active");
    active?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [pathname]);

  async function onLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  const mobileTitle =
    links.find((l) =>
      l.to === "/eu" ? pathname === "/eu" || pathname === "/eu/" : pathname.startsWith(l.to),
    )?.label ?? "Finanças";

  const lede =
    onEu
      ? visibleCount === 0
        ? "Pessoal. Empresas ocultas — usa Gerir para as mostrar."
        : `Pessoal + ${visibleCount} empresa${visibleCount === 1 ? "" : "s"}. Um painel.`
      : `${1 + visibleCount} caixa${1 + visibleCount === 1 ? "" : "s"} · ${monthLabel(state.month)}`;

  return (
    <div className="min-h-screen">
      <header className="app-shell-header financas-app-header px-4 pt-5 sm:px-12 sm:pt-8 lg:px-16">
        <div className="mx-auto max-w-7xl">
          <div className="hidden items-end justify-between gap-4 sm:flex">
            <div className="flex min-w-0 flex-wrap items-end gap-x-4 gap-y-2">
              <NavLink
                to="/"
                className="brand inline-flex items-end gap-0.5 text-[1.85rem] text-ink transition-opacity hover:opacity-70 sm:-ml-0.5 sm:gap-1 sm:text-[2.35rem]"
                title="Voltar ao hub"
              >
                <span>PH</span>
                <img
                  src="/logo.png?v=3"
                  alt=""
                  width={48}
                  height={48}
                  className="-ml-0.5 mb-[0.08em] h-[1.05em] w-auto shrink-0 select-none"
                  decoding="async"
                />
              </NavLink>
              <span className="eyebrow mb-1.5">Finanças</span>
            </div>
          </div>

          <div className="flex items-start justify-between gap-3 sm:hidden">
            <div className="min-w-0">
              <p className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">Finanças</p>
              <h1 className="truncate font-display text-[1.45rem] font-semibold tracking-tight text-ink">
                {mobileTitle}
              </h1>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <label className="flex flex-col items-end gap-0.5 text-[0.65rem] text-ink/40">
                <span className="uppercase tracking-[0.14em]">Mês</span>
                <input
                  type="month"
                  value={state.month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="max-w-[9.5rem] border-b border-rule/60 bg-transparent py-1 text-base outline-none focus:border-ink"
                />
              </label>
              <div className="flex items-center gap-3 text-[0.7rem] text-ink/40">
                <SyncBadge />
                {configured && user ? (
                  <button type="button" onClick={() => void onLogout()} title={user.email}>
                    Sair
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="relative mt-4 sm:mt-5">
            <nav ref={navRef} className="app-seg-row sm:shell-nav" aria-label="Secções do painel">
              {links.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.to === "/eu"}
                  className={({ isActive }) =>
                    [
                      "app-seg sm:nav-link",
                      isActive ? "app-seg-active sm:nav-link-active" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")
                  }
                >
                  {l.label}
                </NavLink>
              ))}
              <button
                type="button"
                className={`app-seg app-seg-soft sm:nav-link shrink-0 ${
                  manageOpen ? "app-seg-active sm:nav-link-active" : ""
                }`}
                aria-expanded={manageOpen}
                aria-haspopup="dialog"
                onClick={() => setManageOpen((v) => !v)}
              >
                Gerir
              </button>
            </nav>
            <CompaniesManagePanel open={manageOpen} onClose={() => setManageOpen(false)} />
          </div>
        </div>

        <div className="mx-auto mt-4 hidden max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 sm:mt-6 sm:flex sm:gap-y-3">
          <span className="mark hidden sm:inline-block" aria-hidden />
          <span className="sep-line hidden min-w-[3rem] flex-1 sm:block" />
          <p className="app-shell-lede w-full text-[0.75rem] leading-snug text-ink/45 sm:w-auto sm:text-[0.78rem]">
            {lede}
          </p>
          <span className="sep-line hidden w-8 sm:block sm:flex-none" />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.72rem] text-ink/40">
            <label className="hidden items-center gap-2 sm:flex">
              <span className="uppercase tracking-[0.16em]">Mês</span>
              <input
                type="month"
                value={state.month}
                onChange={(e) => setMonth(e.target.value)}
                className="border-b border-rule/60 bg-transparent py-0.5 outline-none focus:border-ink"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                void confirm({
                  eyebrow: "Caderno",
                  title: "Repor o seed?",
                  body: "Volta ao snapshot de 19/08/2026. Os dados deste browser são apagados e a base é actualizada. Exporta o JSON no Caderno se quiseres guardar.",
                  confirmLabel: "Repor",
                }).then((ok) => {
                  if (ok) reset();
                });
              }}
              className="min-h-10 tracking-wide hover:text-ink sm:min-h-0"
            >
              Repor seed
            </button>
            <SyncBadge />
            {configured && user ? (
              <button
                type="button"
                onClick={() => void onLogout()}
                className="min-h-10 tracking-wide hover:text-ink sm:min-h-0"
                title={user.email}
              >
                Sair
              </button>
            ) : null}
          </div>
          <span className="mark mark-soft hidden sm:inline-block" aria-hidden />
        </div>
      </header>

      <main className="app-shell-main px-4 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] pt-4 sm:px-12 sm:pb-24 sm:pt-10 lg:px-16">
        {children}
      </main>
      <AssistenteFab />
    </div>
  );
}
