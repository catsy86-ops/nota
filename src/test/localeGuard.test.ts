import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { codeOf, sourceFiles } from "./sourceScan";

// Krok 57 planu języków: w przeniesionych plikach daty formatuje `lib/dateFormat.ts`, liczby i kolejność `lib/locale.ts`,
// a `date-fns` bierze język z `lib/dateFnsLocale.ts`. Po przeniesieniu następnego działu dopisz go do `MOVED`.

const MOVED = ["src/components/settings", "src/components/ui"];

/** Tu język albo zapis jest celowo na stałe. */
const ALLOWED: Record<string, string[]> = {
  "src/lib/locale.ts": ["Intl"], // sam moduł
  "src/lib/dateFnsLocale.ts": ["date-fns/locale", "format z date-fns"], // sam moduł
  "src/lib/csv.ts": ["przecinek na sztywno"], // plik pod polski Excel, nie tekst na ekranie
  "src/lib/exportZip.ts": ["format z date-fns"], // rrrr-MM-dd w pliku, bez języka
  "src/lib/yjsFileSync.ts": ["format z date-fns"], // nazwa pliku, bez języka
};

const RULES: [string, RegExp][] = [
  ["toLocale*", /\.toLocale[A-Z]\w*\s*\(/],
  ["Intl", /\bIntl\.\w+\s*\(/],
  ["date-fns/locale", /["']date-fns\/locale/],
  ["format z date-fns", /import\s*\{[^}]*\b(?:format|formatDistance\w*|formatRelative|intlFormat\w*)\b[^}]*\}\s*from\s*["']date-fns["']/],
  ["localeCompare z językiem", /\.localeCompare\([^;\n]*,\s*["'][a-z]{2}\b/],
  ["przecinek na sztywno", /\.replace\(\s*["']\.["']\s*,\s*["'],["']\s*\)/],
];

const broken = (code: string): string[] => RULES.filter(([, re]) => re.test(codeOf(code))).map(([name]) => name);

const ROOT = process.cwd();
const rel = (path: string) => relative(ROOT, path).split("\\").join("/");
/** `src/lib` bez podkatalogów: te należą do działów i przechodzą razem z nimi. */
const lib = readdirSync(resolve(ROOT, "src/lib"), { withFileTypes: true })
  .filter((e) => e.isFile() && /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name))
  .map((e) => join(ROOT, "src/lib", e.name));
const files = [...lib, ...MOVED.flatMap((dir) => sourceFiles(resolve(ROOT, dir)))];

describe("krok 57 — język tylko przez wspólny moduł", () => {
  it("przeniesione pliki nie formatują same", () => {
    expect(files.length).toBeGreaterThan(300);
    const over = files.flatMap((path) => broken(readFileSync(path, "utf8"))
      .filter((rule) => !ALLOWED[rel(path)]?.includes(rule))
      .map((rule) => `${rel(path)}: ${rule}`));
    expect(over).toEqual([]);
  });

  it("wyjątki są nadal potrzebne", () => {
    for (const [path, rules] of Object.entries(ALLOWED)) expect(broken(readFileSync(resolve(ROOT, path), "utf8"))).toEqual(rules);
  });

  it.each([
    ['d.toLocaleDateString("pl-PL")', "toLocale*"],
    ['new Intl.NumberFormat("pl-PL")', "Intl"],
    ['import { pl } from "date-fns/locale";', "date-fns/locale"],
    ['import { addDays, format } from "date-fns";', "format z date-fns"],
    ['a.localeCompare(b, "pl")', "localeCompare z językiem"],
    ['String(n).replace(".", ",")', "przecinek na sztywno"],
  ])("wykrywa %s", (code, rule) => expect(broken(code)).toEqual([rule]));

  it("przepuszcza klucze dni, typy Intl i arytmetykę dat", () => {
    expect(broken('a.day.localeCompare(b.day); let o: Intl.CollatorOptions; import { addDays } from "date-fns";')).toEqual([]);
  });
});
