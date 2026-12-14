import { describe, expect, it } from "vitest";
import { stampText } from "./PaperStamp";

describe("pieczątka kartki (DW-2): stan zapisu i liczba notatek", () => {
  const at = new Date(2026, 11, 14, 14, 2).getTime();

  it("po zapisie: godzina i liczba notatek z odmianą", () => {
    expect(stampText({ phase: "idle", pendingWrites: 0, savedAt: at }, 3)).toBe("ZAPISANO 14:02 · 3 NOTATKI");
    expect(stampText({ phase: "idle", pendingWrites: 0, savedAt: at }, 1)).toBe("ZAPISANO 14:02 · 1 NOTATKA");
    expect(stampText({ phase: "idle", pendingWrites: 0, savedAt: at }, 5)).toBe("ZAPISANO 14:02 · 5 NOTATEK");
  });

  it("bez listy notatek (Kalendarz, Grafik) — sam stan zapisu", () => {
    expect(stampText({ phase: "idle", pendingWrites: 0, savedAt: at }, null)).toBe("ZAPISANO 14:02");
  });

  it("w trakcie, po błędzie i przed pierwszym zapisem w sesji", () => {
    expect(stampText({ phase: "saving", pendingWrites: 2, savedAt: at }, null)).toBe("ZAPISUJĘ…");
    expect(stampText({ phase: "error", pendingWrites: 0, savedAt: at }, null)).toBe("BŁĄD ZAPISU");
    expect(stampText({ phase: "idle", pendingWrites: 0, savedAt: null }, 0)).toBe("ZAPISANE NA URZĄDZENIU · 0 NOTATEK");
  });
});
