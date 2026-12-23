import { describe, expect, it } from "vitest";
import { retypePreview, retypePropDef, retypeValue, type PropDef, type PropType } from "./noteProps";
import { createYjsStore } from "./yjsStore";
import type { Note } from "@/lib/types/note";

const def = (type: PropType, options?: string[]): PropDef => ({ id: "p", name: "Pole", type, order: 0, ...(options ? { options } : {}) });

describe("zmiana typu pola (N7)", () => {
  it("przelicza to, co było widać: tekst z przecinkiem na liczbę i z powrotem", () => {
    expect(retypeValue(def("text"), def("number"), "12,5")).toBe(12.5);
    expect(retypeValue(def("number"), def("text"), 12.5)).toBe("12,5");
    expect(retypeValue(def("checkbox"), def("text"), 1)).toBe("Tak");
    expect(retypeValue(def("text"), def("number"), "dużo")).toBeUndefined();
    expect(retypeValue(def("text"), def("date"), "2026-02-30")).toBeUndefined();
  });

  it("tekst → wybór: opcje powstają z wpisanych wartości, bez powtórzeń", () => {
    expect(retypePropDef(def("text"), "select", ["Nowe", "Gotowe", "Nowe"])?.options).toEqual(["Nowe", "Gotowe"]);
    expect(retypePropDef(def("text"), "multi", ["a, b", "b"])?.options).toEqual(["a", "b"]);
    expect(retypePropDef(def("select", ["X"]), "multi", ["X"])?.options).toEqual(["X"]);
  });

  it("dat liczonych z notatki nie da się zmienić ani wybrać", () => {
    expect(retypePropDef(def("created"), "text", [])).toBeNull();
    expect(retypePropDef(def("text"), "updated", [])).toBeNull();
  });

  it("podgląd liczy pasujące i niepasujące, pomija notatki bez wartości", () => {
    expect(retypePreview(def("text"), "number", [{ props: { p: "1" } }, { props: { p: "x" } }, { props: {} }, {}])).toEqual({ fit: 1, unfit: 1 });
  });

  it("w dokumencie: jedna transakcja, wartość niepasująca zostaje i wraca po przywróceniu typu", () => {
    const store = createYjsStore(`retype-${crypto.randomUUID()}`);
    const note = (id: string, value: string) => ({
      id, title: id, content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null, labels: [], reminder: null,
      priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1, props: { p: value },
    }) as Note;
    store.upsertPropDef(def("text"));
    store.upsertNote(note("a", "12"));
    store.upsertNote(note("b", "około 5"));
    let updates = 0;
    const props = () => Object.fromEntries(store.projectNotes().map((n) => [n.id, n.props?.p]));
    const doc = store.propDefsMap.doc!;
    doc.on("update", () => { updates++; });

    expect(store.changePropType("p", "number")).toBe(true);
    expect(updates).toBe(1);
    expect(store.projectPropDefs()[0].type).toBe("number");
    expect(props()).toEqual({ a: 12, b: "około 5" });

    store.changePropType("p", "text");
    expect(props()).toEqual({ a: "12", b: "około 5" });
    expect(store.changePropType("brak", "text")).toBe(false);
  });
});
