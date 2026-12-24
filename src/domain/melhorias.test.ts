import { beforeEach, describe, expect, it } from "vitest";
import { buildBackupJson, compareBackup, keepBeforeImport, parseBackup, readBeforeImport, restoreLists } from "./backup";
import { loadChat, saveChat } from "./chatLog";
import { PREF_CHECKLIST, PREF_ROADMAP, readPrefs, writePrefs } from "./cloudPrefs";
import { mergePrefs } from "./mergeState";
import { breakAfter, loadPomodoro, savePomodoro, secondsLeft, workSeconds } from "./pomodoro";
import { projectMoney } from "./projectStats";
import { historyCells, recordRoutineDays, routineStreak } from "./routineHistory";
import { createRoutine, type Weekday } from "./routines";
import { seedState } from "./seed";
import { dropDeletedElsewhere, pendingCount, settleSent } from "./syncLists";
import { createTask, nextOccurrence, TASKS_STORAGE_KEY, type Task } from "./tasks";
import { interpretTasksChat } from "./tasksAssist";

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

let store: MemoryStorage;
beforeEach(() => {
  store = new MemoryStorage();
});

const task = (over: Partial<Task> = {}): Task => ({
  ...createTask({ entityId: "pessoal", title: "Renda" }, "2026-12-01"),
  ...over,
});

describe("preferências na nuvem", () => {
  it("junta mapas entrada a entrada", () => {
    const base = { [PREF_CHECKLIST]: { a: true } };
    const got = mergePrefs(
      base,
      { [PREF_CHECKLIST]: { a: true, b: true } },
      { [PREF_CHECKLIST]: { a: true, c: true } },
    );
    expect(got[PREF_CHECKLIST]).toEqual({ a: true, b: true, c: true });
  });

  it("um roadmap fica inteiro: ganha o deste aparelho se mudou aqui", () => {
    const got = mergePrefs(
      { [PREF_ROADMAP]: { v: 1 } },
      { [PREF_ROADMAP]: { v: 2, meu: 1 } },
      { [PREF_ROADMAP]: { v: 3, outro: 1 } },
    );
    expect(got[PREF_ROADMAP]).toEqual({ v: 2, meu: 1 });
  });

  it("escreve só quando muda e apaga o que já não existe", () => {
    expect(writePrefs({ [PREF_CHECKLIST]: { a: 1 } }, store)).toBe(true);
    expect(writePrefs({ [PREF_CHECKLIST]: { a: 1 } }, store)).toBe(false);
    expect(readPrefs(store)).toEqual({ [PREF_CHECKLIST]: { a: 1 } });
    expect(writePrefs({}, store)).toBe(true);
    expect(readPrefs(store)).toEqual({});
  });
});

describe("listas entre aparelhos", () => {
  it("tira o que foi apagado noutro lado, mas não o que está por enviar", () => {
    const local = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(dropDeletedElsewhere(local, [{ id: "a" }], new Set(["c"]))).toEqual([{ id: "a" }, { id: "c" }]);
    expect(dropDeletedElsewhere(local, [], new Set())).toEqual(local);
  });

  it("não perde o que mudou durante o envio", () => {
    const sent = [
      { id: "a", updatedAt: "1", t: "A" },
      { id: "b", updatedAt: "1", t: "B" },
    ];
    const now = [{ id: "a", updatedAt: "2", t: "A novo" }, sent[1]!];
    const saved = sent.map((r) => ({ ...r, updatedAt: "9" }));
    const got = settleSent(now, sent, saved);
    expect(got.done).toEqual(["b"]);
    expect(got.list).toEqual([now[0], saved[1]]);
  });

  it("conta o que falta enviar", () => {
    store.setItem("ph-x-dirty-v1", '["a","b"]');
    store.setItem("ph-x-pending-delete-v1", '["c"]');
    expect(pendingCount("ph-x", store)).toBe(3);
    expect(pendingCount("ph-y", store)).toBe(0);
  });
});

describe("cópia de segurança", () => {
  it("vai e volta com tudo", () => {
    const state = seedState();
    store.setItem(TASKS_STORAGE_KEY, JSON.stringify([task({ id: "t1" })]));
    const r = parseBackup(buildBackupJson(state, store));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.lists?.tarefas.map((t) => t.id)).toEqual(["t1"]);
    expect(r.backup.finance.movements.length).toBe(state.movements.length);
    const row = compareBackup(state, r.backup, store).find((c) => c.label === "Tarefas");
    expect(row).toEqual({ label: "Tarefas", now: 1, file: 1 });
  });

  it("aceita o ficheiro antigo e recusa lixo", () => {
    const old = parseBackup(JSON.stringify(seedState()));
    expect(old.ok && old.backup.lists).toBeNull();
    expect(parseBackup("isto não é json").ok).toBe(false);
  });

  it("anular a importação repõe a lista exacta e marca o resto para apagar", () => {
    const state = seedState();
    store.setItem(TASKS_STORAGE_KEY, JSON.stringify([task({ id: "antes" })]));
    expect(keepBeforeImport(state, store)).toBe(true);
    store.setItem(TASKS_STORAGE_KEY, JSON.stringify([task({ id: "importada" })]));
    restoreLists(readBeforeImport(store)!.lists!, { exact: true }, store);
    const ids = (JSON.parse(store.getItem(TASKS_STORAGE_KEY)!) as Task[]).map((t) => t.id);
    expect(ids).toEqual(["antes"]);
    expect(JSON.parse(store.getItem("ph-tarefas-pending-delete-v1")!)).toEqual(["importada"]);
  });
});

