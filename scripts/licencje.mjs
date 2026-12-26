// Spis licencji pakietów, które trafiają do aplikacji (krok 6.3): public/licencje.txt, pokazywany w „O aplikacji”.
// Lista z package-lock.json (bez pakietów `dev`, ale z danymi OCR i krojami), treść z plików licencji w node_modules.
// Pakiety o identycznej treści są razem. Plik jest w .gitignore; skrypt biegnie w predev/prebuild.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
/** Pierwsza linia pliku — po niej aplikacja odróżnia spis od strony głównej podstawionej przez serwer. */
export const HEADER = "NOTKI — licencje użytych bibliotek i krojów pisma";
const LICENSE_FILE = /^(licen[cs]e|copying|notice|ofl)/i;
const SHIPPED_DEV = /^node_modules\/(@tesseract\.js-data|@fontsource(-variable)?)\//;

/** Pakiety z pustym polem licencji, sprawdzone w ich plikach (`docs/licencje-zaleznosci.md`). */
const KNOWN = { khroma: "MIT" };

const repoUrl = (repository) => {
  const raw = typeof repository === "string" ? repository : repository?.url;
  if (!raw) return "";
  const url = raw.replace(/^git\+/, "").replace(/^(git|ssh):\/\/(git@)?/, "https://").replace(/\.git$/, "");
  return /^[\w.-]+\/[\w.-]+$/.test(url) ? `https://github.com/${url}` : url.replace(/^github:/, "https://github.com/");
};

export function collectLicenses(base = root) {
  const packages = JSON.parse(readFileSync(join(base, "package-lock.json"), "utf8")).packages;
  const found = new Map();
  for (const [path, lock] of Object.entries(packages)) {
    if (!path || ((lock.dev || lock.devOptional) && !SHIPPED_DEV.test(path))) continue;
    const dir = join(base, path);
    if (!existsSync(join(dir, "package.json"))) {
      if (lock.optional) continue; // wersja dla innego systemu
      throw new Error(`licencje: brak ${path} — uruchom npm install`);
    }
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const license = lock.license ?? (typeof pkg.license === "string" ? pkg.license : pkg.license?.type) ?? KNOWN[pkg.name] ?? "zob. treść";
    const author = typeof pkg.author === "string" ? pkg.author : pkg.author?.name;
    const text = readdirSync(dir, { withFileTypes: true })
      .filter((f) => f.isFile() && LICENSE_FILE.test(f.name)).map((f) => f.name).sort()
      .map((f) => readFileSync(join(dir, f), "utf8").replace(/\r\n?/g, "\n").trim()).filter(Boolean).join("\n\n")
      || `Licencja: ${license}. Pakiet nie zawiera osobnego pliku licencji.${author ? ` Autor: ${author.replace(/\s*<[^>]*>/, "")}.` : ""}`;
    found.set(`${pkg.name}@${pkg.version}`, { name: pkg.name, version: pkg.version, license, url: repoUrl(pkg.repository) || pkg.homepage || "", text });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, "en") || a.version.localeCompare(b.version, "en"));
}

export function licensesText(list) {
  const groups = new Map();
  for (const p of list) groups.set(p.text, [...(groups.get(p.text) ?? []), p]);
  const parts = [...groups].map(([text, pkgs]) => `${pkgs.map((p) => `${p.name} ${p.version} (${p.license})${p.url ? `\n  ${p.url}` : ""}`).join("\n")}\n\n${text}`);
  return `${HEADER}\n\nAplikacja korzysta z ${list.length} pakietów. Pod adresem przy pakiecie jest jego kod źródłowy.\n\n${"=".repeat(60)}\n\n${parts.join(`\n\n${"=".repeat(60)}\n\n`)}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const list = collectLicenses();
  const text = licensesText(list);
  const out = join(root, "public", "licencje.txt");
  // Ta sama treść nie jest przepisywana — repo leży w OneDrive.
  if (!existsSync(out) || readFileSync(out, "utf8") !== text) writeFileSync(out, text);
  console.log(`licencje: ${list.length} pakietów, ${Math.round(text.length / 1024)} KB`);
}
