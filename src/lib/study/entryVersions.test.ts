import { describe, expect, it } from "vitest";
import { cleanVersion, ENTRY_VERSIONS_MAX, indexVersions, storedVersion, VERSION_AFTER_MS, versionBeforeEdit, versionKey, versionKeysOverLimit } from "./entryVersions";
import type { JournalEntry } from "./journalEntry";

const DAY = VERSION_AFTER_MS;
const T0 = new Date(2026, 11, 1, 8).getTime();
const entry = (over: Partial<JournalEntry> = {}): JournalEntry =>
  ({ id: "w1", at: T0, added: T0, kind: "ok", topic: null, text: "Montaż pionu", site: "Lipowa", checked: [], images: [], by: "Grzegorz", ...over }) as JournalEntry;

describe("historia zmian wpisu (P2.3)", () => {
  it("poprawka po 24 h zapisuje poprzednią treść, datę, rodzaj i autora", () => {
    const v = versionBeforeEdit(entry(), { text: "Montaż pionu i podejść", kind: "ok", at: T0 }, T0 + DAY + 1);
    expect(v).toEqual({ entryId: "w1", savedAt: T0 + DAY + 1, text: "Montaż pionu", kind: "ok", at: T0, by: "Grzegorz" });
  });

  it("bez wersji: poprawka tego samego dnia, brak zmiany treści albo nowy wpis", () => {
    expect(versionBeforeEdit(entry(), { text: "Literówka", kind: "ok", at: T0 }, T0 + DAY - 1)).toBeNull();
    expect(versionBeforeEdit(entry(), { text: "Montaż pionu", kind: "ok", at: T0 }, T0 + 2 * DAY)).toBeNull();
    expect(versionBeforeEdit(undefined, { text: "x", kind: "ok", at: T0 }, T0 + 2 * DAY)).toBeNull();
  });

  it("24 h liczy od zapisu (`added`), nie od cofniętej daty wpisu; zmiana samej daty też jest wersją", () => {
    const backdated = entry({ at: T0 - 3 * DAY, added: T0 });
    expect(versionBeforeEdit(backdated, { text: "Inaczej", kind: "ok", at: backdated.at }, T0 + 1000)).toBeNull();
    expect(versionBeforeEdit(entry(), { text: "Montaż pionu", kind: "ok", at: T0 - DAY }, T0 + 2 * DAY)?.at).toBe(T0);
  });

  it("zapis i odczyt z mapy: klucz wpis␁czas, uszkodzone pominięte, od najnowszej", () => {
    const a = versionBeforeEdit(entry(), { text: "B", kind: "ok", at: T0 }, T0 + 2 * DAY)!;
    const b = { ...a, savedAt: T0 + 3 * DAY, text: "B" };
    const idx = indexVersions([
      [versionKey(a.entryId, a.savedAt), storedVersion(a)],
      [versionKey(b.entryId, b.savedAt), storedVersion(b)],
      [versionKey("w1", 0), storedVersion(a)],
      ["w1", { text: "bez czasu", at: T0 }],
      [versionKey("w2", T0), { text: 5, at: T0 }],
    ]);
    expect([...idx.keys()]).toEqual(["w1"]);
    expect(idx.get("w1")!.map((v) => v.savedAt)).toEqual([T0 + 3 * DAY, T0 + 2 * DAY]);
    expect(cleanVersion(versionKey("w1", T0), { text: "x".repeat(5000), at: T0, kind: "dziwny" })).toMatchObject({ kind: "ok", text: "x".repeat(2000) });
  });

  it(`limit ${ENTRY_VERSIONS_MAX} wersji: wypadają najstarsze, kolejność kluczy bez znaczenia`, () => {
    const keys = [3, 1, 7, 5, 2, 6, 4].map((n) => versionKey("w1", T0 + n));
    expect(versionKeysOverLimit(keys)).toEqual([versionKey("w1", T0 + 2), versionKey("w1", T0 + 1)]);
    expect(versionKeysOverLimit(keys.slice(0, 5))).toEqual([]);
  });
});
