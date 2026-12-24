// S5.5: wspólne porównanie i kopiowanie plików dla copy-ocr, copy-mermaid i copy-pdf. Sam rozmiar przepuszczał podmieniony plik tej samej
// długości; teraz rozmiar, a przy zgodności SHA-256. Zgodny plik dalej nie jest przepisywany (OneDrive go nie synchronizuje).
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

export const sha256File = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

export function sameFile(src, dst) {
  if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) return false;
  return sha256File(dst) === sha256File(src);
}

/** Kopia pliku, gdy treść się różni; liczniki w `stats` (`copied`, `kept`). */
export function copyIfChanged(src, dst, stats) {
  if (!existsSync(src)) throw new Error(`brak ${src}`);
  mkdirSync(dirname(dst), { recursive: true });
  if (sameFile(src, dst)) { stats.kept++; return; }
  copyFileSync(src, dst);
  stats.copied++;
}

/** Usuwa poprzednie wersje silnika obok bieżącej — inaczej stara, dziurawa wersja jechałaby dalej w `dist` i w APK. */
export function removeOtherVersions(outDir) {
  const parent = dirname(outDir);
  if (!existsSync(parent)) return;
  for (const entry of readdirSync(parent, { withFileTypes: true })) {
    if (entry.isDirectory() && /^\d+\.\d+\.\d+/.test(entry.name) && join(parent, entry.name) !== outDir) rmSync(join(parent, entry.name), { recursive: true, force: true });
  }
}

/** Kopia drzewa katalogów przez `copyIfChanged`; `skip(nazwa)` pomija pliki (np. niepotrzebne warianty). */
export function copyTree(srcDir, dstDir, stats, skip = () => false) {
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const src = join(srcDir, entry.name);
    const dst = join(dstDir, entry.name);
    if (entry.isDirectory()) copyTree(src, dst, stats, skip);
    else if (!skip(entry.name)) copyIfChanged(src, dst, stats);
  }
}
