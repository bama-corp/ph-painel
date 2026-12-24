import { describe, expect, it } from "vitest";
import { validateTaskInput } from "./db.mjs";

const task = (entityId) => validateTaskInput({ id: "1", title: "x", entityId, status: "inbox" });

describe("empresa de uma tarefa", () => {
  it("aceita as de origem e as criadas no painel", () => {
    for (const id of ["pessoal", "cw", "loja-do-ze", "empresa-2"]) expect(task(id).ok).toBe(true);
  });
  it("recusa vazio e texto estranho", () => {
    for (const id of ["", "Loja Zé", "a;drop", "-x"]) expect(task(id).ok).toBe(false);
  });
});