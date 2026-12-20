import { describe, expect, it } from "vitest";
import { dayKey, dayKeyOfParts } from "./dayKey";

describe("dayKey", () => {
  it("lokalny dzień z daty i ze znacznika czasu, z zerami", () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
    expect(dayKey(new Date(2026, 11, 31, 0, 0).getTime())).toBe("2026-12-31");
  });

  it("zmiana czasu: dzień po przestawieniu zegara zostaje właściwym dniem", () => {
    // Wiosna (marzec) i jesień (październik) — składowe daty, więc doba 23 h i 25 h nie przesuwa klucza.
    expect(dayKey(new Date(2026, 2, 29, 12))).toBe("2026-03-29");
    expect(dayKey(new Date(2026, 2, 30, 0, 0))).toBe("2026-03-30");
    expect(dayKey(new Date(2026, 9, 25, 12))).toBe("2026-10-25");
    expect(dayKey(new Date(2026, 9, 25, 23, 59))).toBe("2026-10-25");
    expect(dayKey(new Date(2026, 9, 26, 0, 0))).toBe("2026-10-26");
  });

  it("bez argumentu — dziś", () => {
    expect(dayKey()).toBe(dayKey(new Date()));
  });

  it("dayKeyOfParts dopełnia zerami", () => {
    expect(dayKeyOfParts(2026, 3, 4)).toBe("2026-03-04");
  });
});
