import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import type { JournalEntry } from "./journalEntry";
import { createYJournalTrash, trashDaysLeft, visibleTrash } from "./yJournalTrash";
import { createYStudy } from "./yStudy";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 27, 12).getTime();
const IMG = "a".repeat(64);
const SEP = "\u0001";

const entry = (id: string, over: Partial<JournalEntry> = {}): JournalEntry => ({
  id, at: NOW - DAY, kind: "ok", topic: null, text: `Wpis ${id}`, site: "Lipowa 5", checked: [], images: [], ...over,
});
const open = () => {
  const doc = new Y.Doc();
  const study = createYStudy(doc);
  return { doc, study, trash: createYJournalTrash(doc, study), map: doc.getMap<unknown>("studyJournalTrash"), journal: doc.getMap<unknown>("studyJournal") };
};
const sync = (a: Y.Doc, b: Y.Doc) => { Y.applyUpdate(b, Y.encodeStateAsUpdate(a)); Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); };
const live = (x: ReturnType<typeof open>) => x.study.get().journal.map((e) => e.id);
const binned = (x: ReturnType<typeof open>) => x.trash.get().map((t) => t.entry.id);

describe("kosz wpisów (yJournalTrash)", () => {
  it("usunięcie i przywrócenie: jedna zmiana dokumentu, wpis wraca bez strat, także z polami nowszej wersji", () => {
    const x = open();
    const full = entry("a", {
      kind: "problem", images: [IMG], captions: { [IMG]: "Kuchnia" }, checked: ["p1", "p2"], fittings: [{ name: "Kolano", qty: 2 }] as JournalEntry["fittings"], due: "2027-01-02",
    });
    x.study.addEntry(full);
    (x.journal.get("a") as Y.Map<unknown>).set("nowePole", { x: 1 });
    const before = x.study.get().journal[0];

    const updates = vi.fn();
    x.doc.on("update", updates);
    expect(x.trash.move("a", NOW)).toEqual(before);
    expect(updates).toHaveBeenCalledTimes(1);
    expect(live(x)).toEqual([]);
    expect(x.study.dump().journal).toEqual([]);
    expect(x.trash.get()).toEqual([{ entry: before, deletedAt: NOW }]);

    expect(x.trash.restore("a")).toBe(true);
    expect(updates).toHaveBeenCalledTimes(2);
    expect(x.study.get().journal).toEqual([before]);
    expect((x.journal.get("a") as Y.Map<unknown>).get("nowePole")).toEqual({ x: 1 });
    expect(x.map.size).toBe(0);
    expect(x.trash.restore("a")).toBe(false);
  });

  it("wczytanie kopii (replaceAll) zostawia historię zmian wpisu z kosza, a resztę zastępuje", () => {
    const x = open();
    const versions = x.doc.getMap<unknown>("studyEntryVersions");
    x.study.addEntry(entry("a"));
    x.study.addEntry(entry("b"));
    versions.set(`a${SEP}1`, { text: "stary a" });
    versions.set(`b${SEP}1`, { text: "stary b" });
    x.trash.move("a", NOW);
    x.study.replaceAll({ ...x.study.dump(), journal: [], versions: {} });
    expect(live(x)).toEqual([]);
    expect(binned(x)).toEqual(["a"]);
    expect([...versions.keys()]).toEqual([`a${SEP}1`]);
  });

  it("wpis sprzed map pól (zwykły obiekt) też przechodzi przez kosz", () => {
    const x = open();
    x.journal.set("stary", entry("stary"));
    x.trash.move("stary", NOW);
    expect(binned(x)).toEqual(["stary"]);
    x.trash.restore("stary");
    expect(live(x)).toEqual(["stary"]);
  });

  it("brak wpisu nic nie zapisuje; śmieci w mapie nie wywracają listy", () => {
    const x = open();
    expect(x.trash.move("nie-ma", NOW)).toBeNull();
    expect(x.map.size).toBe(0);
    x.map.set("a", null);
    x.map.set("b", { at: "wczoraj", entry: entry("b") });
    x.map.set("c", { at: NOW, entry: entry("inne-id") });
    x.map.set("d", { at: NOW, entry: { id: "d", kind: "nowy-rodzaj" } });
    expect(x.trash.get()).toEqual([]);
    expect(x.trash.restore("c")).toBe(false);
  });

  it("lista od ostatnio usuniętego; po 30 dniach wpis znika z listy i trafia do sprzątania", () => {
    const x = open();
    for (const id of ["a", "b", "c"]) x.study.addEntry(entry(id));
    x.trash.move("a", NOW - 30 * DAY - 1);
    x.trash.move("b", NOW - 30 * DAY);
    x.trash.move("c", NOW + DAY); // zegar drugiego telefonu spieszy
    expect(visibleTrash(x.trash.get(), NOW).map((t) => t.entry.id)).toEqual(["c", "b"]);
    expect(x.trash.expiredIds(NOW)).toEqual(["a"]);
    expect([NOW + DAY, NOW, NOW - DAY / 2, NOW - 29 * DAY - 1, NOW - 30 * DAY].map((at) => trashDaysLeft(at, NOW))).toEqual([30, 30, 30, 1, 0]);
  });

  it("trwałe usunięcie zabiera historię zmian tylko tego wpisu, a wpisu z Dziennika nie rusza", () => {
    const x = open();
    const versions = x.doc.getMap<unknown>("studyEntryVersions");
    for (const id of ["a", "ab", "c"]) { x.study.addEntry(entry(id)); versions.set(`${id}${SEP}1`, { text: "dawniej", kind: "ok", at: 1 }); }
    x.trash.move("a", NOW);
    x.trash.move("c", NOW);
    x.study.addEntry(entry("c", { text: "wrócił z kopii" }));
    expect(binned(x)).toEqual(["a"]);
    expect(x.trash.remove(["a", "c", "nie-ma"])).toHaveLength(2);
    expect([...versions.keys()].sort()).toEqual([`ab${SEP}1`, `c${SEP}1`]);
    expect(live(x).sort()).toEqual(["ab", "c"]);
    expect(x.map.size).toBe(0);
  });
});

