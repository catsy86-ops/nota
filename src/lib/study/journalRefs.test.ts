import { describe, expect, it } from "vitest";
import { journalImageOrderIn } from "./journalRefs";

const ref = (c: string) => c.repeat(64);
/** Dokument jak w Yjs, ale ze zwykłych map — funkcja przyjmuje typ strukturalny. */
const docOf = (maps: Record<string, Map<string, unknown>>) => ({ getMap: (name: string) => maps[name] ?? new Map() });

describe("journalImageOrderIn (P0.2)", () => {
  it("najpierw budowy nie w archiwum, w każdej grupie od najnowszego wpisu, bez powtórzeń", () => {
    const doc = docOf({
      studySites: new Map<string, unknown>([["stara", { archived: 1_700_000_000_000 }], ["nowa", {}]]),
      studyJournal: new Map<string, unknown>([
        ["e1", { at: 100, siteId: "nowa", images: [ref("a")] }],
        ["e2", { at: 300, siteId: "stara", images: [ref("b")] }],
        ["e3", { at: 200, siteId: "nowa", images: [ref("c"), ref("a")], after: [ref("d")] }],
        ["e4", { at: 50, site: "Bez karty", images: [ref("e")] }],
      ]),
    });
    expect(journalImageOrderIn(doc)).toEqual([ref("c"), ref("a"), ref("d"), ref("e"), ref("b")]);
  });
});
