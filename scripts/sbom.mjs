import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Spis bibliotek APK (krok 29) w formacie CycloneDX: paczki npm z `package-lock.json`, biblioteki Androida
 * z `releaseRuntimeClasspath` i pliki skopiowane do `public/`. `node scripts/sbom.mjs [plik.json]`.
 * Po ogłoszeniu luki w bibliotece mówi od razu, czy dane wydanie ją ma.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Wynik `gradlew :app:dependencies` → biblioteki w wersji, która naprawdę weszła (`a:b:1 -> 2` to 2). */
export function mavenComponents(text) {
  const seen = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = /^[| ]*[+\\]--- ([\w.-]+):([\w.-]+)(?::(?:\{strictly )?([\w.+-]+)\}?)?(?: -> ([\w.+-]+))?(?: \((?:\*|c)\))*\s*$/.exec(line);
    const version = m && (m[4] ?? m[3]);
    if (!version) continue;
    const purl = `pkg:maven/${m[1]}/${m[2]}@${version}`;
    seen.set(purl, { "bom-ref": purl, type: "library", group: m[1], name: m[2], version, purl });
  }
  return [...seen.values()].sort((a, b) => a.purl.localeCompare(b.purl));
}

export function vendoredComponents({ committed, copied }) {
  return [...committed, ...copied].map((v) => ({
    "bom-ref": `vendored:${v.file ?? v.dir}:${v.package}`, type: v.file ? "file" : "library", name: v.package, version: v.version,
    purl: `pkg:npm/${v.package.replace("@", "%40")}@${v.version}`, licenses: [{ license: { id: v.license } }],
    ...(v.sha256 ? { hashes: [{ alg: "SHA-256", content: v.sha256 }] } : {}),
    properties: [{ name: "notki:path", value: v.file ?? v.dir }],
  }));
}

function run(cmd, args, cwd) {
  // `npm` i `gradlew` na Windows to pliki .cmd/.bat, które wymagają powłoki; argumenty są stałe, bez danych z zewnątrz.
  const r = spawnSync([cmd, ...args].join(" "), { cwd, encoding: "utf8", maxBuffer: 128 * 1024 * 1024, shell: true });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")}: ${r.stderr || r.error}`);
  return r.stdout;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = process.argv[2] ?? "dist-apk/notki-sbom.json";
  const bom = JSON.parse(run("npm", ["sbom", "--sbom-format", "cyclonedx", "--omit", "dev", "--package-lock-only"], root));
  const gradle = process.platform === "win32" ? ".\\gradlew.bat" : "./gradlew";
  const maven = mavenComponents(run(gradle, ["-q", ":app:dependencies", "--configuration", "releaseRuntimeClasspath", "--console=plain"], join(root, "android")));
  if (maven.length < 20) throw new Error(`Podejrzanie mało bibliotek Androida: ${maven.length}`);
  const vendored = vendoredComponents(JSON.parse(readFileSync(join(root, "scripts/vendored-assets.json"), "utf8")));
  const npm = bom.components.length;
  bom.components.push(...maven, ...vendored);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(bom, null, 2));
  console.log(`${out}: npm ${npm}, Android ${maven.length}, pliki w public/ ${vendored.length}`);
}
