import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { DEFAULT_CHECK_ITEMS, enterKey, enterSite, leaveKey, leaveSite, recordKey, reopenCheck, toggleCheck, unleaveSite } from "./entryCheck";
import { createYEntryCheck } from "./yEntryCheck";

describe("lista przed wejściem — dokument Yjs", () => {
  const pair = () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    a.on("update", (u: Uint8Array) => Y.applyUpdate(b, u));
    b.on("update", (u: Uint8Array) => Y.applyUpdate(a, u));
    return [createYEntryCheck(a), createYEntryCheck(b)] as const;
  };

  it("bez własnej listy daje domyślną; własna przechodzi na drugi telefon", () => {
    const [a, b] = pair();
    expect(a.get().lists.hydraulik).toEqual({ custom: false, items: DEFAULT_CHECK_ITEMS });
    a.setItems([{ id: "k-1", text: "Klucz" }]);
    expect(b.get().lists.hydraulik).toMatchObject({ custom: true, items: [{ id: "k-1", text: "Klucz" }] });
    b.setItems(null);
    expect(a.get().lists.hydraulik.custom).toBe(false);
  });

  it("każda branża ma swoją listę; kopia niesie obie, a lista hydraulika leży tam, gdzie dawniej", () => {
    const doc = new Y.Doc();
    const a = createYEntryCheck(doc);
    a.setItems([{ id: "k-1", text: "Klucz" }]);
    a.setItems([{ id: "k-2", text: "Próbnik napięcia" }], "elektryk");
    expect(a.get().lists.hydraulik.items).toEqual([{ id: "k-1", text: "Klucz" }]);
    expect(a.get().lists.elektryk).toEqual({ custom: true, items: [{ id: "k-2", text: "Próbnik napięcia" }] });
    const c = createYEntryCheck(new Y.Doc());
    c.mergeDump(JSON.parse(JSON.stringify(a.dump())));
    expect(c.get().lists).toEqual(a.get().lists);
    a.setItems(null, "elektryk");
    expect(a.get().lists.elektryk.custom).toBe(false);
    expect(a.get().lists.hydraulik.custom).toBe(true);
  });

  it("odhaczenia różnych budów scalają się, a stare dni wypadają", () => {
    const [a, b] = pair();
    a.setRecord({ site: "s1", day: "2026-01-02", done: ["ochrona"] });
    b.setRecord({ site: "s2", day: "2026-10-22", done: ["rece"], at: 5 });
    a.setRecord({ site: "s1", day: "2026-10-22", done: ["ochrona"] });
    const keys = [...b.get().records.values()].map((r) => `${r.site}/${r.day}`).sort();
    expect(keys).toEqual(["s1/2026-10-22", "s2/2026-10-22"]);
  });

  it("kopia: scala bez nadpisywania tego, co już jest", () => {
    const [a] = pair();
    a.setItems([{ id: "k-1", text: "Klucz" }]);
    a.setRecord({ site: "s1", day: "2026-10-22", done: ["ochrona"], at: 1 });
    const dump = JSON.parse(JSON.stringify(a.dump()));
    const [c] = pair();
    c.setRecord({ site: "s1", day: "2026-10-22", done: [] });
    c.mergeDump(dump);
    expect(c.get().lists.hydraulik.items).toEqual([{ id: "k-1", text: "Klucz" }]);
    expect([...c.get().records.values()][0].done).toEqual([]);
    c.mergeDump("śmieć");
    expect(c.get().records.size).toBe(1);
  });

  it("zapis zostawia pola z nowszej wersji, a wyjście przechodzi na drugi telefon", () => {
    const [a, b] = pair();
    const doc = new Y.Doc();
    const c = createYEntryCheck(doc);
    doc.getMap("studyEntryCheck").set(recordKey("s1", "2026-10-22"), { site: "s1", day: "2026-10-22", done: [], at: 5, przyszle: "x" });
    c.setRecord({ site: "s1", day: "2026-10-22", done: ["ochrona"], at: 5, leftAt: 9 });
    expect(doc.getMap("studyEntryCheck").get(recordKey("s1", "2026-10-22"))).toMatchObject({ przyszle: "x", leftAt: 9, done: ["ochrona"] });

    a.setRecord({ site: "s2", day: "2026-10-22", done: [], at: 5, leftAt: 9 });
    expect([...b.get().records.values()][0]).toMatchObject({ at: 5, leftAt: 9 });
  });
});

