import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Kroki 6.1 i 4.12: GitHub i komputer liczą numer APK tak samo, a tag bez klucza podpisu kończy się błędem.
const WORKFLOW = readFileSync(".github/workflows/android.yml", "utf8");
const LOCAL = readFileSync("scripts/apk-local.ps1", "utf8");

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

describe("tag apk-* bez klucza podpisu", () => {
  it("kończy się błędem przed pobraniem kodu i budowaniem", () => {
    const guard = WORKFLOW.indexOf("if: startsWith(github.ref, 'refs/tags/apk-') && env.HAS_KEYSTORE != 'true'");
    expect(guard).toBeGreaterThan(-1);
    const checkout = WORKFLOW.indexOf("uses: actions/checkout@");
    expect(guard).toBeLessThan(checkout);
    expect(WORKFLOW.slice(guard, checkout)).toMatch(/::error[^\n]*ANDROID_KEYSTORE_BASE64[\s\S]*exit 1/);
  });
});
