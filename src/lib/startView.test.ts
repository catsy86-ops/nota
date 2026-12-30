import { describe, expect, it, vi } from "vitest";
import { cameFromOtherSite, applyStartView, launchPath, resumePath, startViewStore, type LaunchInput } from "./startView";

const H = 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const at = (over: Partial<LaunchInput>): string | null => launchPath({
  pathname: "/", search: "", hash: "", firstInSession: true, installed: false, choice: "last", lastSeen: null, hidden: [], now: NOW, ...over,
});

describe("jedna decyzja startu: „Otwieraj na” (D-1) + wznowienie (QL-3)", () => {
  it("wybrany dział wygrywa — w karcie i w zainstalowanej aplikacji, także po długiej przerwie", () => {
    expect(at({ choice: "study" })).toBe("/praca");
    expect(at({ choice: "today" })).toBe("/dzis");
    expect(at({ choice: "study", installed: true, lastSeen: { at: NOW - 9 * H, path: "/kalendarz" } })).toBe("/praca");
    expect(at({ choice: "notes", installed: true, lastSeen: { at: NOW - H, path: "/kalendarz" } })).toBeNull();
  });

  it("przeładowanie, link albo parametr — zostajemy", () => {
    expect(at({ choice: "study", firstInSession: false })).toBeNull();
    expect(at({ choice: "study", pathname: "/kalendarz" })).toBeNull();
    expect(at({ choice: "study", search: "?new=1" })).toBeNull();
    expect(at({ choice: "study", hash: "#share=abc" })).toBeNull();
    expect(at({ installed: true, lastSeen: { at: NOW - 9 * H, path: "/praca" }, hash: "#pair=ABCDEFGHJKMN" })).toBeNull();
    expect(at({ choice: "study", hidden: ["study"] })).toBeNull();
  });

  it("„Ostatni” w zainstalowanej aplikacji: do 4 h ostatnie miejsce, od 4 h „Dziś”", () => {
    const installed = true;
    expect(at({ installed, lastSeen: { at: NOW - 3 * H, path: "/praca?budowa=x" } })).toBe("/praca?budowa=x");
    expect(at({ installed, lastSeen: { at: NOW - 4 * H, path: "/praca" } })).toBe("/dzis");
    expect(at({ installed, lastSeen: { at: NOW - 30 * H, path: "/" } })).toBe("/dzis");
    expect(at({ installed, lastSeen: { at: NOW - H, path: "/" } })).toBeNull();
    expect(at({ installed, lastSeen: null })).toBeNull();
  });

  it("„Ostatni” w karcie przeglądarki: goły `/` to Notatki", () => {
    expect(at({ lastSeen: { at: NOW - H, path: "/kalendarz" } })).toBeNull();
    expect(at({ lastSeen: { at: NOW - 9 * H, path: "/kalendarz" } })).toBeNull();
  });

  it("„Ostatni” nie przywraca udostępniania, akcji, adresów spoza aplikacji ani ukrytego działu", () => {
    for (const path of ["/share?share-title=x", "/notatka/a?akcja=done", "/?new=list", "//zly.example", "https://x"]) {
      expect(at({ installed: true, lastSeen: { at: NOW - H, path } })).toBeNull();
    }
    expect(at({ installed: true, lastSeen: { at: NOW - H, path: "/kalendarz" }, hidden: ["calendar"] })).toBeNull();
  });

  it("powrót do schowanej aplikacji: po 4 h na dział startowy, chyba że już tam jest", () => {
    expect(resumePath(null, NOW, "/", "last", [])).toBeNull();
    expect(resumePath(NOW - 2 * H, NOW, "/praca", "last", [])).toBeNull();
    expect(resumePath(NOW - 5 * H, NOW, "/praca", "last", [])).toBe("/dzis");
    expect(resumePath(NOW - 5 * H, NOW, "/dzis", "last", [])).toBeNull();
    expect(resumePath(NOW - 5 * H, NOW, "/kalendarz", "study", [])).toBe("/praca");
    expect(resumePath(NOW - 5 * H, NOW, "/kalendarz", "notes", [])).toBe("/");
    expect(resumePath(NOW - 5 * H, NOW, "/kalendarz", "study", ["study"])).toBeNull();
  });

  it("zapis: domyślnie i przy nieznanej wartości „Ostatni”", async () => {
    localStorage.clear();
    vi.resetModules();
    expect((await import("./startView")).startViewStore.get()).toBe("last");
    localStorage.setItem("kaczy.startView.v1", JSON.stringify("trash"));
    vi.resetModules();
    expect((await import("./startView")).startViewStore.get()).toBe("last");
  });
});

describe("applyStartView: nowa karta z linku w aplikacji", () => {
  const run = (referrer: string, hash = "") => {
    sessionStorage.clear();
    startViewStore.set("study");
    const replaceState = vi.fn();
    applyStartView({ pathname: "/", search: "", hash, origin: "https://notki.test" } as Location, { state: null, replaceState } as unknown as History, referrer);
    return replaceState;
  };
  it("start z ikony (bez referrera albo z innej strony) przechodzi do Pracy", () => {
    expect(run("")).toHaveBeenCalledWith(null, "", "/praca");
    expect(run("https://google.com/")).toHaveBeenCalledWith(null, "", "/praca");
  });
  it("link z treścią we fragmencie nie jest podmieniany na dział startowy", () => {
    expect(run("", "#share=abc")).not.toHaveBeenCalled();
  });
  it("karta otwarta z linku w aplikacji (ten sam origin) zostaje na Notatkach", () => {
    expect(run("https://notki.test/praca")).not.toHaveBeenCalled();
  });
});

it("link z obcej strony poznajemy po jej adresie; pusty i własny to nie obcy", () => {
  expect(cameFromOtherSite("https://zly.example/x")).toBe(true);
  expect(cameFromOtherSite(`${window.location.origin}.zly.example/`)).toBe(true);
  expect(cameFromOtherSite("")).toBe(false);
  expect(cameFromOtherSite(`${window.location.origin}/praca`)).toBe(false);
});
