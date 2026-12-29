import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readAppCss } from "@/test/appCss";
import { oklchToRgb, parseOklch, type Oklch } from "@/test/oklch";
import { readSkinCss } from "@/test/skinCss";
import { SKIN_SCHEME, type Skin } from "@/lib/skins";

// Głębia w ciemnych motywach (`styles/app/surfaces.css`): okna i menu jaśniejsze od tego, co pod nimi, a tekst nadal czytelny.
const css = readFileSync(resolve("src/styles/app/surfaces.css"), "utf8");
const app = readAppCss();
const skins = readSkinCss();
const STYLES: Skin[] = ["zeszyt", "hydraulika", "plan", "neon"];

const block = (src: string, sel: string) => { const i = src.indexOf(`${sel} {`); if (i < 0) throw new Error(sel); return src.slice(i, src.indexOf("}", i)); };
const tokens = (text: string) => Object.fromEntries([...text.matchAll(/--([\w-]+):\s*(oklch\([^)]*\));/g)].map((m) => [m[1], parseOklch(m[2])!]));
function dark(skin: Skin): Record<string, Oklch> {
  const base = tokens(block(app, ".dark"));
  if (skin === "zeszyt") return base;
  const own = { ...base, ...tokens(block(skins, `html[data-skin="${skin}"]`)) };
  return SKIN_SCHEME[skin] === "dark" ? own : { ...own, ...tokens(block(skins, `html[data-skin="${skin}"].dark`)) };
}
const lum = (c: Oklch) => { const [r, g, b] = oklchToRgb(c).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: Oklch, b: Oklch) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** `color-mix(in oklab, kolor N%, white)`. */
function raised(t: Record<string, Oklch>, name: string): Oklch {
  const n = Number(new RegExp(`--raised-${name}: color-mix\\(in oklab, var\\(--${name}\\) ([\\d.]+)%, white\\)`).exec(css)?.[1]) / 100;
  expect(n).toBeGreaterThanOrEqual(0.9);
  const [l, c, h] = t[name];
  return [l * n + (1 - n), c * n, h];
}

describe.each(STYLES)("głębia w ciemnym motywie — %s", (skin) => {
  const t = dark(skin);
  const bg = raised(t, "background"), card = raised(t, "card"), muted = raised(t, "muted");

  it("okno jest jaśniejsze od strony, a menu od karty", () => {
    expect(css).toContain(`[data-skin="${skin}"]`);
    expect(lum(bg)).toBeGreaterThan(lum(t.background));
    expect(lum(card)).toBeGreaterThan(lum(t.card));
    expect(lum(card)).toBeGreaterThan(lum(bg));
    expect(lum(muted)).toBeGreaterThan(lum(card));
  });

  it("tekst ma co najmniej 4,5:1, a krawędź pola 3:1", () => {
    for (const [name, s] of [["okno", bg], ["karta w oknie", card], ["pole wyciszone", muted]] as const) {
      for (const [ink, color] of [["foreground", t.foreground], ["muted-foreground", t["muted-foreground"]], ["destructive-ink", raised(t, "destructive-ink")]] as const) expect(contrast(color, s), `${ink} na: ${name}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const s of [bg, card]) expect(contrast(t.input, s)).toBeGreaterThanOrEqual(3);
  });
});