describe("tarefas que se repetem", () => {
  it("salta para o primeiro prazo depois de hoje", () => {
    const next = nextOccurrence(task({ id: "r", due: "2026-12-01", repeat: "semanal" }), "2026-12-23");
    expect(next?.due).toBe("2026-12-29");
    expect(next?.id).toBe("r~2026-12-29");
    expect(next?.status).toBe("para_fazer");
  });

  it("mensal no dia 31 fica no último dia do mês curto", () => {
    expect(nextOccurrence(task({ due: "2027-01-31", repeat: "mensal" }), "2027-01-31")?.due).toBe("2027-02-28");
  });

  it("sem repetição não cria nada", () => {
    expect(nextOccurrence(task(), "2026-12-23")).toBeNull();
  });
});

describe("histórico da rotina", () => {
  // 2026-12-23 é quarta (2), a véspera é terça (1).
  const r = (id: string, weekday: Weekday, doneYmd = "") => ({
    ...createRoutine({ id, entityId: "pessoal", title: id, weekday }),
    doneYmd,
  });

  it("escreve o dia de hoje e os anteriores", () => {
    const got = recordRoutineDays([], [r("a", 2, "2026-12-23"), r("b", 2), r("c", 1, "2026-12-22")], "2026-12-23");
    expect(got).toEqual([
      { id: "2026-12-23", total: 2, done: ["a"] },
      { id: "2026-12-22", total: 1, done: ["c"] },
    ]);
    expect(recordRoutineDays(got, [r("a", 2, "2026-12-23"), r("b", 2), r("c", 1, "2026-12-22")], "2026-12-23")).toBe(got);
  });

  it("conta dias seguidos sem castigar o dia que ainda corre", () => {
    const h = [
      { id: "2026-12-23", total: 4, done: [] },
      { id: "2026-12-22", total: 2, done: ["a"] },
      { id: "2026-12-21", total: 2, done: ["a", "b"] },
      { id: "2026-12-20", total: 4, done: ["a"] },
    ];
    expect(routineStreak(h, "2026-12-23")).toBe(2);
  });

  it("a grelha começa à segunda e acaba hoje", () => {
    const cells = historyCells([], "2026-12-23");
    expect(cells.at(-1)?.ymd).toBe("2026-12-23");
    const [y, m, d] = cells[0]!.ymd.split("-").map(Number);
    expect(new Date(y!, m! - 1, d!).getDay()).toBe(1);
  });
});

describe("pomodoro", () => {
  it("o tempo vem da hora de fim", () => {
    expect(secondsLeft(100_000, 40_500)).toBe(60);
    expect(secondsLeft(100_000, 200_000)).toBe(0);
    expect(workSeconds({ timeboxMin: 50 })).toBe(3000);
    expect(breakAfter(3).mode).toBe("break");
    expect(breakAfter(4).mode).toBe("long");
  });

  it("sobrevive a recarregar; uma sessão velha não volta", () => {
    const s = { floating: true, mode: "work" as const, endAt: 1_000_000, left: 0, cycles: 2, taskId: "t", endPrompt: null };
    savePomodoro(s, store);
    expect(loadPomodoro(900_000, store).endAt).toBe(1_000_000);
    const old = loadPomodoro(1_000_000 + 3 * 60 * 60 * 1000, store);
    expect(old.endAt).toBeNull();
    expect(old.taskId).toBe("t");
  });
});

describe("Auto", () => {
  it("pergunta qual quando há várias, e não quando o título é exacto", () => {
    const list = [task({ id: "1", title: "Preçário" }), task({ id: "2", title: "Preçário PDS novo", due: "2026-12-30" })];
    const exact = interpretTasksChat("marca preçário como feita", list);
    expect(exact.type).toBe("fresh");
    const many = interpretTasksChat("marca preç como feita", list);
    expect(many.type).toBe("clarify");
    if (many.type === "clarify") expect(many.options[1]?.label).toContain("prazo 2026-12-30");
  });

  it("guarda a conversa, mas uma proposta por confirmar já não se confirma", () => {
    const welcome = { id: "w", kind: "welcome", text: "olá" };
    saveChat("k", [welcome, { id: "1", kind: "user", text: "paguei 10" }, { id: "2", kind: "proposal", text: "Despesa", status: "pending", proposal: {} }], store);
    const got = loadChat<{ id: string; kind: string; text: string; status?: string; proposal?: unknown }>("k", welcome, store);
    expect(got.map((m) => m.id)).toEqual(["w", "1", "2"]);
    expect(got[2]?.status).toBe("skipped");
    expect(got[2]?.proposal).toBeUndefined();
  });
});

describe("dinheiro por projecto", () => {
  it("soma o que entrou, saiu e está orçamentado", () => {
    const state = seedState();
    const base = { at: "2026-12-01", entityId: "pessoal", from: { type: "world" }, to: { type: "world" } } as const;
    const got = projectMoney(
      {
        movements: [
          { ...base, id: "1", kind: "despesa", amount: 300, projectId: "p" },
          { ...base, id: "2", kind: "receita", amount: 1000, projectId: "p" },
          { ...base, id: "3", kind: "despesa", amount: 50 },
          ...state.movements,
        ],
        budgetLines: [{ id: "l", bucket: "lazer", name: "x", amount: 70, active: true, projectId: "p" }],
      },
      "p",
    );
    expect([got.saiu, got.entrou, got.orcado, got.moves.length]).toEqual([300, 1000, 70, 2]);
  });
});
