import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  applyAccountOpening,
  applyAddMovement,
  applyAllocate,
  applyDistributeEntry,
  applyDeallocate,
  applyDeallocateAll,
  applyPartyOpening,
  applyPartyPayment,
  applyPartyCollection,
  partyOf,
  reconcileAccountBalance as applyReconcileAccountBalance,
  syncDeclaredSalary,
  type AllocateResult,
  type MovementResult,
  type OpeningEditResult,
} from "./engine";
import {
  formatOfflineBytes,
  formatOfflineWhen,
  readOfflineLog,
  readOfflineMeta,
  summarizeMovement,
  writeOfflineSnapshot,
  type OfflineMeta,
  type OfflineOccurrence,
} from "./offline";
import { downloadStateJson, exportStateJson, importStateJson, loadState, STORAGE_KEY } from "./persist";
import { fetchRemoteState, pushRemoteState } from "./remote";
import {
  applyPluralSummary,
  fetchPluralStatus,
  fetchPluralSummary,
  humanizePluralError,
  requestPluralServerSync,
} from "./pluralRemote";
import { seedState } from "./seed";
import {
  applySplitMethodRules,
  detectBudgetMethodId,
} from "./definicaoRules";
import { applyUpdateBankVaultItem } from "./bankVault";
import {
  applyAddCompany,
  applyArchiveCompany,
  applyRestoreCompany,
  applyUpdateCompany,
  type AddCompanyInput,
} from "./companies";
import type {
  AppState,
  BankVaultItem,
  BudgetBucket,
  BudgetLine,
  BudgetRules,
  CompanyId,
  CostNature,
  EntityId,
  IncomeSource,
  Movement,
  NotebookEntry,
  Party,
  RecurringCost,
  RoveClient,
} from "./types";
import { roundKz, uid } from "./money";

const BUDGET_BUCKETS: BudgetBucket[] = [
  "obrigacoes",
  "reserva",
  "investimento",
  "despesas",
  "lazer",
];

const COST_NATURES: CostNature[] = ["fixo", "variavel", "investimento", "retirada"];

function isBudgetBucket(v: string): v is BudgetBucket {
  return (BUDGET_BUCKETS as string[]).includes(v);
}

function isCostNature(v: string): v is CostNature {
  return (COST_NATURES as string[]).includes(v);
}

/** Sai da lista activa quando o saldo vivo chega a ~0 (histórico fica no Registo). */
function archivePartyIfSettled(state: AppState, partyId: string): AppState {
  const p = state.parties.find((x) => x.id === partyId);
  if (!p || p.role === "owner_current") return state;
  if (partyOf(state, partyId) > 0.001) return state;
  return {
    ...state,
    parties: state.parties.filter((x) => x.id !== partyId),
    removedPartyIds: [...new Set([...(state.removedPartyIds ?? []), partyId])],
  };
}

type PluralSyncInfo = {
  status: "idle" | "syncing" | "ok" | "error" | "off";
  at: string | null;
  error: string | null;
  linked: boolean;
};

