import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Krok 6.1: GitHub i komputer liczą numer APK tak samo.
const WORKFLOW = readFileSync(".github/workflows/android.yml", "utf8");
const LOCAL = readFileSync("scripts/apk-local.ps1", "utf8").replace(/\r\n/g, "\n");

describe("numer APK (versionCode)", () => {
  it("oba źródła biorą czas commita w minutach, z obcięciem w dół", () => {
    expect(WORKFLOW).toContain('seconds="$(git log -1 --format=%ct)"');
    expect(WORKFLOW).toContain('echo "NOTKI_VERSION_CODE=$((seconds / 60))" >> "$GITHUB_ENV"');
    expect(LOCAL).toContain("$seconds = git log -1 --format=%ct");
    expect(LOCAL).toContain("$code = [int][Math]::Floor([long]$seconds / 60)");
  });

  it("nic nie nadpisuje numeru dawnym sposobem", () => {
    expect(WORKFLOW).not.toMatch(/NOTKI_VERSION_CODE:/);
    expect(LOCAL).not.toContain("rev-list");
  });
});

// Krok 29: klucz podpisu nigdy obok kodu z paczek (npm, Gradle).
describe("podpis APK oddzielony od budowania", () => {
  const signAt = WORKFLOW.indexOf("\n  sign:\n");
  const build = WORKFLOW.slice(WORKFLOW.indexOf("\njobs:"), signAt);
  const sign = WORKFLOW.slice(signAt);

  it("zadanie build nie widzi sekretów, a sign nie uruchamia paczek", () => {
    expect(signAt).toBeGreaterThan(-1);
    expect(build).not.toContain("secrets.");
    expect(build).toContain("npm ci");
    expect(sign).toContain("environment: release");
    expect(sign).not.toMatch(/run:.*npm|gradlew|cache:|setup-node/);
  });

  it("brak klucza kończy sign błędem przed pobraniem czegokolwiek", () => {
    const guard = sign.indexOf("ANDROID_KEYSTORE_BASE64 != ''");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(sign.indexOf("uses: actions/checkout@"));
    expect(sign.slice(guard)).toMatch(/::error[^\n]*ANDROID_KEYSTORE_BASE64[\s\S]*exit 1/);
  });

  it("sign sprawdza sumę przed podpisem, a po nim certyfikat", () => {
    const order = ["sha256sum --check", "apksigner\" sign", "check-apk.mjs out/notki.apk --signed", "actions/upload-artifact@"].map((t) => sign.indexOf(t));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("Gradle nie zna klucza, a skrypt lokalny oddaje hasło tylko apksignerowi", () => {
    expect(readFileSync("android/app/build.gradle", "utf8")).not.toMatch(/signingConfig|KEYSTORE/);
    const clear = LOCAL.indexOf("Remove-Item Env:NOTKI_KEYSTORE_PASSWORD");
    const set = LOCAL.indexOf("$env:NOTKI_KEYSTORE_PASSWORD = $ksPw");
    expect(clear).toBeGreaterThan(-1);
    expect(clear).toBeLessThan(LOCAL.indexOf("npm run build:android\n"));
    expect(set).toBeGreaterThan(LOCAL.indexOf("gradlew.bat assembleRelease"));
    expect(LOCAL).toContain("check-apk.mjs $work --signed");
  });
});
