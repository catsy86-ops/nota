import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bundleCerts, certDigests, EXPORTED, manifestIssues, PERMISSIONS, STORE_EXPORTED, STORE_PERMISSIONS } from "../../scripts/apk-policy.mjs";
import { mavenComponents, vendoredComponents } from "../../scripts/sbom.mjs";

// Krok 29: kontrola gotowego APK (scalony manifest i certyfikat) oraz spis bibliotek.
const NS = "http://schemas.android.com/apk/res/android";
const attr = (name: string, value: string) => `        A: ${NS}:${name}(0x01010003)=${value}`;
const str = (name: string, value: string) => attr(name, `"${value}" (Raw: "${value}")`);

function tree({ perms = PERMISSIONS, exported = EXPORTED, app = [attr("allowBackup", "false")], pkg = "pl.kaczy.notki" } = {}) {
  return [
    "N: android=http://schemas.android.com/apk/res/android (line=2)",
    "  E: manifest (line=2)", `    A: package="${pkg}" (Raw: "${pkg}")`,
    ...perms.flatMap((p) => ["      E: uses-permission (line=20)", str("name", p)]),
    "      E: application (line=80)", ...app,
    "          E: provider (line=90)", str("name", "zamkniety.Provider"), attr("exported", "false"),
    ...exported.flatMap((n) => ["          E: activity (line=91)", str("name", n), attr("exported", "true"),
      "              E: action (line=99)", str("name", "android.intent.action.VIEW")]),
  ].join("\n");
}

describe("kontrola manifestu gotowego APK", () => {
  it("przepuszcza dokładnie to, co jest na liście", () => {
    expect(manifestIssues(tree())).toEqual([]);
  });

  it("zatrzymuje nowe uprawnienie, także w odmianie -sdk-23, i brak dotychczasowego", () => {
    expect(manifestIssues(tree({ perms: [...PERMISSIONS, "android.permission.READ_CONTACTS"] }))).toEqual(["nowe uprawnienie: android.permission.READ_CONTACTS"]);
    const sdk23 = tree().replace("      E: application", `      E: uses-permission-sdk-23 (line=70)\n${str("name", "android.permission.READ_SMS")}\n      E: application`);
    expect(manifestIssues(sdk23)).toEqual(["nowe uprawnienie: android.permission.READ_SMS"]);
    expect(manifestIssues(tree({ perms: PERMISSIONS.filter((p) => !p.endsWith("CAMERA")) }))).toEqual(["brakuje: uprawnienie android.permission.CAMERA"]);
  });

  it("zatrzymuje nowy komponent otwarty dla innych aplikacji", () => {
    expect(manifestIssues(tree({ exported: [...EXPORTED, "obca.Usluga"] }))).toEqual(["nowe otwarty komponent: obca.Usluga"]);
  });

  it("zatrzymuje wersję próbną, kopię systemową i nieszyfrowane połączenia", () => {
    expect(manifestIssues(tree({ app: [attr("debuggable", "true"), attr("usesCleartextTraffic", "true")], pkg: "pl.kaczy.notki.proba" }))).toEqual([
      "inny identyfikator aplikacji: pl.kaczy.notki.proba",
      "kopia systemowa Androida nie jest wyłączona (allowBackup)",
      "włączone debuggable",
      "włączone usesCleartextTraffic",
    ]);
  });

  it("wersja do Google Play nie ma uprawnień ograniczanych przez sklep ani ekranów Health Connect", () => {
    expect(manifestIssues(tree({ perms: STORE_PERMISSIONS, exported: STORE_EXPORTED }), true)).toEqual([]);
    const plain = manifestIssues(tree(), true);
    for (const n of ["USE_EXACT_ALARM", "REQUEST_IGNORE_BATTERY_OPTIMIZATIONS", "health.READ_STEPS", "health.READ_HEART_RATE"]) expect(plain).toContain(`nowe uprawnienie: android.permission.${n}`);
    expect(plain.filter((i) => i.startsWith("nowe otwarty komponent"))).toHaveLength(3);
  });

  it("wersja do Google Play: limit wersji przy dokładnych alarmach to błąd", () => {
    const limited = tree({ perms: STORE_PERMISSIONS, exported: STORE_EXPORTED }).replace(str("name", "android.permission.SCHEDULE_EXACT_ALARM"), (m) => `${m}\n${attr("maxSdkVersion", "32")}`);
    expect(manifestIssues(limited, true)).toEqual(["SCHEDULE_EXACT_ALARM ma limit wersji Androida (maxSdkVersion)"]);
  });

  it("czyta odcisk certyfikatu AAB z keytool", () => {
    expect(bundleCerts(`\t SHA1: ${"CD:".repeat(19)}CD\n\t SHA256: ${"AB:".repeat(31)}AB\n`)).toEqual(["ab".repeat(32)]);
  });

  it("nieczytelny wynik narzędzia to błąd, a nie zgoda", () => {
    expect(manifestIssues("")).toEqual(["nie udało się odczytać manifestu"]);
  });

  it("czyta odcisk certyfikatu z apksigner", () => {
    expect(certDigests(`Signer #1 certificate DN: CN=x\nSigner #1 certificate SHA-256 digest: ${"AB".repeat(32)}\nSigner #1 certificate SHA-1 digest: ${"cd".repeat(20)}`)).toEqual(["ab".repeat(32)]);
  });
});

describe("spis bibliotek APK", () => {
  it("bierze wersję, która naprawdę weszła, i pomija projekty oraz powtórzenia", () => {
    const got = mavenComponents([
      "releaseRuntimeClasspath - Resolved configuration",
      "+--- androidx.appcompat:appcompat:1.7.1 -> 1.8.0",
      "|    \\--- org.jetbrains.kotlin:kotlin-stdlib -> 2.2.20 (*)",
      "|    +--- org.jetbrains.kotlin:kotlin-stdlib:1.8.22 -> 2.2.20 (c)",
      "|         \\--- com.a:b:{strictly 1.0} -> 1.0",
      "+--- project :capacitor-android (*)",
    ].join("\n")).map((c) => c.purl);
    expect(got).toEqual(["pkg:maven/androidx.appcompat/appcompat@1.8.0", "pkg:maven/com.a/b@1.0", "pkg:maven/org.jetbrains.kotlin/kotlin-stdlib@2.2.20"]);
  });

  it("obejmuje pliki skopiowane do public/", () => {
    const assets = JSON.parse(readFileSync("scripts/vendored-assets.json", "utf8"));
    const got = vendoredComponents(assets);
    expect(got).toHaveLength(assets.committed.length + assets.copied.length);
    expect(got.map((c) => c.purl)).toContain("pkg:npm/%40tesseract.js-data/pol@1.0.0");
  });
});
