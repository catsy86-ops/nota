import { describe, expect, it } from "vitest";
import { exchangeIdleDays, syncIndicatorText, syncTone } from "./syncIndicator";

describe("wskaźnik synchronizacji w nagłówku (Q4.1)", () => {
  it("ważność stanów: wstrzymanie > offline > błąd > połączenie", () => {
    expect(syncTone({ status: "rekeyed", lastError: "x" }, false)).toBe("rekeyed");
    expect(syncTone({ status: "connected", lastError: "x" }, false)).toBe("offline");
    expect(syncTone({ status: "connected", lastError: "x" }, true)).toBe("error");
    expect(syncTone({ status: "connected", lastError: null }, true)).toBe("connected");
    expect(syncTone({ status: "connecting", lastError: null }, true)).toBe("connecting");
    expect(syncTone({ status: "connected", lastError: null, serverSilent: true, peerCount: 0 }, true)).toBe("silent");
    expect(syncTone({ status: "connected", lastError: null, serverSilent: true, peerCount: 1 }, true)).toBe("connected");
    expect(syncTone({ status: "connected", lastError: null, serverSilent: true, peerCount: 0 }, false)).toBe("offline");
  });

  it("DA2: dni bez wymiany liczą się od ostatnio widzianego urządzenia, od 3 pełnych dni", () => {
    const DAY = 86_400_000;
    const now = 100 * DAY;
    expect(exchangeIdleDays({}, now)).toBeNull();
    expect(exchangeIdleDays({ Telefon: now - 3 * DAY + 1 }, now)).toBeNull();
    expect(exchangeIdleDays({ Telefon: now - 3 * DAY }, now)).toBe(3);
    // Liczy się najświeższe z urządzeń; data z przyszłości (cofnięty zegar) nie daje ostrzeżenia.
    expect(exchangeIdleDays({ Telefon: now - 40 * DAY, Laptop: now - 5 * DAY }, now)).toBe(5);
    expect(exchangeIdleDays({ Telefon: now + DAY }, now)).toBeNull();
  });

  it("DA2: napis o braku wymiany tylko bez urządzeń online; błąd i wstrzymanie mają pierwszeństwo", () => {
    expect(syncIndicatorText("connected", 0, null, 5).short).toBe("Brak wymiany od 5 dni");
    expect(syncIndicatorText("connected", 0, null, 5).label).toContain("Otwórz aplikację na obu urządzeniach naraz");
    expect(syncIndicatorText("offline", 0, null, 12).short).toBe("Offline, brak wymiany od 12 dni");
    expect(syncIndicatorText("connected", 1, null, 5).short).toBe("Połączono · 1 urządzenie");
    expect(syncIndicatorText("error", 0, null, 5).short).toBe("Błąd synchronizacji");
    expect(syncIndicatorText("rekeyed", 0, null, 5).short).toBe("Wstrzymana");
  });

  it("napis: liczba urządzeń, czekanie i godzina przejścia w offline", () => {
    expect(syncIndicatorText("connected", 2, null).short).toBe("Połączono · 2 urządzenia");
    expect(syncIndicatorText("connected", 0, null).short).toBe("Czekam na inne urządzenia");
    const at = new Date(2026, 10, 27, 14, 2).getTime();
    expect(syncIndicatorText("offline", 0, at).short).toBe("Offline od 14:02");
    expect(syncIndicatorText("offline", 0, null).short).toBe("Offline");
  });
});