type Store = {
  state: AppState;
  ready: boolean;
  syncStatus: "idle" | "loading" | "saving" | "synced" | "offline" | "error";
  syncError: string | null;
  pluralSync: PluralSyncInfo;
  syncPlural: () => Promise<{ ok: true } | { ok: false; reason: string }>;
  addMovement: (m: Omit<Movement, "id">) => MovementResult;
  /** Apaga um movimento (correcção). Os saldos recalculam-se a partir do ledger. */
  removeMovement: (id: string) => { ok: true } | { ok: false; reason: string };
  payParty: (opts: {
    partyId: string;
    accountId: string;
    amount: number;
    at?: string;
    note?: string;
  }) => MovementResult;
  collectParty: (opts: {
    partyId: string;
    accountId: string;
    amount: number;
    at?: string;
    note?: string;
  }) => MovementResult;
  setRules: (r: BudgetRules) => void;
  setBudgetMethod: (methodId: string) => { ok: true } | { ok: false; reason: string };
  setParty: (id: string, patch: Partial<Party>) => void;
  addParty: (p: Omit<Party, "id">) => { ok: true; id: string } | { ok: false; reason: string };
  removeParty: (id: string) => { ok: true } | { ok: false; reason: string };
  setAccountOpening: (id: string, opening: number) => void;
  /** Escreve o saldo do extracto: opening se sem ledger, senão ajuste auditado. */
  reconcileAccountBalance: (id: string, target: number) => OpeningEditResult;
  setClient: (id: string, patch: Partial<RoveClient>) => void;
  addClient: (c: Omit<RoveClient, "id">) => void;
  allocate: (parts: { envelopeId: string; amount: number }[]) => AllocateResult;
  deallocate: (parts: { envelopeId: string; amount: number }[]) => AllocateResult;
  deallocateAll: () => AllocateResult;
  distributeEntry: (amount: number) => AllocateResult;
  addIncomeSource: (draft: Omit<IncomeSource, "id">) => { ok: true; id: string } | { ok: false; reason: string };
  setIncomeSource: (id: string, patch: Partial<Omit<IncomeSource, "id">>) => void;
  removeIncomeSource: (id: string) => { ok: true } | { ok: false; reason: string };
  addBudgetLine: (draft: Omit<BudgetLine, "id">) => { ok: true; id: string } | { ok: false; reason: string };
  setBudgetLine: (id: string, patch: Partial<Omit<BudgetLine, "id">>) => void;
  removeBudgetLine: (id: string) => { ok: true } | { ok: false; reason: string };
  addRecurring: (draft: Omit<RecurringCost, "id">) => { ok: true; id: string } | { ok: false; reason: string };
  setRecurring: (id: string, patch: Partial<Omit<RecurringCost, "id">>) => void;
  removeRecurring: (id: string) => { ok: true } | { ok: false; reason: string };
  addNote: (n: Omit<NotebookEntry, "id">) => void;
  setNote: (id: string, patch: Partial<NotebookEntry>) => void;
  removeNote: (id: string) => void;
  reset: () => void;
  setMonth: (month: string) => void;
  /** Oculta/mostra empresa nas tabs e menus (não apaga dados). */
  setCompanyHidden: (id: CompanyId, hidden: boolean) => void;
  addCompany: (
    input: AddCompanyInput,
  ) => { ok: true; id: string } | { ok: false; reason: string };
  updateCompany: (
    id: CompanyId,
    patch: { short?: string; full?: string; lede?: string },
  ) => { ok: true } | { ok: false; reason: string };
  archiveCompany: (
    id: CompanyId,
    opts?: { transferTo?: EntityId },
  ) => { ok: true } | { ok: false; reason: string };
  restoreCompany: (
    id: CompanyId,
    opts?: { amount?: number; transferFrom?: EntityId },
  ) => { ok: true } | { ok: false; reason: string };
  setBankVaultItem: (
    bankId: string,
    itemId: string,
    patch: Partial<Omit<BankVaultItem, "id">>,
  ) => { ok: true } | { ok: false; reason: string };
  exportJson: () => string;
  downloadJson: () => void;
  importJson: (raw: string) => { ok: true } | { ok: false; reason: string };
  pushNow: () => Promise<void>;
  /** Meta da última gravação local (offline). */
  offlineMeta: OfflineMeta;
  /** Últimas ocorrências gravadas offline (movimentos, etc.). */
  offlineLog: OfflineOccurrence[];
  refreshOffline: () => void;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(loadState);
  const stateRef = useRef(state);
  stateRef.current = state;

  function commitState(next: AppState) {
    stateRef.current = next;
    setState(next);
  }
  const [ready, setReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<Store["syncStatus"]>("loading");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pluralSync, setPluralSync] = useState<PluralSyncInfo>({
    status: "idle",
    at: null,
    error: null,
    linked: false,
  });
  const skipPush = useRef(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingOccurrence = useRef<OfflineOccurrence | null>(null);
  const [offlineMeta, setOfflineMeta] = useState<OfflineMeta>(() => readOfflineMeta());
  const [offlineLog, setOfflineLog] = useState<OfflineOccurrence[]>(() => readOfflineLog());

  function refreshOffline() {
    setOfflineMeta(readOfflineMeta());
    setOfflineLog(readOfflineLog());
  }

  function persistLocal(next: AppState, occurrence?: OfflineOccurrence | null) {
    const occ = occurrence ?? pendingOccurrence.current;
    pendingOccurrence.current = null;
    const meta = writeOfflineSnapshot(next, occ ?? undefined);
    setOfflineMeta(meta);
    if (occ) setOfflineLog(readOfflineLog());
  }

  async function runPluralSync(): Promise<{ ok: true } | { ok: false; reason: string }> {
    setPluralSync((p) => ({ ...p, status: "syncing", error: null }));

    // Preferir sync no servidor (Neon) para não apagar receitas do webhook.
    const server = await requestPluralServerSync();
    if (server.ok) {
      const remote = await fetchRemoteState();
      if (remote.ok) {
        skipPush.current = true;
        setState(remote.state);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(remote.state));
        const at = new Date().toISOString();
        setPluralSync({ status: "ok", at, error: null, linked: true });
        return { ok: true };
      }
      const reason = humanizePluralError(remote.reason || "Snapshot remoto falhou após sync.");
      setPluralSync({ status: "error", at: null, error: reason, linked: true });
      return { ok: false, reason };
    }

    if (server.notConfigured) {
      setPluralSync({ status: "off", at: null, error: null, linked: false });
      return { ok: false, reason: server.reason };
    }

    // Fallback só se o endpoint /sync não existir (deploy antigo).
    const looksMissing =
      /404|not found|method not allowed/i.test(server.reason) ||
      /HTTP 404/i.test(server.reason);
    if (!looksMissing) {
      const reason = humanizePluralError(server.reason);
      setPluralSync({ status: "error", at: null, error: reason, linked: true });
      return { ok: false, reason };
    }

    const r = await fetchPluralSummary();
    if (!r.ok) {
      if (r.notConfigured) {
        setPluralSync({ status: "off", at: null, error: null, linked: false });
      } else {
        const reason = humanizePluralError(r.reason);
        setPluralSync({
          status: "error",
          at: null,
          error: reason,
          linked: true,
        });
      }
      return { ok: false, reason: humanizePluralError(r.reason) };
    }
    setState((s) => applyPluralSummary(s, r.summary));
    const at = new Date().toISOString();
    setPluralSync({ status: "ok", at, error: null, linked: true });
    return { ok: true };
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setSyncStatus("loading");
      const remote = await fetchRemoteState();
      if (cancelled) return;
      if (remote.ok) {
        setState(remote.state);
        persistLocal(remote.state);
        const pushed = await pushRemoteState(remote.state);
        setSyncStatus(pushed.ok ? "synced" : "offline");
        setSyncError(pushed.ok ? null : pushed.reason);
      } else if (remote.empty) {
        const local = loadState();
        setState(local);
        persistLocal(local);
        const pushed = await pushRemoteState(local);
        setSyncStatus(pushed.ok ? "synced" : "offline");
        setSyncError(pushed.ok ? null : pushed.reason);
      } else {
        const local = loadState();
        setState(local);
        persistLocal(local);
        setSyncStatus("offline");
        setSyncError(remote.reason);
      }
      skipPush.current = true;
      setReady(true);
      if (!cancelled) {
        const linked = await fetchPluralStatus();
        if (cancelled) return;
        if (linked) {
          setPluralSync((p) => ({ ...p, linked: true, status: "idle" }));
          void runPluralSync();
        } else {
          setPluralSync({ status: "off", at: null, error: null, linked: false });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    persistLocal(state);
    if (skipPush.current) {
      skipPush.current = false;
      return;
    }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      setSyncStatus("saving");
      const r = await pushRemoteState(state);
      if (r.ok) {
        setSyncStatus("synced");
        setSyncError(null);
      } else {
        setSyncStatus("error");
        setSyncError(r.reason);
      }
    }, 600);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [state, ready]);

  // Ao voltar ao separador: puxa Neon para ver receitas do webhook Plural.
  useEffect(() => {
    if (!ready) return;
    async function pullIfRemoteHasPluralPay() {
      const remote = await fetchRemoteState();
      if (!remote.ok) return;
      const localIds = new Set(stateRef.current.movements.map((m) => m.id));
      const hasNew = remote.state.movements.some(
        (m) => String(m.id || "").startsWith("plural-pay-") && !localIds.has(m.id),
      );
      if (!hasNew) return;
      skipPush.current = true;
      setState(remote.state);
      persistLocal(remote.state);
      setSyncStatus("synced");
    }
    function onVis() {
      if (document.visibilityState === "visible") void pullIfRemoteHasPluralPay();
    }
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
  }, [ready]);

  async function pushNow() {
    setSyncStatus("saving");
    const r = await pushRemoteState(stateRef.current);
    if (r.ok) {
      setSyncStatus("synced");
      setSyncError(null);
    } else {
      setSyncStatus("error");
      setSyncError(r.reason);
    }
  }

  const store: Store = {
    state,
    ready,
    syncStatus,
    syncError,
    pluralSync,
    syncPlural: runPluralSync,
    offlineMeta,
    offlineLog,
    refreshOffline,
    addMovement: (m) => {
      const result = applyAddMovement(stateRef.current, m, uid("m"));
      if (result.ok) {
        pendingOccurrence.current = summarizeMovement(result.movement);
        commitState(result.state);
      }
      return result;
    },
    removeMovement: (id) => {
      let result: { ok: true } | { ok: false; reason: string } = {
        ok: false,
        reason: "Estado indisponível.",
      };
      setState((s) => {
        const victim = s.movements.find((m) => m.id === id);
        if (!victim) {
          result = { ok: false, reason: "Movimento inexistente." };
          return s;
        }
        pendingOccurrence.current = {
          id: `occ-del-${id}`,
          at: new Date().toISOString(),
          label: `Apagado · ${summarizeMovement(victim).label}`,
          movementId: id,
          kind: victim.kind,
          amount: victim.amount,
        };
        result = { ok: true };
        return { ...s, movements: s.movements.filter((m) => m.id !== id) };
      });
      return result;
    },
    payParty: (opts) => {
      let result: MovementResult = { ok: false, reason: "Estado indisponível.", state };
      setState((s) => {
        result = applyPartyPayment(s, { ...opts, id: uid("m") });
        if (!result.ok) return s;
        if (result.ok) pendingOccurrence.current = summarizeMovement(result.movement);
        return archivePartyIfSettled(result.state, opts.partyId);
      });
      return result;
    },
    collectParty: (opts) => {
      let result: MovementResult = { ok: false, reason: "Estado indisponível.", state };
      setState((s) => {
        result = applyPartyCollection(s, { ...opts, id: uid("m") });
        if (!result.ok) return s;
        if (result.ok) pendingOccurrence.current = summarizeMovement(result.movement);
        return archivePartyIfSettled(result.state, opts.partyId);
      });
      return result;
    },
    setRules: (rules) =>
      setState((s) => ({
        ...s,
        rules,
        budgetMethodId: detectBudgetMethodId(rules),
      })),
    setBudgetMethod: (methodId) => {
      const applied = applySplitMethodRules(methodId);
      if (!applied.ok) return { ok: false as const, reason: applied.reason };
      setState((s) => ({
        ...s,
        rules: applied.rules,
        budgetMethodId: applied.methodId,
      }));
      return { ok: true as const };
    },
    setParty: (id, patch) =>
      setState((s) => {
        const { opening, ...rest } = patch;
        let next = s;
        if (opening !== undefined) {
          const r = applyPartyOpening(s, id, opening);
          if (r.ok) next = r.state;
        }
        if (Object.keys(rest).length === 0) return next;
        return {
          ...next,
          parties: next.parties.map((p) => (p.id === id ? { ...p, ...rest } : p)),
        };
      }),
    addParty: (draft) => {
      const name = draft.name.trim();
      if (!name) return { ok: false as const, reason: "Indica o nome." };
      if (draft.opening < 0) return { ok: false as const, reason: "Valor não pode ser negativo." };
      if (draft.ownership === "company") {
        return { ok: false as const, reason: "Parties empresa usam conta corrente — não este formulário." };
      }
      const id = uid("p");
      setState((s) => ({
        ...s,
        parties: [
          ...s.parties,
          {
            ...draft,
            id,
            name,
            opening: draft.opening || 0,
            unknown: draft.unknown ?? draft.opening === 0,
          },
        ],
      }));
      return { ok: true as const, id };
    },
    removeParty: (id) => {
      let result: { ok: true } | { ok: false; reason: string } = { ok: false, reason: "Estado indisponível." };
      setState((s) => {
        const p = s.parties.find((x) => x.id === id);
        if (!p) {
          result = { ok: false, reason: "Party inexistente." };
          return s;
        }
        if (p.role === "owner_current") {
          result = { ok: false, reason: "Conta corrente do proprietário não se remove aqui." };
          return s;
        }
        if (partyOf(s, id) > 0.001) {
          result = {
            ok: false,
            reason: "Saldo ainda positivo. Paga, recebe ou devolve até zerar — depois podes arquivar.",
          };
          return s;
        }
        // Saldo 0: arquivar. Movimentos ficam no registo; a party sai da lista.
        result = { ok: true };
        return {
          ...s,
          parties: s.parties.filter((x) => x.id !== id),
          removedPartyIds: [...new Set([...(s.removedPartyIds ?? []), id])],
        };
      });
      return result;
    },
    setAccountOpening: (id, opening) =>
      setState((s) => {
        const r = applyAccountOpening(s, id, opening);
        return r.ok ? r.state : s;
      }),
    reconcileAccountBalance: (id, target) => {
      const result = applyReconcileAccountBalance(stateRef.current, id, target);
      if (result.ok) commitState(result.state);
      return result;
    },
    setClient: (id, patch) =>
      setState((s) => ({
        ...s,
        roveClients: s.roveClients.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      })),
    addClient: (c) =>
      setState((s) => ({ ...s, roveClients: [...s.roveClients, { ...c, id: uid("c") }] })),
    allocate: (parts) => {
      const result = applyAllocate(stateRef.current, parts);
      if (result.ok) commitState(result.state);
      return result;
    },
    deallocate: (parts) => {
      const result = applyDeallocate(stateRef.current, parts);
      if (result.ok) commitState(result.state);
      return result;
    },
    deallocateAll: () => {
      const result = applyDeallocateAll(stateRef.current);
      if (result.ok) commitState(result.state);
      return result;
    },
    distributeEntry: (amount) => {
      const result = applyDistributeEntry(stateRef.current, amount);
      if (result.ok) commitState(result.state);
      return result;
    },
    addIncomeSource: (draft) => {
      const name = draft.name.trim();
      if (!name) return { ok: false as const, reason: "Indica o nome da fonte." };
      if (!(draft.amount > 0)) return { ok: false as const, reason: "Valor tem de ser positivo." };
      const origin = draft.origin === "empresa" ? "empresa" : "pessoal";
      if (origin === "empresa" && !draft.companyId) {
        return { ok: false as const, reason: "Escolhe a empresa de origem." };
      }
      const receiptMode = draft.receiptMode === "por_cliente" ? "por_cliente" : "fixo";
      const id = uid("inc");
      setState((s) =>
        syncDeclaredSalary({
          ...s,
          incomeSources: [
            ...(s.incomeSources ?? []),
            {
              id,
              name,
              amount: roundKz(draft.amount),
              active: draft.active !== false,
              frequency: draft.frequency ?? "mensal",
              origin,
              companyId: origin === "empresa" ? draft.companyId : undefined,
              receiptMode,
              paymentMethod:
                receiptMode === "fixo"
                  ? draft.paymentMethod?.trim() || undefined
                  : undefined,
              clientId:
                receiptMode === "por_cliente" ? draft.clientId?.trim() || undefined : undefined,
            },
          ],
        }),
      );
      return { ok: true as const, id };
    },
    setIncomeSource: (id, patch) =>
      setState((s) =>
        syncDeclaredSalary({
          ...s,
          incomeSources: (s.incomeSources ?? []).map((src) => {
            if (src.id !== id) return src;
            const next = { ...src, ...patch };
            if (patch.name !== undefined) next.name = patch.name.trim() || src.name;
            if (patch.amount !== undefined) next.amount = roundKz(patch.amount);
            if (patch.origin === "pessoal") next.companyId = undefined;
            if (patch.origin === "empresa" && !next.companyId) next.companyId = "cw";
            if (patch.receiptMode === "fixo") next.clientId = undefined;
            if (patch.receiptMode === "por_cliente") next.paymentMethod = undefined;
            if (patch.paymentMethod !== undefined) {
              next.paymentMethod = patch.paymentMethod.trim() || undefined;
            }
            if (patch.clientId !== undefined) {
              next.clientId = patch.clientId.trim() || undefined;
            }
            return next;
          }),
        }),
      ),
    removeIncomeSource: (id) => {
      let result: { ok: true } | { ok: false; reason: string } = { ok: false, reason: "Estado indisponível." };
      setState((s) => {
        const list = s.incomeSources ?? [];
        if (!list.some((x) => x.id === id)) {
          result = { ok: false, reason: "Fonte inexistente." };
          return s;
        }
        if (list.length <= 1) {
          result = { ok: false, reason: "Mantém pelo menos uma fonte de renda." };
          return s;
        }
        result = { ok: true };
        return syncDeclaredSalary({
          ...s,
          incomeSources: list.filter((x) => x.id !== id),
        });
      });
      return result;
    },
    addBudgetLine: (draft) => {
      const name = draft.name.trim();
      if (!name) return { ok: false as const, reason: "Indica o nome (ex. Renda, Internet)." };
      if (!isBudgetBucket(draft.bucket)) return { ok: false as const, reason: "Categoria inválida." };
      if (!(draft.amount >= 0)) return { ok: false as const, reason: "Valor inválido." };
      const id = uid("bl");
      const projectId = String(draft.projectId ?? "").trim();
      setState((s) => ({
        ...s,
        budgetLines: [
          ...(s.budgetLines ?? []),
          {
            id,
            bucket: draft.bucket,
            name,
            amount: roundKz(draft.amount),
            active: draft.active !== false,
            ...(projectId ? { projectId } : {}),
          },
        ],
      }));
      return { ok: true as const, id };
    },
    setBudgetLine: (id, patch) =>
      setState((s) => ({
        ...s,
        budgetLines: (s.budgetLines ?? []).map((line) => {
          if (line.id !== id) return line;
          const next = { ...line, ...patch };
          if (patch.name !== undefined) next.name = patch.name.trim() || line.name;
          if (patch.amount !== undefined) next.amount = roundKz(patch.amount);
          if (patch.bucket !== undefined && isBudgetBucket(patch.bucket)) next.bucket = patch.bucket;
          if (patch.projectId !== undefined) {
            const pid = String(patch.projectId ?? "").trim();
            if (pid) next.projectId = pid;
            else delete next.projectId;
          }
          return next;
        }),
      })),
    removeBudgetLine: (id) => {
      let result: { ok: true } | { ok: false; reason: string } = { ok: false, reason: "Estado indisponível." };
      setState((s) => {
        const list = s.budgetLines ?? [];
        if (!list.some((x) => x.id === id)) {
          result = { ok: false, reason: "Linha inexistente." };
          return s;
        }
        result = { ok: true };
        return { ...s, budgetLines: list.filter((x) => x.id !== id) };
      });
      return result;
    },
    addRecurring: (draft) => {
      const name = draft.name.trim();
      if (!name) return { ok: false as const, reason: "Indica o nome do custo." };
      if (!(draft.amount >= 0)) return { ok: false as const, reason: "Valor inválido." };
      if (!isCostNature(draft.nature)) return { ok: false as const, reason: "Natureza inválida." };
      const id = uid("rc");
      setState((s) => ({
        ...s,
        recurring: [
          ...(s.recurring ?? []),
          {
            id,
            entityId: draft.entityId,
            name,
            amount: roundKz(draft.amount),
            nature: draft.nature,
            product: draft.product,
            active: draft.active !== false,
          },
        ],
      }));
      return { ok: true as const, id };
    },
    setRecurring: (id, patch) =>
      setState((s) => ({
        ...s,
        recurring: (s.recurring ?? []).map((row) => {
          if (row.id !== id) return row;
          const next = { ...row, ...patch };
          if (patch.name !== undefined) next.name = patch.name.trim() || row.name;
          if (patch.amount !== undefined) next.amount = roundKz(patch.amount);
          if (patch.nature !== undefined && isCostNature(patch.nature)) next.nature = patch.nature;
          return next;
        }),
      })),
    removeRecurring: (id) => {
      let result: { ok: true } | { ok: false; reason: string } = { ok: false, reason: "Estado indisponível." };
      setState((s) => {
        const list = s.recurring ?? [];
        if (!list.some((x) => x.id === id)) {
          result = { ok: false, reason: "Custo inexistente." };
          return s;
        }
        result = { ok: true };
        return { ...s, recurring: list.filter((x) => x.id !== id) };
      });
      return result;
    },
    addNote: (n) =>
      setState((s) => ({ ...s, notes: [{ ...n, id: uid("n") }, ...s.notes] })),
    setNote: (id, patch) =>
      setState((s) => ({
        ...s,
        notes: s.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
      })),
    removeNote: (id) => setState((s) => ({ ...s, notes: s.notes.filter((n) => n.id !== id) })),
    reset: () => {
      localStorage.removeItem(STORAGE_KEY);
      const next = seedState();
      pendingOccurrence.current = {
        id: `occ-reset-${Date.now()}`,
        at: new Date().toISOString(),
        label: "Repor seed",
        detail: "Snapshot local reposto",
      };
      skipPush.current = false;
      setState(next);
    },
    setMonth: (month) => setState((s) => ({ ...s, month })),
    setCompanyHidden: (id, hidden) => {
      const s = stateRef.current;
      if (!(s.companies ?? []).some((c) => c.id === id)) return;
      const cur = new Set(s.hiddenCompanyIds ?? []);
      if (hidden) cur.add(id);
      else cur.delete(id);
      skipPush.current = false;
      commitState({ ...s, hiddenCompanyIds: [...cur] });
    },
    addCompany: (input) => {
      const r = applyAddCompany(stateRef.current, input);
      if (!r.ok) return { ok: false as const, reason: r.reason };
      skipPush.current = false;
      commitState(r.state);
      return { ok: true as const, id: r.id };
    },
    updateCompany: (id, patch) => {
      const r = applyUpdateCompany(stateRef.current, id, patch);
      if (!r.ok) return { ok: false as const, reason: r.reason };
      skipPush.current = false;
      commitState(r.state);
      return { ok: true as const };
    },
    archiveCompany: (id, opts) => {
      const r = applyArchiveCompany(stateRef.current, id, opts);
      if (!r.ok) return { ok: false as const, reason: r.reason };
      skipPush.current = false;
      commitState(r.state);
      return { ok: true as const };
    },
    restoreCompany: (id, opts) => {
      const r = applyRestoreCompany(stateRef.current, id, opts);
      if (!r.ok) return { ok: false as const, reason: r.reason };
      skipPush.current = false;
      commitState(r.state);
      return { ok: true as const };
    },
    setBankVaultItem: (bankId, itemId, patch) => {
      const s = stateRef.current;
      const bank = (s.bankVault ?? []).find((b) => b.id === bankId);
      if (!bank) return { ok: false as const, reason: "Banco inexistente." };
      if (!bank.items.some((i) => i.id === itemId)) {
        return { ok: false as const, reason: "Conta inexistente." };
      }
      skipPush.current = false;
      commitState({
        ...s,
        bankVault: applyUpdateBankVaultItem(s.bankVault ?? [], bankId, itemId, patch),
      });
      return { ok: true as const };
    },
    exportJson: () => exportStateJson(state),
    downloadJson: () => downloadStateJson(state),
    importJson: (raw) => {
      const r = importStateJson(raw);
      if (!r.ok) return { ok: false as const, reason: r.reason };
      skipPush.current = false;
      setState(r.state);
      return { ok: true as const };
    },
    pushNow,
  };

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export { formatOfflineBytes, formatOfflineWhen };
export type { OfflineMeta, OfflineOccurrence };

export function useStore() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("StoreProvider em falta");
  return ctx;
}