describe("kosz wpisów — dwa urządzenia", () => {
  const pair = () => {
    const a = open(), b = open();
    a.study.addEntry(entry("a"));
    sync(a.doc, b.doc);
    return { a, b };
  };

  it("edycja bez sieci nie wskrzesza wpisu usuniętego na drugim urządzeniu", () => {
    const { a, b } = pair();
    a.trash.move("a", NOW);
    b.study.updateEntry(entry("a", { text: "poprawka bez sieci" }));
    sync(a.doc, b.doc);
    for (const x of [a, b]) { expect(live(x)).toEqual([]); expect(binned(x)).toEqual(["a"]); }
  });

  it("usunięty na dobre nie wraca do Dziennika od urządzenia, które go jeszcze ma", () => {
    const { a, b } = pair();
    a.trash.move("a", NOW);
    a.trash.remove(["a"]);
    b.study.updateEntry(entry("a", { text: "poprawka bez sieci" }));
    sync(a.doc, b.doc);
    for (const x of [a, b]) { expect(live(x)).toEqual([]); expect(binned(x)).toEqual([]); }
  });

  it("przywrócenie wygrywa ze sprzątaniem na drugim urządzeniu", () => {
    const { a, b } = pair();
    a.trash.move("a", NOW);
    sync(a.doc, b.doc);
    a.trash.restore("a");
    b.trash.remove(["a"]);
    sync(a.doc, b.doc);
    for (const x of [a, b]) { expect(live(x)).toEqual(["a"]); expect(binned(x)).toEqual([]); }
  });

  it("usunięcie na obu urządzeniach daje jeden wpis w koszu i ten sam stan", () => {
    const { a, b } = pair();
    a.trash.move("a", NOW);
    b.trash.move("a", NOW + 5);
    sync(a.doc, b.doc);
    expect(binned(a)).toEqual(["a"]);
    expect(a.trash.get()).toEqual(b.trash.get());
  });

  it("starsza wersja (bez kosza) nie widzi usuniętego wpisu, a jej zmiany nie ruszają kosza", () => {
    const { a, b } = pair();
    a.trash.move("a", NOW);
    sync(a.doc, b.doc);
    // `b.study` działa jak starsza wersja: zna tylko `studyJournal`, a wczytanie kopii wymienia całą Pracę.
    b.study.addEntry(entry("b"));
    b.study.replaceAll(b.study.dump());
    sync(a.doc, b.doc);
    expect(live(a)).toEqual(["b"]);
    expect(binned(a)).toEqual(["a"]);
  });
});
