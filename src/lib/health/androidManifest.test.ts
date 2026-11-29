import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * C5.1: wtyczka Health Connect dokłada w swoim manifeście kilkadziesiąt uprawnień zdrowotnych (odczyt i zapis). Aplikacja używa
 * tylko odczytu kroków i tętna — pozostałe muszą być w manifeście aplikacji usunięte (`tools:node="remove"`). Strażnik pilnuje,
 * żeby po aktualizacji wtyczki nie wyciekło do APK nowe uprawnienie.
 */
const APP = readFileSync("android/app/src/main/AndroidManifest.xml", "utf8");
const PLUGIN = readFileSync("node_modules/@capgo/capacitor-health/android/src/main/AndroidManifest.xml", "utf8");
const HEALTH = /<uses-permission android:name="(android\.permission\.health\.[A-Z_0-9]+)"([^>]*)\/>/g;
const KEEP = new Set(["android.permission.health.READ_STEPS", "android.permission.health.READ_HEART_RATE"]);

const perms = (xml: string) => [...xml.matchAll(HEALTH)].map((m) => ({ name: m[1], removed: m[2].includes('tools:node="remove"') }));

describe("manifest Androida: uprawnienia zdrowotne (C5.1)", () => {
  it("aplikacja zachowuje tylko odczyt kroków i tętna", () => {
    const kept = perms(APP).filter((p) => !p.removed).map((p) => p.name).sort();
    expect(kept).toEqual([...KEEP].sort());
  });

  it("każde uprawnienie zdrowotne wtyczki spoza dwóch używanych jest w manifeście aplikacji usunięte", () => {
    const removed = new Set(perms(APP).filter((p) => p.removed).map((p) => p.name));
    const missing = perms(PLUGIN).map((p) => p.name).filter((n) => !KEEP.has(n) && !removed.has(n));
    expect(missing).toEqual([]);
  });

  it("manifest deklaruje przestrzeń nazw tools i adres polityki prywatności jest w zasobach", () => {
    expect(APP).toContain('xmlns:tools="http://schemas.android.com/tools"');
    expect(readFileSync("android/app/src/main/res/values/strings.xml", "utf8")).toContain("health_connect_privacy_policy_url");
  });
});
