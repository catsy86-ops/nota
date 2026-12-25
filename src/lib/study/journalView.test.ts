import { describe, expect, it } from "vitest";
import type { JournalEntry } from "./yStudy";
import { cleanJournalFilter, contextSiteName, entryHeadline, entryShareText, filterJournal, groupJournal, NO_FILTER, recentSiteTexts, resultsUpToDay, splitResults, yesterdaySiteText } from "./journalView";
import { siteKey } from "./sites";

const day = (d: number, h = 12) => new Date(2026, 9, d, h).getTime();
const entry = (id: string, at: number, text: string, site = "Dom Kowalski", siteId?: string): JournalEntry => ({
  id, at, kind: "ok", topic: null, text, site, siteId, checked: [], images: [],
});

const NOW = day(16, 9);
const journal: JournalEntry[] = [
  entry("a", day(14), "Montaż pionu", "Dom Kowalski", "s1"),
  entry("b", day(15, 8), "Próba wody OK", "Dom Kowalski", "s1"),
  entry("c", day(15, 17), "Montaż pionu", "Dom Kowalski", "s1"),
  entry("d", day(15, 18), "Inna budowa", "Hala", "s2"),
  entry("e", day(15, 19), "  ", "Dom Kowalski", "s1"),
  // Wpis sprzed kart: budowa z nazwy, id = siteKey(nazwa).
  entry("f", day(15, 20), "Stara nazwa bez karty", "Dom Kowalski"),
];

describe("recentSiteTexts", () => {
  it("zwraca różne teksty z tej budowy, od najnowszego, bez pustych", () => {
    expect(recentSiteTexts(journal, "s1")).toEqual(["Montaż pionu", "Próba wody OK"]);
    expect(recentSiteTexts(journal, siteKey("Dom Kowalski"))).toEqual(["Stara nazwa bez karty"]);
  });

  it("obcina do limitu", () => {
    expect(recentSiteTexts(journal, "s1", 1)).toEqual(["Montaż pionu"]);
  });

  it("bez id budowy nie ma podpowiedzi", () => {
    expect(recentSiteTexts(journal, "")).toEqual([]);
  });
});

describe("yesterdaySiteText", () => {
  it("bierze najnowszy wpis z poprzedniego dnia na tej budowie", () => {
    expect(yesterdaySiteText(journal, "s1", NOW)).toBe("Montaż pionu");
    expect(yesterdaySiteText(journal, siteKey("Dom Kowalski"), NOW)).toBe("Stara nazwa bez karty");
  });

  it("pomija dzisiejsze i sprzed dwóch dni", () => {
    const j = [entry("x", day(16, 8), "dziś"), entry("y", day(14, 23), "przedwczoraj")];
    expect(yesterdaySiteText(j, "s1", NOW)).toBeNull();
  });

  it("pomija inne budowy i puste teksty", () => {
    expect(yesterdaySiteText([entry("z", day(15), "  "), entry("w", day(15), "Hala", "Hala", "s2")], "s1", NOW)).toBeNull();
  });

  it("bez id budowy → null", () => {
    expect(yesterdaySiteText(journal, "", NOW)).toBeNull();
  });
});

describe("entryHeadline", () => {
  const base = { text: "", checked: [] as string[], images: [] as string[] };
  it("tekst wygrywa; bez tekstu kolejno próba, kształtki, lista, nagranie, zdjęcie, „Wpis”", () => {
    expect(entryHeadline({ ...base, text: "  Pion  " })).toBe("Pion");
    expect(entryHeadline({ ...base, test: { medium: "air", bar: 6, minutes: 30, drop: 0, ok: true }, checked: ["x"] })).toBe("Próba szczelności");
    expect(entryHeadline({ ...base, fittings: [{ kind: "kolano", count: 1 }] as unknown as JournalEntry["fittings"] })).toBe("Kształtki");
    expect(entryHeadline({ ...base, checked: ["x"], images: ["a"] })).toBe("Sprawdzone punkty listy");
    expect(entryHeadline({ ...base, recordings: ["r"], images: ["a"] } as unknown as Parameters<typeof entryHeadline>[0])).toBe("Nagranie");
    expect(entryHeadline({ ...base, images: ["a"] })).toBe("Zdjęcie");
    expect(entryHeadline(base)).toBe("Wpis");
  });
});

describe("contextSiteName — budowa nowego wpisu z filtra dziennika", () => {
  const dir = [{ id: "a1", name: "Lipowa 5" }, { id: "b2", name: "Polna 2" }];
  it("id budowy daje jej nazwę, „Bez budowy” pusty napis", () => {
    expect(contextSiteName("b2", dir)).toBe("Polna 2");
    expect(contextSiteName("", dir)).toBe("");
  });
  it("wszystkie budowy albo nieznane id — bez kontekstu", () => {
    expect(contextSiteName(null, dir)).toBeNull();
    expect(contextSiteName("zniknęła", dir)).toBeNull();
  });
});

