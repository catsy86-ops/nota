import { describe, expect, it, vi } from "vitest";
import { launchPath } from "./startView";

describe("„Otwieraj na” (D-1)", () => {
  it("goły `/` na początku sesji przechodzi do wybranego działu", () => {
    expect(launchPath("/", "", true, "study", null, [])).toBe("/praca");
    expect(launchPath("/", "", true, "today", null, [])).toBe("/dzis");
  });

  it("Notatki, przeładowanie, link albo parametr — zostajemy", () => {
    expect(launchPath("/", "", true, "notes", null, [])).toBeNull();
    expect(launchPath("/", "", false, "study", null, [])).toBeNull();
    expect(launchPath("/kalendarz", "", true, "study", null, [])).toBeNull();
    expect(launchPath("/", "?new=1", true, "study", null, [])).toBeNull();
  });

  it("„Ostatni” przywraca zapamiętany dział; śmieci i ukryty dział zostawiają Notatki", () => {
    expect(launchPath("/", "", true, "last", "calendar", [])).toBe("/kalendarz");
    expect(launchPath("/", "", true, "last", null, [])).toBeNull();
    expect(launchPath("/", "", true, "last", "folder", [])).toBeNull();
    expect(launchPath("/", "", true, "study", null, ["study"])).toBeNull();
  });

  it("zapis: nieznana wartość wraca do Notatek", async () => {
    localStorage.clear();
    localStorage.setItem("kaczy.startView.v1", JSON.stringify("trash"));
    vi.resetModules();
    const { startViewStore } = await import("./startView");
    expect(startViewStore.get()).toBe("notes");
  });
});
