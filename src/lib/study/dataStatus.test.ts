import { describe, expect, it } from "vitest";
import { dataStatusLine, snapshotState } from "./dataStatus";

const now = new Date(2026, 11, 6, 14, 0).getTime();
const ok = (at: number) => ({ state: "ok" as const, at });
const base = { save: "idle" as const, snapshot: ok(new Date(2026, 11, 6, 8, 0).getTime()), now, photosQueued: 0, sync: null };

describe("dataStatusLine (W3.1)", () => {
  it("zwykły dzień bez grupy: zapisane, kopia dziś, kolejka 0, bez synchronizacji", () => {
    expect(dataStatusLine(base)).toEqual({ parts: ["Na telefonie: zapisane", "kopia: dziś"], warn: false });
  });

  it("bez zasięgu w grupie: czeka na sieć bez ostrzeżenia; kolejka zdjęć liczona", () => {
    const r = dataStatusLine({ ...base, sync: "offline", photosQueued: 2 });
    expect(r.parts).toEqual(["Na telefonie: zapisane", "kopia: dziś", "zdjęcia w kolejce: 2", "synchronizacja: czeka na sieć"]);
    expect(r.warn).toBe(false);
  });

  it("stan plików do pracy bez zasięgu stoi na końcu i nie ostrzega; bez sprawdzenia nie ma go wcale (2.7)", () => {
    expect(dataStatusLine({ ...base, sync: "offline", offline: "bez zasięgu: brakuje plików" })).toEqual({ parts: ["Na telefonie: zapisane", "kopia: dziś", "synchronizacja: czeka na sieć", "bez zasięgu: brakuje plików"], warn: false });
    expect(dataStatusLine({ ...base, offline: null }).parts).toHaveLength(2);
  });

  it("kopia: wczoraj, dni temu; tydzień bez kopii, błąd kopii i błąd zapisu ostrzegają", () => {
    expect(dataStatusLine({ ...base, snapshot: ok(new Date(2026, 11, 5, 23, 0).getTime()) }).parts[1]).toBe("kopia: wczoraj");
    expect(dataStatusLine({ ...base, snapshot: ok(new Date(2026, 11, 2, 9, 0).getTime()) }).parts[1]).toBe("kopia: 4 dni temu");
    expect(dataStatusLine({ ...base, snapshot: ok(new Date(2026, 10, 29, 9, 0).getTime()) }).warn).toBe(true);
    expect(dataStatusLine({ ...base, snapshot: { state: "error" } }).warn).toBe(true);
    expect(dataStatusLine({ ...base, save: "error" })).toMatchObject({ parts: expect.arrayContaining(["Na telefonie: błąd zapisu"]), warn: true });
  });

  it("pierwsze uruchomienie i przeglądarka bez kopii dziennej nie ostrzegają", () => {
    expect(dataStatusLine({ ...base, snapshot: { state: "none" } })).toMatchObject({ warn: false });
    expect(dataStatusLine({ ...base, snapshot: { state: "unsupported" } })).toMatchObject({ parts: expect.arrayContaining(["kopia dzienna: niedostępna w tej przeglądarce"]), warn: false });
  });
});

describe("snapshotState", () => {
  it("„bez zmian” i „już jest” liczą się jak świeża kopia z chwilą sprawdzenia", () => {
    expect(snapshotState({ at: 5, result: "unchanged" }, { date: 1 })).toEqual({ state: "ok", at: 5 });
    expect(snapshotState({ at: 6, result: "exists" }, null)).toEqual({ state: "ok", at: 6 });
  });
  it("bez OPFS, błąd, „zajęte” i brak znaczników", () => {
    expect(snapshotState({ at: 5, result: "unsupported" }, null)).toEqual({ state: "unsupported" });
    expect(snapshotState({ at: 5, result: "quota" }, { date: 1 })).toEqual({ state: "error" });
    expect(snapshotState({ at: 5, result: "busy" }, { date: 1 })).toEqual({ state: "ok", at: 1 });
    expect(snapshotState(null, null)).toEqual({ state: "none" });
  });
});