describe("wejście i wyjście na dwóch telefonach bez zasięgu (B5)", () => {
  const DAY = "2026-10-22";
  const KEY = recordKey("s1", DAY);
  function phones() {
    const docs = [new Y.Doc(), new Y.Doc()] as const;
    const [a, b] = docs.map(createYEntryCheck);
    const sync = () => {
      const [ua, ub] = docs.map((d) => Y.encodeStateAsUpdate(d));
      Y.applyUpdate(docs[1], ua);
      Y.applyUpdate(docs[0], ub);
    };
    const both = () => { sync(); expect(b.get().records.get(KEY)).toEqual(a.get().records.get(KEY)); return a.get().records.get(KEY)!; };
    return { docs, a, b, sync, both };
  }

  // Kolejność scalania zależy od losowych numerów dokumentów, więc każdy przypadek idzie w obie strony.
  it.each([[false], [true]])("odhaczenie na jednym nie gubi wejścia ani wyjścia z drugiego (zamiana: %s)", (swap) => {
    for (let i = 0; i < 10; i++) {
      const { a, b, sync, both } = phones();
      const [x, y] = swap ? [b, a] : [a, b];
      x.setRecord(toggleCheck(undefined, "s1", DAY, "ochrona"));
      sync();
      x.setRecord(enterSite(x.get().records.get(KEY), "s1", DAY, 100));
      y.setRecord(toggleCheck(y.get().records.get(KEY), "s1", DAY, "rece"));
      expect(both().at).toBe(100);
      x.setRecord(leaveSite(x.get().records.get(KEY)!, 200));
      y.setRecord(toggleCheck(y.get().records.get(KEY), "s1", DAY, "k-1"));
      expect(both()).toMatchObject({ at: 100, leftAt: 200 });
    }
  });

  it("cofnięte wejście i wyjście nie wracają z wpisu drugiego telefonu", () => {
    for (let i = 0; i < 10; i++) {
      const { a, b, sync, both } = phones();
      a.setRecord(leaveSite(enterSite(undefined, "s1", DAY, 100), 200));
      sync();
      a.setRecord(unleaveSite(a.get().records.get(KEY)!));
      b.setRecord(toggleCheck(b.get().records.get(KEY), "s1", DAY, "ochrona"));
      expect(both().leftAt).toBeUndefined();
      a.setRecord(reopenCheck(a.get().records.get(KEY)!));
      b.setRecord(toggleCheck(b.get().records.get(KEY), "s1", DAY, "rece"));
      expect(both().at).toBeUndefined();
    }
  });

  it("dzień ze starszej wersji czyta się z wpisu, a stare dni wypadają razem z godzinami", () => {
    const { docs: [doc], a } = phones();
    const map = doc.getMap("studyEntryCheck");
    map.set(KEY, { site: "s1", day: DAY, done: [], at: 5, leftAt: 9 });
    expect(a.get().records.get(KEY)).toMatchObject({ at: 5, leftAt: 9 });
    a.setRecord(enterSite(undefined, "s1", "2026-01-02", 50));
    expect(map.has(enterKey("s1", "2026-01-02"))).toBe(true);
    a.setRecord(leaveSite(enterSite(undefined, "s2", DAY, 7), 8));
    expect([...map.keys()].sort()).toEqual([KEY, recordKey("s2", DAY), enterKey("s2", DAY), leaveKey("s2", DAY)].sort());
  });
});
