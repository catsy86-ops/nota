import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { RAW_STORAGE_BASELINE } from "./rawStorageCalls.baseline";

/**
 * Fala 2.7 planu dopracowania: bezpośrednie `localStorage.getItem/setItem/removeItem` poza rejestrem (`keys.ts`) tylko
 * maleją. Zapadka: plik może mieć najwyżej tyle wywołań, ile zapisano w `rawStorageCalls.baseline.ts`; nowy plik nie
 * może mieć żadnego (nowy klucz — `defineKey`/`jsonKey` i `readKey`/`writeKey`). Po przeniesieniu wywołań zmniejsz
 * liczbę w liście; test wywraca się też, gdy liczba na liście jest większa niż w pliku.
 */
const ROOT = join(__dirname, "..", "..", "..");
const CALL = /\blocalStorage\s*\.\s*(?:getItem|setItem|removeItem)\b/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "test" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path] : [];
  });
}

const codeOf = (text: string) =>
  text.split("\n").filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).map((l) => l.replace(/\s\/\/.*$/, "")).join("\n");

describe("bezpośrednie wywołania localStorage poza rejestrem (Fala 2.7)", () => {
  const counts = new Map<string, number>();
  for (const p of sourceFiles(join(ROOT, "src"))) {
    const rel = relative(ROOT, p).split("\\").join("/");
    if (rel === "src/lib/storage/keys.ts") continue;
    const n = codeOf(readFileSync(p, "utf8")).match(CALL)?.length ?? 0;
    if (n > 0) counts.set(rel, n);
  }

  it("żaden plik nie ma więcej wywołań niż w zapadce", () => {
    const over = [...counts].filter(([f, n]) => n > (RAW_STORAGE_BASELINE[f] ?? 0)).map(([f, n]) => `${f}: ${n} > ${RAW_STORAGE_BASELINE[f] ?? 0}`);
    expect(over).toEqual([]);
  });

  it("zapadka się zacieśnia: liczba na liście = liczba w pliku", () => {
    const stale = Object.entries(RAW_STORAGE_BASELINE).filter(([f, n]) => (counts.get(f) ?? 0) !== n).map(([f, n]) => `${f}: lista ${n}, plik ${counts.get(f) ?? 0}`);
    expect(stale).toEqual([]);
  });
});
