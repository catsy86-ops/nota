import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { bundleCerts, CERT_SHA256, certDigests, manifestIssues } from "./apk-policy.mjs";

/**
 * Kontrola gotowego APK (krok 29): `node scripts/check-apk.mjs plik.apk [--signed] [--store]`. Uprawnienia, otwarte komponenty i flagi ze
 * scalonego manifestu, a z `--signed` także podpis i certyfikat wydań. `--store`: lista wersji do Google Play.
 * `plik.aab --bundle`: sam podpis i certyfikat paczki. Kod 1 = nie wydawać.
 */
const [apk, ...flags] = process.argv.slice(2);
if (!apk || !existsSync(apk)) { console.error("Podaj istniejący plik APK."); process.exit(2); }

const win = process.platform === "win32";
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || (win ? join(process.env.LOCALAPPDATA ?? "", "Android", "Sdk") : "");
const versions = existsSync(join(sdk, "build-tools")) ? readdirSync(join(sdk, "build-tools")).filter((v) => /^\d+(\.\d+)*$/.test(v)) : [];
versions.sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
const tools = join(sdk, "build-tools", versions.at(-1) ?? "");
if (!versions.length) { console.error(`Brak build-tools w ${sdk || "ANDROID_HOME"}.`); process.exit(2); }

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, out: r.stdout ?? "", err: r.stderr || String(r.error ?? "") };
}

const issues = [];
if (flags.includes("--bundle")) {
  const signed = run("jarsigner", ["-J-Duser.language=en", "-verify", apk]);
  const certs = bundleCerts(run("keytool", ["-J-Duser.language=en", "-printcert", "-jarfile", apk]).out);
  if (!signed.ok || !/jar verified/.test(signed.out)) console.error("AAB: podpis nieprawidłowy albo go nie ma.");
  else if (certs.length !== 1 || certs[0] !== CERT_SHA256) console.error(`AAB: inny certyfikat: ${certs.join(", ") || "brak"}`);
  else { console.log("AAB w porządku (podpis i certyfikat wydań)."); process.exit(0); }
  process.exit(1);
}

const tree = run(join(tools, win ? "aapt2.exe" : "aapt2"), ["dump", "xmltree", "--file", "AndroidManifest.xml", apk]);
issues.push(...(tree.ok ? manifestIssues(tree.out, flags.includes("--store")) : [`aapt2: ${tree.err.trim()}`]));

if (flags.includes("--signed")) {
  // `apksigner` to skrypt .bat; jar uruchomiony wprost omija cytowanie ścieżek przez cmd.
  const v = run("java", ["-jar", join(tools, "lib", "apksigner.jar"), "verify", "--print-certs", apk]);
  const certs = certDigests(v.out);
  if (!v.ok) issues.push(`podpis: ${v.err.trim() || "nieprawidłowy"}`);
  else if (certs.length !== 1 || certs[0] !== CERT_SHA256) issues.push(`inny certyfikat: ${certs.join(", ") || "brak"}`);
}

if (issues.length) {
  console.error(`APK nie przeszedł kontroli:\n- ${issues.join("\n- ")}`);
  process.exit(1);
}
console.log(`APK w porządku${flags.includes("--signed") ? " (podpis i certyfikat wydań też)" : ""}. SHA-256: ${createHash("sha256").update(readFileSync(apk)).digest("hex")}`);
