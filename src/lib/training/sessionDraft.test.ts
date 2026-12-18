import { beforeEach, describe, expect, it } from "vitest";
import { afterLogged, startSession } from "./session";
import { cleanSession, loadSession, saveSession, SESSION_TTL_MS, sessionStore } from "./sessionDraft";

const NOW = 1_800_000_000_000;
const plan = { name: "Push", exerciseIds: ["a", "b", "c"], targetSets: 3, targetReps: 8 };
const fresh = () => startSession(plan, NOW)!;

describe("sessionDraft — trening w toku (Fala 1, 1.10)", () => {
  beforeEach(() => { localStorage.clear(); sessionStore.set(null); });

  it("zapisana sesja wraca z miejscem w planie i licznikami", () => {
    const s = afterLogged(fresh(), 1200, true);
    saveSession(s);
    expect(loadSession(NOW + 60_000)).toEqual(s);
    expect(JSON.parse(localStorage.getItem("kaczy.training.session.v1") ?? "null").index).toBe(1);
  });

  it("skończony trening i „null” kasują zapis (podsumowanie nie wraca po odświeżeniu)", () => {
    saveSession(fresh());
    saveSession(afterLogged(afterLogged(afterLogged(fresh(), 1, false), 1, false), 1, false));
    expect(localStorage.getItem("kaczy.training.session.v1")).toBe("null");
    expect(loadSession(NOW)).toBeNull();
  });

  it("wygasa po 12 h od startu, a data z przyszłości jest odrzucona", () => {
    expect(cleanSession(fresh(), NOW + SESSION_TTL_MS)).not.toBeNull();
    expect(cleanSession(fresh(), NOW + SESSION_TTL_MS + 1)).toBeNull();
    expect(cleanSession(fresh(), NOW - 10 * 60_000)).toBeNull();
  });

  it("śmieci odpadają, a liczby poza zakresem unieważniają całość", () => {
    for (const bad of [null, 5, "x", [], {}, { ...fresh(), exerciseIds: [] }, { ...fresh(), index: -1 }, { ...fresh(), volume: Infinity }, { ...fresh(), startedAt: "x" }, { ...fresh(), planName: 1 }]) {
      expect(cleanSession(bad, NOW)).toBeNull();
    }
    const dirty = cleanSession({ ...fresh(), exerciseIds: ["a", 7, "", "b"], steps: ["logged", "hack"], planName: "x".repeat(500) }, NOW)!;
    expect(dirty.exerciseIds).toEqual(["a", "b"]);
    expect(dirty.steps).toEqual(["logged"]);
    expect(dirty.planName).toHaveLength(80);
  });
});