import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseOklch } from "@/lib/oklch";
import { SKINS } from "@/lib/skins";

// Plan 15 stylów, 7.4: kreator własnego motywu (`customTheme.ts`) czyta tokeny stylu jako OKLCH. Token zapisany
// inaczej (HEX, `rgb()`) generator by pominął i suwak nic by nie zmienił — więc każdy styl, w obu schematach,
// trzyma tokeny, które kreator zmienia albo sprawdza, w `oklch()`.

const TOKENS = ["--background", "--card", "--primary", "--foreground", "--muted-foreground", "--primary-foreground"];
const SKIP = new Set(["zeszyt"]); // Zeszyt ma tokeny w `index.css` (`:root` i `.dark`).

describe("kreator motywu: tokeny OKLCH w każdym stylu (7.4)", () => {
  for (const skin of SKINS.filter((s) => !SKIP.has(s))) {
    it(skin, () => {
      const css = readFileSync(resolve(process.cwd(), `src/styles/skins/${skin}.css`), "utf8");
      for (const token of TOKENS) {
        const values = [...css.matchAll(new RegExp(String.raw`${token}:\s*([^;]+);`, "g"))].map((m) => m[1].trim());
        expect(values.length, `${skin} ${token}`).toBeGreaterThan(0);
        for (const v of values) expect(parseOklch(v), `${skin} ${token}: ${v}`).not.toBeNull();
      }
    });
  }
});
