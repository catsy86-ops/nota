import { describe, expect, it } from "vitest";
import type { Note } from "@/lib/types/note";
import { blockBacklinks } from "./blockBacklinks";

const n = (id: string, title: string, content = "", over: Partial<Note> = {}) => ({ id, title, content, ...over }) as Note;

describe("blockBacklinks (N6)", () => {
  const plan = n("p", "Plan", "- **Rury** do łazienki ^rury\n\nTermin w maju ^termin", { aliases: ["Budowa"] });

  it("grupuje notatki po akapicie, w kolejności treści, także przez alias i osadzenie", () => {
    const got = blockBacklinks(plan, [
      n("a", "A", "[[Plan#^termin]] i [[Budowa#^RURY|tu]]"),
      n("b", "B", "![[plan#^rury]] [[Plan#^rury]]"),
    ]);
    expect(got).toEqual([
      { id: "RURY", text: "Rury do łazienki", refs: [{ id: "a", title: "A" }, { id: "b", title: "B" }] },
      { id: "termin", text: "Termin w maju", refs: [{ id: "a", title: "A" }] },
    ]);
  });
  it("usunięty akapit trafia na koniec bez tekstu", () => {
    const got = blockBacklinks(plan, [n("a", "A", "[[Plan#^nie-ma]] [[Plan#^termin]]")]);
    expect(got.map((b) => [b.id, b.text])).toEqual([["termin", "Termin w maju"], ["nie-ma", null]]);
  });
  it("pomija linki do nagłówków, z samej notatki, prywatnych i do innych notatek", () => {
    expect(blockBacklinks(plan, [
      n("p", "Plan", "[[Plan#^rury]]"), n("a", "A", "[[Plan#Rury]] [[Inna#^rury]]"), n("l", "L", "[[Plan#^rury]]", { locked: true }),
    ])).toEqual([]);
  });
});
