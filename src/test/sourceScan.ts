import { readdirSync } from "node:fs";
import { join } from "node:path";

/** Pliki źródłowe `.ts`/`.tsx` pod `dir` bez testów i katalogów `test` — wspólne dla testów-strażników (`keyLiterals`, `idbNames`, `rawStorageCalls`). */
export function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "test" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path] : [];
  });
}

/** Kod bez komentarzy — opis w komentarzu nie jest użyciem. */
export const codeOf = (text: string): string =>
  text.split("\n").filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).map((l) => l.replace(/\s\/\/.*$/, "")).join("\n");
