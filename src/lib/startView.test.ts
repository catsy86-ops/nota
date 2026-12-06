import { describe, expect, it, vi } from "vitest";
import { applyStartView, launchPath, startViewStore } from "./startView";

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

describe("applyStartView: nowa karta z linku w aplikacji", () => {
  const run = (referrer: string) => {
    sessionStorage.clear();
    startViewStore.set("study");
    const replaceState = vi.fn();
    applyStartView({ pathname: "/", search: "", origin: "https://notki.test" } as Location, { state: null, replaceState } as unknown as History, referrer);
    return replaceState;
  };
  it("start z ikony (bez referrera albo z innej strony) przechodzi do Pracy", () => {
    expect(run("")).toHaveBeenCalledWith(null, "", "/praca");
    expect(run("https://google.com/")).toHaveBeenCalledWith(null, "", "/praca");
  });
  it("karta otwarta z linku w aplikacji (ten sam origin) zostaje na Notatkach", () => {
    expect(run("https://notki.test/praca")).not.toHaveBeenCalled();
  });
});
