import { describe, expect, it } from "vitest";
import type { PushItem } from "@/lib/push/schedule";
import { cleanSavedPlan, missedAlarms, missedMessage, planSnapshot } from "./missed";

const H = 3_600_000;
const NOW = new Date(2026, 9, 14, 12).getTime();
const item = (key: string, at: number, title = key): PushItem => ({ key, at, title, body: "", url: "/grafik" });

describe("brakujące powiadomienia (A7 planu powiadomień)", () => {
  it("plan bez notatek i bez minionych, najbliższe najpierw", () => {
    const plan = planSnapshot([item("a:2026-10-15", NOW + 2 * H), item("n:x:1", NOW + H), item("v:c:2026-10-14", NOW + H), item("s:old", NOW - H)], NOW);
    expect(plan.savedAt).toBe(NOW);
    expect(plan.items.map((i) => i.key)).toEqual(["v:c:2026-10-14", "a:2026-10-15"]);
  });

  it("minione od zapisu do teraz — bez obsłużonych z powiadomienia i bez przyszłych", () => {
    const plan = { savedAt: NOW, items: [
      { key: "a:1", at: NOW + H, title: "Zmiana za 60 min", url: "/grafik" },
      { key: "v:1", at: NOW + 2 * H, title: "Serwis dziś: Lipowa", url: "/praca" },
      { key: "d:1", at: NOW + 5 * H, title: "Dostawa dziś", url: "/praca" },
    ] };
    const log = [{ at: NOW + 2 * H + 60_000, src: "alarm" as const, ev: "open" as const, title: "Serwis dziś: Lipowa", key: "v:1" }];
    expect(missedAlarms(plan, NOW + 3 * H, log).map((i) => i.key)).toEqual(["a:1"]);
    // Wpis „w zasobniku” nie znaczy obsłużone.
    expect(missedAlarms(plan, NOW + 3 * H, [{ ...log[0], ev: "tray" }]).map((i) => i.key)).toEqual(["a:1", "v:1"]);
    expect(missedAlarms(null, NOW, [])).toEqual([]);
  });

  it("stuknięcie w podsumowanie grupy obsługuje terminy z tej chwili; ten sam tytuł innego terminu — nie", () => {
    const plan = { savedAt: NOW, items: [
      { key: "a:1", at: NOW + H, title: "Grafik", url: "/" },
      { key: "z:1", at: NOW + H, title: "Grafik 2", url: "/" },
      { key: "a:2", at: NOW + 2 * H, title: "Grafik", url: "/" },
    ] };
    const log = [{ at: NOW + H + 1, src: "alarm" as const, ev: "open" as const, title: "Grafik: 2", key: `g:grafik:${NOW + H}` }];
    expect(missedAlarms(plan, NOW + 3 * H, log).map((i) => i.key)).toEqual(["a:2"]);
  });

  it("termin sprzed zapisu (aplikacja była na ekranie) się nie liczy", () => {
    const plan = { savedAt: NOW, items: [{ key: "a:1", at: NOW - 1, title: "x", url: "/" }] };
    expect(missedAlarms(plan, NOW + H, [])).toEqual([]);
  });

  it("plan z localStorage jest czyszczony", () => {
    expect(cleanSavedPlan({ savedAt: 1, items: [{ key: "a", at: 2, title: "t", url: "/" }, { key: 1 }, null] })?.items).toHaveLength(1);
    expect(cleanSavedPlan({ items: [] })).toBeNull();
    expect(cleanSavedPlan("x")).toBeNull();
  });

  it("dymek: odmiana i najwyżej 4 tytuły", () => {
    const list = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `k${i}`, at: i, title: `T${i}`, url: "/" }));
    expect(missedMessage(list(1)).title).toBe("Gdy aplikacja była zamknięta, przyszło 1 powiadomienie");
    expect(missedMessage(list(3)).title).toBe("Gdy aplikacja była zamknięta, przyszły 3 powiadomienia");
    expect(missedMessage(list(6)).title).toBe("Gdy aplikacja była zamknięta, przyszło 6 powiadomień");
    expect(missedMessage(list(6)).description).toBe("T0 · T1 · T2 · T3 i 2 więcej — pełna lista w Ustawieniach, w historii powiadomień.");
  });
});
