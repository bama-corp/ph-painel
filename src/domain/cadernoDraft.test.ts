import { describe, expect, it } from "vitest";
import {
  CADERNO_DRAFT_KEY,
  composeDraftText,
  draftFromFab,
  draftFromPage,
  draftHasContent,
  parseCadernoDraft,
  readCadernoDraft,
  splitDraftText,
  writeCadernoDraft,
} from "./cadernoDraft";

function memoryStorage(init: Record<string, string> = {}): Storage {
  const data = { ...init };
  return {
    get length() {
      return Object.keys(data).length;
    },
    clear() {
      for (const k of Object.keys(data)) delete data[k];
    },
    getItem(key) {
      return data[key] ?? null;
    },
    key(i) {
      return Object.keys(data)[i] ?? null;
    },
    removeItem(key) {
      delete data[key];
    },
    setItem(key, value) {
      data[key] = String(value);
    },
  };
}

describe("cadernoDraft", () => {
  it("parte o texto do botão C em título e corpo", () => {
    expect(splitDraftText("Plano\n1. um\n2. dois")).toEqual({
      title: "Plano",
      body: "1. um\n2. dois",
    });
    expect(composeDraftText("Plano", "1. um")).toBe("Plano\n1. um");
  });

  it("o rascunho da página e o do botão C ficam iguais", () => {
    const fab = draftFromFab("Nota\ncorpo", [], null);
    const page = draftFromPage("Nota", "corpo", [], null);
    expect(fab.text).toBe(page.text);
    expect(page.title).toBe("Nota");
    expect(page.body).toBe("corpo");
  });

  it("grava e lê o rascunho", () => {
    const store = memoryStorage();
    const draft = draftFromFab("Ainda a escrever", [{ kind: "page", id: "tarefas", label: "Tarefas" }], null);
    writeCadernoDraft(draft, store);
    expect(store.getItem(CADERNO_DRAFT_KEY)).toBeTruthy();
    expect(readCadernoDraft(store).text).toBe("Ainda a escrever");
    expect(draftHasContent(readCadernoDraft(store))).toBe(true);
  });

  it("página sem título guarda o corpo à parte", () => {
    const page = draftFromPage("", "só o corpo", [], null);
    const parsed = parseCadernoDraft(page);
    expect(parsed.title).toBe("");
    expect(parsed.body).toBe("só o corpo");
    expect(parsed.text).toBe("só o corpo");
  });

  it("rascunho vazio sai do armazenamento", () => {
    const store = memoryStorage({ [CADERNO_DRAFT_KEY]: JSON.stringify({ text: "x" }) });
    writeCadernoDraft(parseCadernoDraft({ text: "  " }), store);
    expect(store.getItem(CADERNO_DRAFT_KEY)).toBeNull();
  });
});
