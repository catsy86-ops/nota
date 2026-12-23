import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { oklchToRgb, parseOklch, type Oklch } from "@/lib/oklch";
import type { Skin } from "@/lib/skinList";
import { ACCENT_META } from "./accentMeta";

// 4.8 planu dopracowania: próbki odcieni w Ustawieniach są przepisane z `accents.css` — zmiana odcienia w CSS bez zmiany
// próbki pokazywałaby w Ustawieniach inny kolor niż po wyborze.
const css = readFileSync(resolve(process.cwd(), "src/styles/accents.css"), "utf8");

type Scheme = ":not(.dark)" | ".dark";

function primaryOf(skin: Skin, n: number, scheme: Scheme): Oklch | null {
  const block = [...css.matchAll(/html\[data-skin="([a-z]+)"\](:not\(\.dark\)|\.dark)\[data-accent="(\d)"\]\s*\{([^}]*)\}/g)]
    .find((m) => m[1] === skin && m[2] === scheme && Number(m[3]) === n);
  const value = block && /--primary:\s*([^;]+);/.exec(block[4])?.[1];
  return value ? parseOklch(value) : null;
}

const hexToRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Największa różnica kanału (0–255) między próbkami stylu a `--primary` w danym schemacie. */
function worstDiff(skin: Skin, scheme: Scheme): number {
  return Math.max(...ACCENT_META[skin].slice(1).map(({ swatch }, i) => {
    const color = primaryOf(skin, i + 1, scheme);
    if (!color) return Infinity;
    const want = oklchToRgb(color).map((c) => Math.round(c * 255));
    return Math.max(...hexToRgb(swatch).map((c, k) => Math.abs(c - want[k])));
  }));
}

describe("próbki akcentów zgodne z accents.css", () => {
  // Cały styl bierze próbki z jednego schematu — pomieszane jasne i ciemne odcienie nie dałyby się porównać w wyborze.
  it.each(Object.keys(ACCENT_META) as Skin[])("%s", (skin) => {
    expect(Math.min(worstDiff(skin, ":not(.dark)"), worstDiff(skin, ".dark"))).toBeLessThanOrEqual(1);
  });

  it("CSS nie ma akcentu bez nazwy i próbki", () => {
    const extra = [...css.matchAll(/data-skin="([a-z]+)"\][^[{]*\[data-accent="(\d)"\]/g)]
      .filter((m) => !(ACCENT_META as Record<string, unknown[]>)[m[1]]?.[Number(m[2])]).map((m) => `${m[1]} ${m[2]}`);
    expect(extra).toEqual([]);
  });
});
