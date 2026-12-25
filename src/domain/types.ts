/**
 * Âmbito no ledger: «pessoal» ou id de empresa (builtins cw/rove/picasso/ph ou slug criado).
 */
export type EntityId = string;

/** Id de empresa (nunca «pessoal»). */
export type CompanyId = string;

/** Tom visual partilhado por Mark, rails e headers. */
export type EntityTone = "ink" | "pine" | "copper" | "moss" | "clay";

/** Empresa no registo dinâmico (Finanças → Gerir). */
export type CompanyRecord = {
  id: CompanyId;
  short: string;
  full: string;
  /** Path canónico (ex. /pds, /e/minha-lda). */
  path: string;
  tone: EntityTone;
  lede?: string;
  /** Soft-delete: sai das tabs; ledger fica. */
  archived?: boolean;
  /** Saldo vivo transferido no arquivo (sugestão ao reactivar). */
  archivedSaldo?: number;
  /** Para onde foi o saldo no arquivo. */
  archivedSaldoTo?: EntityId;
};

/** @deprecated Prefer activeCompanyIds(state) de companies.ts */
export const COMPANIES: CompanyId[] = ["cw", "rove", "picasso", "ph"];

/** Classificação de ownership — nunca inferida só pelo entityId da conta. */
export type OwnershipClass = "own" | "custody" | "company";

/** Versão actual do schema persistido. */
export const SCHEMA_VERSION = 34;

/** Conta / cartão no cofre bancário (dados sensíveis — cifrados na nuvem em produção). */
export type BankVaultItem = {
  id: string;
  /** Ex. Conta 01 */
  label?: string;
  accountNumber?: string;
  iban?: string;
  nip?: string;
  cardNumber?: string;
  expiry?: string;
  securityCode?: string;
  /** Cartão, mesmo que ainda sem número. */
  card?: boolean;
};

export type BankVaultInstitution = {
  id: string;
  name: string;
  items: BankVaultItem[];
};

export type MovementKind =
  | "receita"
  | "despesa"
  | "transferencia"
  | "interempresa"
  | "investimento_proprietario"
  | "emprestimo_proprietario"
  | "prolabore"
  | "distribuicao"
  | "reembolso"
  | "despesa_pessoal_pela_empresa"
  | "alocacao"
  | "ajuste"
  | "pagamento_party"
  | "cobranca_party";

export type AccountKind = "banco" | "caixa" | "cofre" | "stand" | "cartao" | "aplicativo";

export type LiquidityAccount = {
  id: string;
  entityId: EntityId;
  name: string;
  kind: AccountKind;
  opening: number;
  /** ISO 4217. Em falta = AOA (Kz). */
  currency?: string;
  /** Onde o dinheiro está: VISA, Airtm, PayPal, PayPay… */
  app?: string;
};

export type Envelope = {
  id: string;
  name: string;
  purpose: string;
};

export type Party = {
  id: string;
  entityId: EntityId;
  name: string;
  side: "receber" | "pagar";
  opening: number;
  /** own = pessoal; custody = terceiros; company = relação empresa/proprietário */
  ownership: OwnershipClass;
  unknown?: boolean;
  linkedEntityId?: EntityId;
  /** Conta corrente do proprietário na empresa */
  role?: "owner_current";
  /**
   * Conta de liquidez onde este dinheiro (custódia) está fisicamente.
   * Só relevante para ownership=custody — permite mostrar «teu» vs «custódia» por conta.
   */
  heldInAccountId?: string;
};

/** Dívida, valor a receber ou custódia que chegou a zero. */
export type SettledParty = {
  id: string;
  party: Party;
  /** Total pago ou recebido até saldar. */
  paid: number;
  at: string;
};

export type Asset = {
  id: string;
  entityId: EntityId;
  name: string;
  value: number;
};

export type Endpoint =
  | { type: "liquidity"; id: string }
  | { type: "envelope"; id: string }
  | { type: "party"; id: string }
  | { type: "world" }
  | { type: "unallocated" };

export type CwCategory =
  | "jogos"
  | "impressoes"
  | "copias"
  | "trabalhos"
  | "manutencao"
  | "outros"
  | "por_classificar";

export type CostNature = "fixo" | "variavel" | "investimento" | "retirada";

export type Movement = {
  id: string;
  at: string;
  kind: MovementKind;
  amount: number;
  from: Endpoint;
  to: Endpoint;
  entityId: EntityId;
  otherEntityId?: EntityId;
  category?: CwCategory;
  costNature?: CostNature;
  method?: string;
  responsible?: string;
  note?: string;
  clientId?: string;
  envelopeId?: string;
  /** Id em Projectos. Opcional — gasto / movimento ligado a um projecto. */
  projectId?: string;
};

export type BudgetRules = {
  obrigacoes: number;
  reserva: number;
  investimento: number;
  despesas: number;
  lazer: number;
};

/** Chave de categoria orçamentária (= campo de BudgetRules). */
export type BudgetBucket = keyof BudgetRules;

