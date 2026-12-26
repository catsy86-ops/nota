import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * C5.1: wtyczka Health Connect dokłada w swoim manifeście kilkadziesiąt uprawnień zdrowotnych (odczyt i zapis). Aplikacja używa
 * tylko odczytu kroków i tętna — pozostałe muszą być w manifeście aplikacji usunięte (`tools:node="remove"`). Strażnik pilnuje,
 * żeby po aktualizacji wtyczki nie wyciekło do APK nowe uprawnienie.
 */
const APP = readFileSync("android/app/src/main/AndroidManifest.xml", "utf8");
const PLUGIN = readFileSync("node_modules/@capgo/capacitor-health/android/src/main/AndroidManifest.xml", "utf8");
// Ogólnie: każdy znacznik uprawnienia (także `-sdk-23`), nazwa z dowolnej pozycji atrybutu.
const TAG = /<uses-permission(?:-sdk-23)?\b[^>]*>/g;
const KEEP = new Set(["android.permission.health.READ_STEPS", "android.permission.health.READ_HEART_RATE"]);

const perms = (xml: string) => [...xml.matchAll(TAG)].map((m) => ({
  name: /android:name="([^"]+)"/.exec(m[0])?.[1] ?? "",
  removed: m[0].includes('tools:node="remove"'),
}));
const health = (xml: string) => perms(xml).filter((p) => /^android\.permission\.health\./i.test(p.name));

describe("manifest Androida: uprawnienia zdrowotne (C5.1)", () => {
  it("aplikacja zachowuje tylko odczyt kroków i tętna", () => {
    const kept = health(APP).filter((p) => !p.removed).map((p) => p.name).sort();
    expect(kept).toEqual([...KEEP].sort());
  });

  it("każde uprawnienie zdrowotne wtyczki spoza dwóch używanych jest w manifeście aplikacji usunięte", () => {
    const removed = new Set(perms(APP).filter((p) => p.removed).map((p) => p.name));
    const plugin = perms(PLUGIN);
    // Zmiana formatu manifestu wtyczki dałaby pustą listę i zielony wynik — wymagamy, żeby parser coś znalazł.
    expect(plugin.length).toBeGreaterThan(40);
    const missing = plugin.map((p) => p.name).filter((n) => !KEEP.has(n) && !removed.has(n));
    expect(missing).toEqual([]);
  });

  it("wtyczka nie dokłada uprawnień spoza zdrowotnych bez wiedzy aplikacji", () => {
    const extra = perms(PLUGIN).map((p) => p.name).filter((n) => !/^android\.permission\.health\./.test(n));
    expect(extra).toEqual([]);
  });

  it("aparat, położenie i mikrofon są w manifeście, ale nie blokują instalacji; położenia w tle nie ma (6.2)", () => {
    const names = perms(APP).filter((p) => !p.removed).map((p) => p.name.replace("android.permission.", ""));
    // Oba zestawy Capacitor prosi razem (`BridgeWebChromeClient`): brak jednego wpisu = odmowa bez pytania.
    for (const n of ["CAMERA", "ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "RECORD_AUDIO", "MODIFY_AUDIO_SETTINGS"]) expect(names).toContain(n);
    expect(names).not.toContain("ACCESS_BACKGROUND_LOCATION");
    for (const f of ["camera", "location.gps", "microphone"]) expect(APP).toContain(`<uses-feature android:name="android.hardware.${f}" android:required="false" />`);
  });

  it("w manifeście aplikacji tylko MainActivity jest wyeksportowana", () => {
    expect((APP.match(/android:exported="true"/g) ?? []).length).toBe(1);
  });

  it("dane nie idą do kopii w chmurze ani na nowy telefon (audyt OWASP 2026-12-24)", () => {
    expect(APP).toContain('android:allowBackup="false"');
    expect(APP).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
    const rules = readFileSync("android/app/src/main/res/xml/data_extraction_rules.xml", "utf8");
    for (const part of ["cloud-backup", "device-transfer"]) {
      const body = new RegExp(`<${part}>([\\s\\S]*?)</${part}>`).exec(rules)?.[1] ?? "";
      for (const d of ["root", "file", "database", "sharedpref", "external"]) expect(body).toContain(`<exclude domain="${d}" path="." />`);
    }
  });

  it("manifest deklaruje przestrzeń nazw tools i adres polityki prywatności jest w zasobach", () => {
    expect(APP).toContain('xmlns:tools="http://schemas.android.com/tools"');
    expect(readFileSync("android/app/src/main/res/values/strings.xml", "utf8")).toContain("health_connect_privacy_policy_url");
  });
});