describe("filterJournal: kształtki w wyszukiwaniu (§9 D1)", () => {
  const base = { id: "", at: 1, kind: "ok" as const, topic: null, text: "Montaż pionu", site: "Lipowa", checked: [], images: [] };
  it("szuka po nazwie kształtki i jej ilości", () => {
    const withFit = { ...base, id: "a", fittings: [{ name: "Kolano 16", qty: 3 }] } as unknown as JournalEntry;
    const plain = { ...base, id: "b" } as unknown as JournalEntry;
    const found = filterJournal([withFit, plain], { ...NO_FILTER, query: "kolano" });
    expect(found.map((e) => e.id)).toEqual(["a"]);
  });
});

describe("entryShareText (menu ⋯ przy wpisie)", () => {
  const at = new Date(2026, 9, 22, 9, 5).getTime();
  it("rodzaj, budowa, data; opis i rozwiązanie", () => {
    const t = entryShareText({ kind: "problem", at, site: " Lipowa 5 ", text: "Cieknie złączka", solution: "dokręcona", resolved: at });
    expect(t.split("\n")).toEqual(["Problem (rozwiązany) · Lipowa 5 · 22.10.2026, 09:05", "Cieknie złączka", "Rozwiązanie: dokręcona"]);
  });
  it("bez budowy i opisu — sama pierwsza linia", () => {
    expect(entryShareText({ kind: "note", at, site: "", text: "  " })).toBe("Notatka · 22.10.2026, 09:05");
  });
});

describe("filtry osi (P4.1)", () => {
  const e = (id: string, over: Partial<JournalEntry> = {}) => ({ id, at: 1, kind: "ok", topic: null, text: id, site: "Lipowa", siteId: "lipowa", checked: [], images: [], ...over }) as JournalEntry;
  const list = [
    e("dec", { kind: "note", decidedBy: "Inwestor" }),
    e("extra", { kind: "note", extraWork: true }),
    e("stage", { stage: "woda", images: ["a".repeat(64)] }),
    e("room", { point: "p1" }),
    e("plain"),
  ];
  const ids = (f: Partial<typeof NO_FILTER>, roomOf = new Map<string, string>()) => filterJournal(list, { ...NO_FILTER, ...f }, () => null, roomOf).map((x) => x.id);

  it("decyzje, roboty dodatkowe, etap, pomieszczenie i „ze zdjęciami”", () => {
    expect(ids({ kind: "decision" })).toEqual(["dec"]);
    expect(ids({ kind: "extra" })).toEqual(["extra"]);
    expect(ids({ stage: "woda" })).toEqual(["stage"]);
    expect(ids({ room: "r1" }, new Map([["p1", "r1"]]))).toEqual(["room"]);
    expect(ids({ room: "r2" }, new Map([["p1", "r1"]]))).toEqual([]);
    expect(ids({ photos: true })).toEqual(["stage"]);
    expect(ids({ kind: "note", photos: true })).toEqual([]);
  });

  it("filtr z sesji: śmieci i stare kształty → poprawny filtr", () => {
    expect(cleanJournalFilter(null)).toEqual(NO_FILTER);
    expect(cleanJournalFilter({ kind: "decision", site: "lipowa", photos: true })).toEqual({ ...NO_FILTER, kind: "decision", site: "lipowa", photos: true });
    expect(cleanJournalFilter({ kind: "zły", query: 5, photos: "tak" })).toEqual(NO_FILTER);
  });
});

describe("splitResults — wyniki filtra porcjami", () => {
  const many = [entry("d1", day(10, 8), "x"), entry("a1", day(14, 9), "x"), entry("b1", day(13, 9), "x"), entry("b2", day(13, 15), "x"), entry("c1", day(12), "x")];

  it("najnowsze najpierw, w górę do pełnego dnia, reszta w liczniku", () => {
    const { shown, older } = splitResults(many, 2);
    expect(shown.map((e) => e.id)).toEqual(["a1", "b2", "b1"]);
    expect(older).toBe(2);
    // Licznik w nagłówku dnia zgadza się z całością.
    expect(groupJournal(shown, NOW).map((d) => [d.key, d.count])).toEqual([["2026-10-14", 1], ["2026-10-13", 2]]);
  });

  it("limit ponad liczbę wyników pokazuje wszystko", () => {
    expect(splitResults(many, 100)).toEqual({ shown: expect.any(Array), older: 0 });
    expect(splitResults([], 100)).toEqual({ shown: [], older: 0 });
  });

  it("resultsUpToDay: porcja sięga dnia z kalendarza i nie dalej", () => {
    const { shown, older } = splitResults(many, resultsUpToDay(many, "2026-10-12"));
    expect(shown.at(-1)?.id).toBe("c1");
    expect(older).toBe(1);
  });
});
