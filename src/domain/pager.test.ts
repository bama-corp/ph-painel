import { describe, expect, it } from "vitest";
import { addedIndex, clampPage, pageCount, pageOfIndex, pageSlots } from "./pager";

describe("pager", () => {
  it("conta páginas e nunca devolve zero", () => {
    expect(pageCount(0, 8)).toBe(1);
    expect(pageCount(8, 8)).toBe(1);
    expect(pageCount(9, 8)).toBe(2);
  });

  it("volta à última página quando a lista encolhe", () => {
    expect(clampPage(3, 2)).toBe(2);
    expect(clampPage(0, 2)).toBe(1);
  });

  it("encontra a página de um item", () => {
    expect(pageOfIndex(7, 8)).toBe(1);
    expect(pageOfIndex(8, 8)).toBe(2);
  });

  it("mostra todos os números até cinco e corta com reticências depois", () => {
    expect(pageSlots(1, 3)).toEqual([1, 2, 3]);
    expect(pageSlots(1, 9)).toEqual([1, 2, 3, null, 9]);
    expect(pageSlots(5, 9)).toEqual([1, null, 5, null, 9]);
    expect(pageSlots(9, 9)).toEqual([1, null, 7, 8, 9]);
  });

  it("qualquer página é alcançável e a actual aparece sempre", () => {
    for (let pages = 1; pages <= 12; pages++) {
      for (let page = 1; page <= pages; page++) {
        const slots = pageSlots(page, pages);
        expect(slots).toContain(page);
        expect(slots).toContain(1);
        expect(slots).toContain(pages);
        expect(slots.length).toBeLessThanOrEqual(5);
      }
    }
  });

  it("reconhece um item novo, mas não uma troca de lista", () => {
    expect(addedIndex(["a", "b"], ["a", "b", "c"])).toBe(2);
    expect(addedIndex(["a", "b"], ["c", "a", "b"])).toBe(0);
    expect(addedIndex(["a", "b"], ["a"])).toBe(-1);
    expect(addedIndex(["a", "b"], ["x", "y", "z"])).toBe(-1);
  });
});
