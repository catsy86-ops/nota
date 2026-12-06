import { describe, expect, it } from "vitest";
import { dataStatusLine } from "./dataStatus";

const now = new Date(2026, 11, 6, 14, 0).getTime();
const base = { save: "idle" as const, snapshotAt: new Date(2026, 11, 6, 8, 0).getTime(), now, photosQueued: 0, sync: null };

describe("dataStatusLine (W3.1)", () => {
  it("zwykły dzień bez grupy: zapisane, kopia dziś, kolejka 0, bez synchronizacji", () => {
    expect(dataStatusLine(base)).toEqual({ parts: ["Na telefonie: zapisane", "kopia: dziś", "zdjęcia w kolejce: 0"], warn: false });
  });

  it("bez zasięgu w grupie: czeka na sieć bez ostrzeżenia; kolejka zdjęć liczona", () => {
    const r = dataStatusLine({ ...base, sync: "offline", photosQueued: 2 });
    expect(r.parts).toEqual(["Na telefonie: zapisane", "kopia: dziś", "zdjęcia w kolejce: 2", "synchronizacja: czeka na sieć"]);
    expect(r.warn).toBe(false);
  });

  it("kopia: wczoraj, dni temu, brak; tydzień bez kopii i błąd zapisu ostrzegają", () => {
    expect(dataStatusLine({ ...base, snapshotAt: new Date(2026, 11, 5, 23, 0).getTime() }).parts[1]).toBe("kopia: wczoraj");
    expect(dataStatusLine({ ...base, snapshotAt: new Date(2026, 11, 2, 9, 0).getTime() }).parts[1]).toBe("kopia: 4 dni temu");
    expect(dataStatusLine({ ...base, snapshotAt: new Date(2026, 10, 29, 9, 0).getTime() }).warn).toBe(true);
    expect(dataStatusLine({ ...base, snapshotAt: null })).toMatchObject({ warn: true });
    expect(dataStatusLine({ ...base, save: "error" })).toMatchObject({ parts: expect.arrayContaining(["Na telefonie: błąd zapisu"]), warn: true });
  });
});