/**
 * Linha de planeamento dentro de uma categoria (%).
 * Ex.: Obrigações → «Renda», «Internet», «Tuni». Não move dinheiro — é o inventário do tecto.
 */
export type BudgetLine = {
  id: string;
  bucket: BudgetBucket;
  name: string;
  amount: number;
  active: boolean;
  /** Id em Projectos. Vazio/ausente = linha geral. */
  projectId?: string;
};

export type RoveProduct = "netflix" | "iptv";

export type RoveStatus =
  | "ativo"
  | "vence_em_breve"
  | "em_atraso"
  | "suspenso"
  | "cancelado"
  | "potencial";

export type RoveClient = {
  id: string;
  name: string;
  product: RoveProduct;
  price: number;
  dueDay: number;
  status: RoveStatus;
  lastPayment: string | null;
  nextPayment: string | null;
};

export type RecurringCost = {
  id: string;
  entityId: EntityId;
  name: string;
  amount: number;
  nature: CostNature;
  product?: RoveProduct | "geral";
  /** Planeamento: se false, não entra no tecto / lucro esperado. */
  active: boolean;
};

export type Declared = {
  cwRevenueJuly: number;
  roveRevenue: number;
  roveProfit: number;
  /** Compat: espelho de plannedIncomeTotal (soma das fontes activas). */
  salary: number;
};

/** Frequência da ocorrência (o tecto mensal normaliza via monthlyEquivalent). */
export type IncomeFrequency =
  | "mensal"
  | "semanal"
  | "quinzenal"
  | "trimestral"
  | "anual"
  | "unica"
  | "variavel";

export type IncomeOrigin = "pessoal" | "empresa";

/** Fixo = valor + forma de pagamento; por_cliente = ligado a cliente (Plural ou nome livre). */
export type IncomeReceiptMode = "fixo" | "por_cliente";

export type CompanyEntityId = CompanyId;

/**
 * Fonte de renda pessoal planeada. Não é movimento — é planeamento.
 * `amount` = valor por ocorrência (ou estimativa mensal se `variavel`).
 */
export type IncomeSource = {
  id: string;
  name: string;
  amount: number;
  active: boolean;
  frequency: IncomeFrequency;
  origin: IncomeOrigin;
  /** Obrigatório quando origin === "empresa". */
  companyId?: CompanyEntityId;
  receiptMode: IncomeReceiptMode;
  /** Forma de recebimento quando receiptMode === "fixo". */
  paymentMethod?: string;
  /** Cliente Plural (ou id livre) quando receiptMode === "por_cliente". */
  clientId?: string;
};

export type CadernoModuleId = "financas" | "tarefas" | "projectos" | "experiencia" | "geral";

export type NotebookRefKind =
  | "movement"
  | "task"
  | "project"
  | "routine"
  | "skill"
  | "party"
  | "glossary"
  | "link"
  | "note";

export type NotebookRef = {
  kind: NotebookRefKind;
  id: string;
  label: string;
  href?: string;
};

export type NotebookEntry = {
  id: string;
  at: string;
  title: string;
  body: string;
  /** Módulo PH (notas partilhadas em todo o painel). */
  module?: CadernoModuleId;
  topicId?: string;
  refs?: NotebookRef[];
};

export type AppState = {
  schemaVersion: number;
  asOf: string;
  month: string;
  rules: BudgetRules;
  /** Método de divisão activo (`50-30-20`, `ph-bolsos`, `custom`, …). */
  budgetMethodId: string;
  accounts: LiquidityAccount[];
  envelopes: Envelope[];
  parties: Party[];
  assets: Asset[];
  movements: Movement[];
  roveClients: RoveClient[];
  recurring: RecurringCost[];
  /** Fontes de renda planeadas (GSA, freelance, …). Fonte de verdade do planeamento. */
  incomeSources: IncomeSource[];
  /** Linhas concretas por categoria (o que entra nos 30% de obrigações, etc.). */
  budgetLines: BudgetLine[];
  declared: Declared;
  notes: NotebookEntry[];
  /** Parties que o utilizador removeu — a migrate não as ressuscita a partir do seed. */
  removedPartyIds: string[];
  /** Histórico do que já foi saldado. */
  settledParties?: SettledParty[];
  /** Preferências e marcas dos outros módulos (ver cloudPrefs.ts). */
  prefs?: Record<string, unknown>;
  /**
   * Empresas ocultas na navegação e menus (UI).
   * Dados/ledger ficam; basta tirar o id para voltar a mostrar.
   */
  hiddenCompanyIds: CompanyId[];
  /** Registo de empresas (activas + arquivadas). */
  companies: CompanyRecord[];
  /** Cofre: N° conta, IBAN, NIP, cartões. */
  bankVault: BankVaultInstitution[];
};

export type AlertTone = "warn" | "bad" | "info";

export type Alert = {
  id: string;
  tone: AlertTone;
  text: string;
  href?: string;
};

export type Decision = {
  id: string;
  question: string;
  answer: string;
  detail: string;
  tone: AlertTone | "ok";
};
