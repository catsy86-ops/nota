import { describe, expect, it } from "vitest";
import { journalImageOrderIn, journalRefsIn, signatureRefsIn } from "./journalRefs";

const ref = (c: string) => c.repeat(64);
/** Dokument jak w Yjs, ale ze zwykłych map — funkcja przyjmuje typ strukturalny. */
const docOf = (maps: Record<string, Map<string, unknown>>) => ({ getMap: (name: string) => maps[name] ?? new Map() });

it("zdjęcie miernika przy obwodzie jest używane, ale nie jest podpisem", () => {
  const doc = docOf({ studyMeasure: new Map<string, unknown>([["c\u0001s1\u0001o1", { id: "o1", photo: ref("a") }], ["h\u0001s1", { signature: { image: ref("b") } }]]) });
  expect([...journalRefsIn(doc)].sort()).toEqual([ref("a"), ref("b")]);
  expect([...signatureRefsIn(doc)]).toEqual([ref("b")]);
});

describe("journalImageOrderIn (P0.2)", () => {
  it("najpierw budowy nie w archiwum, w każdej grupie od zdjęć miernika i najnowszego wpisu, bez powtórzeń", () => {
    const doc = docOf({
      studySites: new Map<string, unknown>([["stara", { archived: 1_700_000_000_000 }], ["nowa", {}]]),
      studyJournal: new Map<string, unknown>([
        ["e1", { at: 100, siteId: "nowa", images: [ref("a")] }],
        ["e2", { at: 300, siteId: "stara", images: [ref("b")] }],
        ["e3", { at: 200, siteId: "nowa", images: [ref("c"), ref("a")], after: [ref("d")] }],
        ["e4", { at: 50, site: "Bez karty", images: [ref("e")] }],
      ]),
      studyMeasure: new Map<string, unknown>([["c\u0001stara\u0001o1", { photo: ref("8") }], ["c\u0001nowa\u0001o2", { photo: ref("9") }]]),
    });
    expect(journalImageOrderIn(doc)).toEqual([ref("9"), ref("c"), ref("a"), ref("d"), ref("e"), ref("8"), ref("b")]);
  });
});
