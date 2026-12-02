import { describe, expect, it } from "vitest";
import { dayStrip } from "./dayStrip";
import type { JournalEntry } from "./journalEntry";
import type { Shortage } from "./shortages";

const NOW = new Date(2026, 11, 2, 11, 30).getTime();
const at = (h: number, m = 0, day = 2) => new Date(2026, 11, day, h, m).getTime();
const entry = (id: string, images: number, extra: Partial<JournalEntry> = {}): JournalEntry =>
  ({ id, at: at(9), kind: "ok", topic: null, text: id, site: "Lipowa 5", checked: [], images: Array.from({ length: images }, (_, i) => `img-${id}-${i}`), ...extra });
const shortage = (id: string, due: number | undefined, status: Shortage["status"] = "ordered"): Shortage => ({ id, text: id, qty: "", status, at: at(8), ...(due === undefined ? {} : { due }) });

describe("dayStrip (P1.2)", () => {
  it("pusty dzień — pusty pasek", () => {
    expect(dayStrip({ now: NOW, today: [], all: [], shortages: [] })).toEqual([]);
  });

  it("wejście, zdjęcia i wpisy z odmianą", () => {
    const today = [entry("a", 2), entry("b", 1), entry("c", 0)];
    expect(dayStrip({ now: NOW, record: { at: at(7, 5) }, today, all: today, shortages: [] })).toEqual(["Na budowie od 7:05", "Dziś: 3 zdjęcia, 3 wpisy"]);
    expect(dayStrip({ now: NOW, record: { at: at(7, 5), leftAt: at(15, 40) }, today: [entry("a", 1)], all: [], shortages: [] }))
      .toEqual(["Na budowie 7:05–15:40", "Dziś: 1 zdjęcie, 1 wpis"]);
  });

  it("próba w toku: koniec, a po czasie — odczyt wyniku", () => {
    const running = entry("t", 0, { test: { medium: "water", bar: 6, minutes: 60, drop: null, ok: false, startedAt: at(11) } });
    expect(dayStrip({ now: NOW, today: [], all: [running], shortages: [] })).toEqual(["Próba do 12:00"]);
    expect(dayStrip({ now: at(13), today: [], all: [running], shortages: [] })).toEqual(["Próba: odczytaj wynik"]);
  });

  it("najbliższa dostawa zamówionego, bez niezamówionych; spóźniona ma pierwszeństwo", () => {
    const list = [shortage("Syfon", at(0, 0, 4)), shortage("Taśma", at(0, 0, 3)), shortage("Brak", at(0, 0, 2), "missing")];
    expect(dayStrip({ now: NOW, today: [], all: [], shortages: list })).toEqual(["Dostawa jutro: Taśma"]);
    expect(dayStrip({ now: NOW, today: [], all: [], shortages: [...list, shortage("Stare", at(0, 0, 1))] })).toEqual(["Dostawa spóźniona (miała być 1.12): Stare"]);
    expect(dayStrip({ now: NOW, today: [], all: [], shortages: [shortage("Kolano", at(0, 0, 2))] })).toEqual(["Dostawa dziś: Kolano"]);
    expect(dayStrip({ now: NOW, today: [], all: [], shortages: [shortage("Rura", at(0, 0, 9))] })).toEqual(["Dostawa 9.12: Rura"]);
  });
});
