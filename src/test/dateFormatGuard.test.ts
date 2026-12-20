import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Fala 2.3: daty i godziny formatuje `src/lib/dateFormat.ts` (jeden `Intl.DateTimeFormat` na format), nie `toLocale*String`
// w widokach. Nowy format dopisz do `dateFormat.ts`.

const RE = /toLocale(?:Date|Time)String\(|toLocaleString\("pl-PL", \{[^}]*\b(?:day|month|hour|weekday|dateStyle|timeStyle)\b/g;
const ROOT = process.cwd();
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("Fala 2.3 — formaty dat tylko przez dateFormat.ts", () => {
  it("żaden plik poza dateFormat.ts nie woła toLocale*String dla dat", () => {
    const over: string[] = [];
    for (const path of files(resolve(ROOT, "src"))) {
      const rel = relative(ROOT, path).split("\\").join("/");
      if (rel === "src/lib/dateFormat.ts") continue;
      const n = readFileSync(path, "utf8").match(RE)?.length ?? 0;
      if (n > 0) over.push(`${rel}: ${n}`);
    }
    expect(over).toEqual([]);
  });
});
