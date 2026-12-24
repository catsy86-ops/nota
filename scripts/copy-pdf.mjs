// Kopiuje PDF.js (plany z PDF, plan końcowy P3) z node_modules do public/pdf/<wersja>/ — serwowany z własnego adresu
// i ładowany przez `import()` dopiero przy pierwszym PDF. Poza paczką Vite i poza precache (budżet), jak Mermaid i OCR.
// Build „legacy” (Chrome 125+, Safari 18+), tylko pliki zminifikowane; do tego CMapy, czcionki standardowe, WASM (JBIG2,
// OpenJPEG, QCMS) i profile ICC. Bez QuickJS (skrypty w PDF — wyłączone) i zapasowych dekoderów bez WASM.
// Plik o tej samej treści (`sameFile.mjs`) jest pomijany — repo leży w OneDrive.
// public/pdf/ jest w .gitignore — plików nie commitujemy. Uruchamiany w predev/prebuild.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { copyIfChanged, copyTree, removeOtherVersions } from "./sameFile.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkgDir = join(root, "node_modules", "pdfjs-dist");
if (!existsSync(pkgDir)) throw new Error("copy-pdf: brak node_modules/pdfjs-dist — uruchom npm install");
const version = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")).version;
const out = join(root, "public", "pdf", version);
removeOtherVersions(out);
const stats = { copied: 0, kept: 0 };
const unused = (name) => name.startsWith("quickjs-eval") || name.endsWith("_nowasm_fallback.js");

for (const file of ["pdf.min.mjs", "pdf.worker.min.mjs"]) copyIfChanged(join(pkgDir, "legacy", "build", file), join(out, file), stats);
for (const dir of ["cmaps", "standard_fonts", "wasm", "iccs"]) copyTree(join(pkgDir, dir), join(out, dir), stats, unused);
copyIfChanged(join(pkgDir, "LICENSE"), join(out, "LICENSE"), stats);
console.log(`copy-pdf: ${version} — skopiowano ${stats.copied}, aktualne ${stats.kept}`);
