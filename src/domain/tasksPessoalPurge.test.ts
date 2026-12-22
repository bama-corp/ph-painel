import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  isEventTask,
  isPessoalPurgePending,
  isPessoalWorkTask,
  markPessoalPurged,
  PESSOAL_PURGE_KEY,
  stripPessoalWorkTasks,
  type Task,
} from "./tasks";

function mockLocalStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  };
}

function task(partial: Partial<Task> & Pick<Task, "id" | "entityId" | "title">): Task {
  return {
    note: "",
    status: "inbox",
    quadrant: "",
    focusToday: false,
    at: "2026-12-22",
    due: "",
    timeboxMin: 0,
    dayBlock: "",
    routineId: "",
    bundle: "",
    area: "",
    projectId: "",
    skillId: "",
    subtasks: [],
    updatedAt: "2026-12-22T00:00:00.000Z",
    ...partial,
  };
}

describe("limpeza Minhas tarefas", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: mockLocalStorage(),
      configurable: true,
    });
  });
  afterEach(() => {
    localStorage.removeItem(PESSOAL_PURGE_KEY);
  });

  it("distingue trabalho pessoal de eventos e de empresas", () => {
    const mine = task({ id: "a", entityId: "pessoal", title: "Ligar" });
    const event = task({ id: "b", entityId: "pessoal", title: "Almoço", bundle: "eventos" });
    const pds = task({ id: "c", entityId: "cw", title: "Caixa" });
    expect(isPessoalWorkTask(mine)).toBe(true);
    expect(isPessoalWorkTask(event)).toBe(false);
    expect(isEventTask(event)).toBe(true);
    expect(isPessoalWorkTask(pds)).toBe(false);
  });

  it("stripPessoalWorkTasks tira só Minhas, deixa eventos e empresas", () => {
    const list = [
      task({ id: "a", entityId: "pessoal", title: "Ligar" }),
      task({ id: "b", entityId: "pessoal", title: "Almoço", bundle: "eventos" }),
      task({ id: "c", entityId: "cw", title: "Caixa" }),
    ];
    const r = stripPessoalWorkTasks(list);
    expect(r.removedIds).toEqual(["a"]);
    expect(r.tasks.map((t) => t.id)).toEqual(["b", "c"]);
  });

  it("a flag de limpeza única começa pendente e fecha depois de markPessoalPurged", () => {
    expect(isPessoalPurgePending()).toBe(true);
    markPessoalPurged();
    expect(isPessoalPurgePending()).toBe(false);
  });
});
