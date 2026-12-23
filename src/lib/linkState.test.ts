import { describe, expect, it } from "vitest";
import { linkStateOf, type LinkSource } from "./linkState";
import { matchesClauses, parseSearchQuery, type MatchNote } from "./searchQuery";

const n = (id: string, title: string, content = "", over: Partial<LinkSource> = {}): LinkSource => ({ id, title, content, ...over });

describe("linkStateOf (N4)", () => {
  it("łączy obie strony linku, także przez alias i nagłówek", () => {
    const s = linkStateOf([n("a", "Plan", "[[Budowa#Etap 1]]"), n("b", "Inna", "", { aliases: ["budowa"] }), n("c", "Sama")]);
    expect([...s.linked].sort()).toEqual(["a", "b"]);
    expect(s.dangling.size).toBe(0);
  });
  it("link donikąd nie łączy, a link do siebie nie jest ani połączeniem, ani pustym linkiem", () => {
    const s = linkStateOf([n("a", "Plan", "[[Nie ma]]"), n("b", "Ja", "[[Ja]]")]);
    expect([...s.dangling]).toEqual(["a"]);
    expect(s.linked.size).toBe(0);
  });
  it("prywatne i z kosza nie są celem linku", () => {
    const s = linkStateOf([n("a", "A", "[[B]] [[C]]"), n("b", "B", "", { locked: true }), n("c", "C", "", { trashed: true })]);
    expect(s.dangling.has("a")).toBe(true);
    expect(s.linked.size).toBe(0);
  });
});

describe("brak:linków i ma:pusty-link", () => {
  const notes = [n("a", "Plan", "[[Budowa]] [[Nie ma]]"), n("b", "Budowa"), n("c", "Sama"), n("d", "Prywatna", "", { locked: true })];
  const run = (q: string) => notes
    .filter((x) => matchesClauses({ ...x, labels: [], color: "default", folderId: null, reminder: null, pinned: false, updatedAt: 0 } as MatchNote, parseSearchQuery(q).clauses, { linkNotes: notes }))
    .map((x) => x.id);
  it("sieroty: bez prywatnych, których linków nie znamy", () => {
    expect(run("brak:linków")).toEqual(["c"]);
    expect(run("BRAK:linkow")).toEqual(["c"]);
  });
  it("puste linki", () => {
    expect(run("ma:pusty-link")).toEqual(["a"]);
  });
});
