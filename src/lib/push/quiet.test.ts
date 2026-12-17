import { describe, expect, it } from "vitest";
import { cleanTime, minutesOf, QUIET_EXEMPT, silencedNow } from "./quiet";

// C6 planu powiadomień: godziny ciszy po stronie „teraz” (powiadomienie pokazywane przez stronę i SW).
const at = (h: number, m = 0) => new Date(2026, 11, 9, h, m).getTime();
const night = { from: "22:00", to: "07:00" };

describe("quiet — silencedNow i czasy", () => {
  it("w oknie ciszy milczy, poza oknem i bez ustawienia — nie", () => {
    expect(silencedNow(at(23), night)).toBe(true);
    expect(silencedNow(at(3), night)).toBe(true);
    expect(silencedNow(at(7), night)).toBe(false);
    expect(silencedNow(at(12), night)).toBe(false);
    expect(silencedNow(at(23), undefined)).toBe(false);
  });

  it("wyjątki (koniec próby, przerwy, alarm przed zmianą) nie milkną; zwykły klucz milknie", () => {
    for (const p of QUIET_EXEMPT) expect(silencedNow(at(23), night, `${p}x`)).toBe(false);
    expect(silencedNow(at(23), night, "n:abc:1")).toBe(true);
  });

  it("cleanTime przyjmuje tylko GG:MM, minutesOf liczy minuty doby", () => {
    expect(cleanTime("06:30")).toBe("06:30");
    for (const bad of ["6:30", "24:00", "12:60", 630, null]) expect(cleanTime(bad)).toBeUndefined();
    expect(minutesOf("06:30")).toBe(390);
    expect(minutesOf("23:59")).toBe(1439);
  });
});

describe("osobne okno ciszy na weekend (B2.12)", () => {
  // Grudzień 2026: 11 — piątek, 12 — sobota, 13 — niedziela, 14 — poniedziałek.
  const d = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();
  const q = { from: "22:00", to: "07:00", weekend: { from: "23:00", to: "09:30" } };

  it("noc kończąca się w sobotę lub niedzielę — okno weekendowe; w tygodniu — zwykłe", async () => {
    const { moveOutOfQuiet, cleanQuietHours } = await import("./quiet");
    expect(moveOutOfQuiet(d(11, 23, 30), q)).toBe(d(12, 9, 30)); // pt → sb: do 9:30
    expect(moveOutOfQuiet(d(11, 22, 30), q)).toBe(d(11, 22, 30)); // pt 22:30 — weekendowa cisza od 23:00
    expect(moveOutOfQuiet(d(13, 8), q)).toBe(d(13, 9, 30)); // nd rano
    expect(moveOutOfQuiet(d(13, 22, 30), q)).toBe(d(14, 7)); // nd → pn: zwykłe okno
    expect(moveOutOfQuiet(d(10, 23), q)).toBe(d(11, 7)); // czw → pt
    expect(cleanQuietHours({ ...q, weekend: { from: "x", to: "9:00" } })).toEqual({ from: "22:00", to: "07:00" });
    expect(cleanQuietHours(q)).toEqual(q);
  });
});
