import { beforeEach, describe, expect, it, vi } from "vitest";
import { backupKeyNames } from "@/lib/storage/keys";
import { cleanLogDraft, loadLogDraft, saveLogDraft, type LogDraft } from "./logDraft";

const KEY = "kaczy.training.logDraft.v1";
const TODAY = "2026-12-30";
const draft: Omit<LogDraft, "savedOn"> = { exerciseId: "a", rows: [{ reps: "10", kg: "22," }], note: "", timed: false };

describe("logDraft — niezapisane serie", () => {
  beforeEach(() => { saveLogDraft(null); localStorage.clear(); });

  it("szkic czyta się z dysku po ponownym uruchomieniu", async () => {
    saveLogDraft({ ...draft, rir: 2 }, TODAY);
    vi.resetModules();
    const again = await import("./logDraft");
    expect(again.loadLogDraft(TODAY)).toEqual({ ...draft, rir: 2, savedOn: TODAY });
  });

  it("szkic bez treści i `null` kasują zapis, a bez szkicu nic się nie zapisuje", () => {
    saveLogDraft(null);
    expect(localStorage.getItem(KEY)).toBeNull();
    saveLogDraft(draft, TODAY);
    saveLogDraft({ ...draft, rows: [{ reps: " ", kg: "" }], rir: 1 }, TODAY);
    expect(localStorage.getItem(KEY)).toBe("null");
    expect(loadLogDraft(TODAY)).toBeNull();
  });

  it("dzień: dzisiejszy szkic = „Dziś”, starszy zostaje przy swoim, za stary i z przyszłości = „Dziś”", () => {
    const at = (savedOn: string, day?: string) => { saveLogDraft({ ...draft, ...(day ? { day } : {}) }, savedOn); return loadLogDraft(TODAY)?.day; };
    expect(at(TODAY)).toBeUndefined();
    expect(at("2026-12-29")).toBe("2026-12-29");
    expect(at(TODAY, "2026-12-20")).toBe("2026-12-20");
    expect(at("2026-01-01")).toBeUndefined();
    expect(at("2027-05-01")).toBeUndefined();
  });

  it("śmieci odpadają, a pola są przycięte do limitów", () => {
    for (const bad of [null, 5, "x", [], {}, { ...draft }, { ...draft, savedOn: "wczoraj" }, { ...draft, savedOn: TODAY, exerciseId: "" }, { ...draft, savedOn: TODAY, rows: "x" }, { ...draft, savedOn: TODAY, rows: [null] }]) {
      expect(cleanLogDraft(bad)).toBeNull();
    }
    const clean = cleanLogDraft({ ...draft, savedOn: TODAY, rows: Array.from({ length: 99 }, () => ({ reps: "1".repeat(99), kg: 7 })), note: "n".repeat(999), rir: 99, day: "x" })!;
    expect(clean.rows).toHaveLength(30);
    expect(clean.rows[0]).toEqual({ reps: "1".repeat(16), kg: "" });
    expect(clean.note).toHaveLength(200);
    expect(clean).not.toHaveProperty("rir");
    expect(clean).not.toHaveProperty("day");
  });

  it("klucz nie wchodzi do kopii", () => {
    expect(backupKeyNames()).not.toContain(KEY);
  });
});
