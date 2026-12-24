// Kopiuje Mermaid (diagramy w notatkach, plan Notatek 5.5) z node_modules do public/mermaid/<wersja>/ — serwowany
// z własnego adresu i ładowany przez `import()` dopiero przy pierwszym bloku ```mermaid. Poza paczką Vite i poza
// precache service workera (bundlowanie dawało ok. 5 MiB dodatkowego precache), jak silnik OCR (copy-ocr.mjs).
// Plik o tej samej treści (rozmiar + SHA-256, `sameFile.mjs`) jest pomijany: repo leży w OneDrive, więc ~24 MB synchronizuje się raz na wersję.
// public/mermaid/ jest w .gitignore — plików nie commitujemy. Uruchamiany w predev/prebuild.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { copyIfChanged, copyTree, removeOtherVersions } from "./sameFile.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkgDir = join(root, "node_modules", "mermaid");
if (!existsSync(pkgDir)) throw new Error("copy-mermaid: brak node_modules/mermaid — uruchom npm install");
const version = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")).version;
const out = join(root, "public", "mermaid", version);
removeOtherVersions(out);

const stats = { copied: 0, kept: 0 };
// Wejście i jego chunki (ścieżki względne `./chunks/mermaid.esm.min/…` działają po skopiowaniu obok siebie).
copyIfChanged(join(pkgDir, "dist", "mermaid.esm.min.mjs"), join(out, "mermaid.esm.min.mjs"), stats);
copyTree(join(pkgDir, "dist", "chunks", "mermaid.esm.min"), join(out, "chunks", "mermaid.esm.min"), stats, (name) => name.endsWith(".map"));
console.log(`copy-mermaid: ${version} — skopiowano ${stats.copied}, aktualne ${stats.kept}`);
