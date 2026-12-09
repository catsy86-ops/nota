import { describe, expect, it } from "vitest";
import { structuralShare } from "./structuralShare";

describe("structuralShare", () => {
  it("równa całość zwraca poprzedni obiekt", () => {
    const prev = { a: [1, { b: 2 }], c: null };
    expect(structuralShare(prev, { a: [1, { b: 2 }], c: null })).toBe(prev);
  });

  it("zmiana jednego elementu zachowuje referencje pozostałych", () => {
    const prev = { journal: [{ id: "1", t: "a" }, { id: "2", t: "b" }], sites: { x: { n: 1 } } };
    const next = structuralShare(prev, { journal: [{ id: "1", t: "a" }, { id: "2", t: "B" }], sites: { x: { n: 1 } } });
    expect(next).not.toBe(prev);
    expect(next.sites).toBe(prev.sites);
    expect(next.journal).not.toBe(prev.journal);
    expect(next.journal[0]).toBe(prev.journal[0]);
    expect(next.journal[1]).toEqual({ id: "2", t: "B" });
  });

  it("nowy klucz, usunięty klucz i inna długość tablicy to zmiana", () => {
    const prev: Record<string, unknown> = { a: 1, b: undefined };
    expect(structuralShare(prev, { a: 1, c: undefined })).not.toBe(prev);
    expect(structuralShare({ a: 1 }, { a: 1, b: 2 })).toEqual({ a: 1, b: 2 });
    const arr = [1, 2];
    expect(structuralShare(arr, [1, 2, 3])).toEqual([1, 2, 3]);
    expect(structuralShare(arr, [1])).toEqual([1]);
  });

  it("zmiana typu (tablica ↔ obiekt, obiekt ↔ prymityw) daje nową wartość", () => {
    expect(structuralShare([1], { 0: 1 })).toEqual({ 0: 1 });
    expect(structuralShare({ a: 1 }, null)).toBeNull();
    expect(structuralShare(null, { a: 1 })).toEqual({ a: 1 });
  });

  it("obiekty nie-zwykłe (np. Date) nie są porównywane w głąb", () => {
    const d = new Date(0);
    expect(structuralShare(new Date(0), d)).toBe(d);
  });
});
