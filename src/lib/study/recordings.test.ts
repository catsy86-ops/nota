import { describe, it, expect } from "vitest";
import { cleanEntry, cleanRecordings, JOURNAL_MAX_RECORDINGS } from "./yStudy";
import { journalRefsIn, recordingRefsIn } from "./journalRefs";
import { addRecording } from "./recordings";

// Klucze w `imageStore` to 64 znaki hex (SHA-256).
const H1 = "a".repeat(64);
const H2 = "b".repeat(64);
const H3 = "c".repeat(64);
const H4 = "d".repeat(64);
const MB = 1024 * 1024;

const rec = (hash: string, over: Partial<{ name: string; size: number; type: string }> = {}) => ({
  hash, name: "nagranie.webm", size: 300_000, type: "audio/webm", ...over,
});

it("nagranie ponad limit wpisu jest oznaczone jako niezapisane, więc fragmenty zostają", async () => {
  const full = Array.from({ length: JOURNAL_MAX_RECORDINGS }, (_, i) => rec(String(i).padStart(64, "e")));
  expect(await addRecording(new File(["x"], "n.webm", { type: "audio/webm" }), full)).toMatchObject({ added: null, lost: true });
});

describe("cleanRecordings — nagrania wpisu", () => {
  it("zostawia poprawne manifesty audio", () => {
    expect(cleanRecordings([rec(H1)])).toEqual([{ hash: H1, name: "nagranie.webm", size: 300_000, type: "audio/webm" }]);
  });

  it("odrzuca zdjęcia, złe klucze i rozmiary", () => {
    const out = cleanRecordings([
      rec(H1, { type: "image/jpeg" }),
      rec("nie-hash"),
      rec(H2, { size: 0 }),
      rec(H3, { size: Number.NaN }),
      rec(H4),
    ]);
    expect(out.map((r) => r.hash)).toEqual([H4]);
  });

  it("D4: nagrania ponad limit dodawania (po scaleniu dwóch urządzeń) zostają, obca długa lista jest obcięta", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => rec(String(i).padStart(64, "e")));
    expect(cleanRecordings(many(JOURNAL_MAX_RECORDINGS + 2))).toHaveLength(JOURNAL_MAX_RECORDINGS + 2);
    expect(cleanRecordings(many(50))).toHaveLength(12);
  });

  it("śmieci zamiast listy dają pustą listę", () => {
    expect(cleanRecordings("x")).toEqual([]);
    expect(cleanRecordings(undefined)).toEqual([]);
  });
});

describe("wpis z samym nagraniem", () => {
  it("nie jest pusty i zachowuje nagranie", () => {
    const entry = cleanEntry({ id: "e1", at: 1, kind: "note", text: "", recordings: [rec(H1)] });
    expect(entry).not.toBeNull();
    expect(entry?.recordings).toHaveLength(1);
  });

  it("bez tekstu, zdjęć i nagrań nadal jest pusty", () => {
    expect(cleanEntry({ id: "e1", at: 1, kind: "note", text: "", recordings: [] })).toBeNull();
  });
});

/** Dokument Yjs w kształcie `getMap` — wystarczy do zbierania referencji. */
function docWith(entries: Record<string, unknown>) {
  const journal = new Map(Object.entries(entries));
  return { getMap: (name: string) => (name === "studyJournal" ? journal : new Map()) };
}

describe("journalRefsIn — nagrania w kopii i synchronizacji", () => {
  it("nagrania są wśród kluczy magazynu obok zdjęć", () => {
    const doc = docWith({ e1: { images: [H1], recordings: [rec(H2)] } });
    expect([...journalRefsIn(doc)].sort()).toEqual([H1, H2].sort());
  });

  it("do innego urządzenia jadą nagrania do 2 MB, większe zostają lokalnie", () => {
    const doc = docWith({
      e1: { images: [], recordings: [rec(H2, { size: 1 * MB }), rec(H3, { size: 3 * MB })] },
    });
    expect([...journalRefsIn(doc, true)]).toEqual([H2]);
    expect(journalRefsIn(doc).size).toBe(2);
  });
});

describe("addRecording — limit nagrań w wpisie", () => {
  it("przy pełnym wpisie odrzuca nagranie bez zapisu", async () => {
    const current = [rec(H1), rec(H2), rec(H3)];
    const res = await addRecording(new File(["x"], "n.webm", { type: "audio/webm" }), current);
    expect(res.added).toBeNull();
    expect(res.message).toMatch(/najwyżej 3 nagrania/);
  });
});

describe("recordingRefsIn — klucze nagrań dla raportu kopii", () => {
  it("zwraca tylko nagrania, bez zdjęć wpisu", () => {
    const doc = docWith({ e1: { images: [H1], recordings: [rec(H2)] } });
    expect([...recordingRefsIn(doc)]).toEqual([H2]);
  });
});

describe("journalRefsIn — zdjęcia po naprawie i oryginały rysunków (H0.1)", () => {
  it("zdjęcia usterki po naprawie i oryginały narysowanych zdjęć są chronione przed sprzątaniem i jadą w kopii", () => {
    const doc = docWith({ p1: { kind: "problem", images: [H1], after: [H2], drawnFrom: { [H1]: H3 } } });
    expect([...journalRefsIn(doc)].sort()).toEqual([H1, H2, H3].sort());
    expect([...journalRefsIn(doc, true)].sort()).toEqual([H1, H2, H3].sort());
  });
});

describe("cleanEntry — oryginały narysowanych zdjęć (H0.1)", () => {
  it("zostają tylko dla zdjęć z wpisu, z poprawnym i innym kluczem", () => {
    const entry = cleanEntry({ id: "e1", at: 1, kind: "ok", text: "x", images: [H1, H2], drawnFrom: { [H1]: H3, [H2]: H2, [H4]: H1, x: "nie-hash" } })!;
    expect(entry.drawnFrom).toEqual({ [H1]: H3 });
  });

  it("bez rysunków pola nie ma, śmieci nic nie psują", () => {
    expect(cleanEntry({ id: "e1", at: 1, kind: "ok", text: "x", images: [H1], drawnFrom: "x" })!.drawnFrom).toBeUndefined();
  });
});
