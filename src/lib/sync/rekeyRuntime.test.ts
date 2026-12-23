import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REKEY_STORAGE_KEY, type RekeyRecord } from "./rekey";
import { loadRekeyRecord, notifyRekeyRecord, saveRekeyRecord, useRekeyRecord } from "./rekeyRuntime";

const record = (over: Partial<RekeyRecord> = {}): RekeyRecord => ({
  v: 1, id: "a".repeat(32), step: "prepared", oldCode: "stary-kod", newCode: "nowy-kod", tag: "b".repeat(32), relay: null, startedAt: 1, devices: [], ...over,
});
beforeEach(() => localStorage.clear());
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

describe("zapis wymiany kodu", () => {
  it("zapis, odczyt i usunięcie; ten sam obiekt, dopóki zapis się nie zmieni", () => {
    saveRekeyRecord(record());
    const first = loadRekeyRecord();
    expect(first).toEqual(record());
    expect(loadRekeyRecord()).toBe(first);
    saveRekeyRecord(record({ step: "seeded" }));
    expect(loadRekeyRecord()?.step).toBe("seeded");
    saveRekeyRecord(null);
    expect(localStorage.getItem(REKEY_STORAGE_KEY)).toBeNull();
    expect(loadRekeyRecord()).toBeNull();
  });

  it("nieudany zapis rzuca — sterownik nie idzie dalej", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("pełno", "QuotaExceededError"); });
    expect(() => saveRekeyRecord(record())).toThrow("pełno");
  });

  it("uszkodzony zapis = brak wymiany", () => {
    localStorage.setItem(REKEY_STORAGE_KEY, "{zepsute");
    expect(loadRekeyRecord()).toBeNull();
  });

  it("hook widzi zmianę z tej karty i z innej (zdarzenie storage)", () => {
    const { result } = renderHook(() => useRekeyRecord());
    expect(result.current).toBeNull();
    act(() => saveRekeyRecord(record()));
    expect(result.current?.step).toBe("prepared");
    act(() => { localStorage.setItem(REKEY_STORAGE_KEY, JSON.stringify(record({ step: "marked" }))); notifyRekeyRecord(); });
    expect(result.current?.step).toBe("marked");
  });
});
