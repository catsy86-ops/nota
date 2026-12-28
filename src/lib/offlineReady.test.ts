import { describe, expect, it } from "vitest";
import { offlineAction, offlineLong, offlineShort, offlineState, type OfflineCounts, type OfflineInput } from "./offlineReady";

const full: OfflineCounts = { total: 393, have: 393, workTotal: 15, workHave: 15 };
const base: OfflineInput = { native: false, worker: "active", counts: full };

describe("gotowość do pracy bez zasięgu (2.7)", () => {
  it.each<[string, Partial<OfflineInput>, string, string | null, string | null]>([
    ["wszystko jest", {}, "ready", "bez zasięgu: gotowe", null],
    ["APK bez workera", { native: true, worker: null, counts: null }, "ready", "bez zasięgu: gotowe", null],
    ["pierwsza instalacja", { worker: "installing", counts: { ...full, have: 120 } }, "downloading", "bez zasięgu: pobieram 120 z 393", null],
    ["instalujący się worker milczy", { worker: "installing", counts: null }, "downloading", "bez zasięgu: pobieram pliki", null],
    ["brak PDF-ów i Planów", { counts: { ...full, workHave: 3 } }, "no-work", "bez zasięgu: bez PDF i Planów", "Pobierz na budowę"],
    ["wyczyszczona pamięć przy żywym workerze", { counts: { ...full, have: 0 } }, "incomplete", "bez zasięgu: brakuje plików", "Pobierz brakujące"],
    ["instalacja przerwana", { worker: "none", counts: null }, "incomplete", "bez zasięgu: brakuje plików", "Pobierz brakujące"],
    ["brak miejsca", { counts: { ...full, workHave: 3, error: "quota" } }, "no-space", "bez zasięgu: brak miejsca", "Spróbuj ponownie"],
    ["zerwana sieć przy pobieraniu", { counts: { ...full, workHave: 3, error: "network" } }, "no-work", "bez zasięgu: bez PDF i Planów", "Pobierz na budowę"],
    ["worker sprzed tej funkcji", { counts: null }, "unknown", null, null],
    ["build bez list plików", { counts: { total: 0, have: 0, workTotal: 0, workHave: 0 } }, "unknown", null, null],
    ["przeglądarka bez workera", { worker: null, counts: null }, "unsupported", null, null],
  ])("%s", (_name, over, kind, short, action) => {
    const s = offlineState({ ...base, ...over });
    expect(s.kind).toBe(kind);
    expect(offlineShort(s)).toBe(short);
    expect(offlineAction(s)).toBe(action);
    expect(offlineLong(s)).not.toBe("");
  });

  it("„Gotowe” pada tylko przy komplecie", () => {
    for (const counts of [{ ...full, have: 392 }, { ...full, workHave: 14 }, null]) expect(offlineLong(offlineState({ ...base, counts }))).not.toContain("Gotowe");
  });
});
