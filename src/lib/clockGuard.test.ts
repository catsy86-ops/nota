import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLEANUP_HOLD_MS, CLOCK_JUMP_MS, cleanupAllowed } from "./clockGuard";
import { DANE } from "@/lib/storage/names";

const T0 = Date.UTC(2026, 0, 10, 12);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("ochrona sprzątania przed skokiem zegara (1.H)", () => {
  it("pierwszy start i zwykłe używanie: sprzątanie działa", () => {
    expect(cleanupAllowed(T0)).toBe(true);
    expect(cleanupAllowed(T0 + DAY)).toBe(true);
    expect(cleanupAllowed(T0 + DAY + CLOCK_JUMP_MS)).toBe(true);
  });

  it("skok do przodu wstrzymuje sprzątanie na dobę, także w drugiej karcie i po przeładowaniu", () => {
    cleanupAllowed(T0);
    const jump = T0 + 60 * DAY;
    expect(cleanupAllowed(jump)).toBe(false);
    expect(cleanupAllowed(jump + 5_000)).toBe(false);
    expect(cleanupAllowed(jump + CLEANUP_HOLD_MS - 1)).toBe(false);
    expect(cleanupAllowed(jump + CLEANUP_HOLD_MS)).toBe(true);
    expect(cleanupAllowed(jump + CLEANUP_HOLD_MS + MIN)).toBe(true);
  });

  it("otwieranie raz na dwa miesiące: nigdy dwa pominięcia z rzędu", () => {
    const opened = [0, 1, 2, 3, 4].map((i) => cleanupAllowed(T0 + i * 60 * DAY));
    expect(opened).toEqual([true, false, true, false, true]);
  });

  it("zegar poprawiony po skoku: sprzątanie wraca od razu, a kolejny skok znów jest wykryty", () => {
    cleanupAllowed(T0);
    expect(cleanupAllowed(T0 + 400 * DAY)).toBe(false);
    expect(cleanupAllowed(T0 + 10 * MIN)).toBe(true);
    expect(cleanupAllowed(T0 + 400 * DAY)).toBe(false);
  });

  it("drobna korekta wstecz przy złym zegarze nie kończy czekania", () => {
    cleanupAllowed(T0);
    expect(cleanupAllowed(T0 + 60 * DAY)).toBe(false);
    expect(cleanupAllowed(T0 + 60 * DAY - 2_000)).toBe(false);
  });

  it("zegar cofnięty: sprzątanie działa, a powrót do właściwej daty to skok", () => {
    cleanupAllowed(T0);
    expect(cleanupAllowed(T0 - 100 * DAY)).toBe(true);
    expect(cleanupAllowed(T0)).toBe(false);
  });

  it("uszkodzony zapis liczy się jak brak zapisu", () => {
    for (const raw of ["{zepsute", "null", "5", '{"seen":"wczoraj"}']) {
      localStorage.setItem(DANE.clockSeen, raw);
      expect(cleanupAllowed(T0)).toBe(true);
      expect(cleanupAllowed(T0 + 60 * DAY)).toBe(false);
    }
  });

  it("zablokowana pamięć: bez wyjątku, sprzątanie jak dotąd", () => {
    const blocked = () => { throw new DOMException("zablokowane", "SecurityError"); };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    expect(cleanupAllowed(T0)).toBe(true);
    expect(cleanupAllowed(T0 + 60 * DAY)).toBe(true);
  });

  it("pełna pamięć (odczyt działa, zapis nie): sprzątanie nie zatrzymuje się na zawsze", () => {
    cleanupAllowed(T0);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("pełna", "QuotaExceededError"); });
    expect(cleanupAllowed(T0 + 60 * DAY)).toBe(true);
  });
});
