import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SKINS, SKIN_SCHEME, type Skin } from "@/lib/skins";

// Kontrakt tokenów skórek (plan motywów 2026-10-27, 0.2). Skórka, która nie zdefiniuje tokenu,
// cicho bierze wartość Zeszytu (`:root` / `.dark` w index.css) — np. jasny kolor notatki na granacie.
// Test wymaga pełnego kompletu w każdej skórce i pilnuje, żeby selektory nie wskazywały
// nieistniejącej skórki (tak przez tydzień nie działały cieńsze ikony Matrycy: `data-skin="matryca"`).

const STYLES = resolve(process.cwd(), "src");

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith(".css") ? [path] : [];
  });
}

const CSS = cssFiles(STYLES).map((path) => ({ path, text: readFileSync(path, "utf8") }));

/** Tokeny kolorów i głębi — każda skórka (i oba schematy Zeszytu) definiuje je sama. */
const SKIN_TOKENS = [
  "--background", "--foreground", "--card", "--card-foreground", "--popover", "--popover-foreground",
  "--primary", "--primary-foreground", "--ink-mix", "--secondary", "--secondary-foreground",
  "--muted", "--muted-foreground", "--accent", "--accent-foreground",
  "--destructive", "--destructive-foreground", "--border", "--input", "--ring",
  "--grid", "--margin",
  "--note-default", "--note-coral", "--note-peach", "--note-sand", "--note-mint",
  "--note-sage", "--note-sky", "--note-lavender", "--note-rose",
  "--glow-primary",
] as const;

/** W1.2: głębia — barwa cienia (formuła w `index.css`) albo komplet własnych cieni (podpis stylu). */
const ELEVATION = ["--elevation-1", "--elevation-2", "--elevation-3", "--elevation-up"] as const;
function missing(defined: Set<string>): string[] {
  const out: string[] = SKIN_TOKENS.filter((t) => !defined.has(t));
  if (!defined.has("--shadow-tint")) out.push(...ELEVATION.filter((t) => !defined.has(t)));
  return out;
}

/** Sygnatura ruchu (plan rozbudowy 1b) — każda skórka, łącznie z Zeszytem. */
const MOTION_TOKENS = ["--sig-ease", "--sig-dur"] as const;

/** Nazwy tokenów zdefiniowanych w blokach o dokładnie tym selektorze (bez potomków). */
function tokensOf(selector: RegExp): Set<string> {
  const found = new Set<string>();
  for (const { text } of CSS) {
    const re = new RegExp(`(?:^|[\\n,}])\\s*${selector.source}\\s*\\{([^{}]*)\\}`, "g");
    for (const block of text.matchAll(re)) {
      for (const t of block[1].matchAll(/(--[\w-]+)\s*:/g)) found.add(t[1]);
    }
  }
  return found;
}

const escape = (s: string) => s.replace(/[[\]"().]/g, (c) => `\\${c}`);
const skinSelector = (skin: string) => new RegExp(escape(`html[data-skin="${skin}"]`));
/** Drugi schemat stylu (plan motywów 4.1): jasny wariant ciemnego stylu albo odwrotnie. */
const altSelector = (skin: Skin) =>
  new RegExp(escape(`html[data-skin="${skin}"]${SKIN_SCHEME[skin] === "dark" ? ":not(.dark)" : ".dark"}`));

describe("kontrakt tokenów skórek", () => {
  for (const skin of SKINS) {
    it(`${skin}: komplet tokenów`, () => {
      const own = tokensOf(skinSelector(skin));
      const sets =
        SKIN_SCHEME[skin] === null
          ? [new Set([...own, ...tokensOf(/:root/)]), new Set([...own, ...tokensOf(/\.dark/)])]
          : [own];
      for (const defined of sets) {
        expect(missing(defined), "brakujące tokeny").toEqual([]);
      }
      expect(MOTION_TOKENS.filter((t) => !own.has(t)), "brakująca sygnatura ruchu").toEqual([]);
      // Faza 1b (2026-11-30): własne przejście między działami — Zeszyt ma wspólne z `motion.css`.
      if (skin !== "zeszyt") expect(own.has("--vt-in"), "brak własnego przejścia (--vt-in, motion-per-skin.css)").toBe(true);
    });
    if (skin !== "zeszyt") {
      it(`${skin}: drugi schemat ma pełny komplet tokenów`, () => {
        const alt = tokensOf(altSelector(skin));
        expect(missing(alt), "brakujące tokeny drugiego schematu").toEqual([]);
      });
    }
  }

  // Plan 15 stylów (2026-12-01), D3/D6/D9: każdy styl ma własny wzór tła, gradient marki („+”) i miniaturę w galerii.
  // Zeszyt bierze kratkę i markę z `utilities.css`/`:root`; Odblask jest celowo gładki (do słońca, bez ozdób).
  const ALL_CSS = CSS.map((c) => c.text.replace(/\/\*[\s\S]*?\*\//g, "")).join("\n");
  for (const skin of SKINS) {
    if (skin === "zeszyt") continue;
    it(`${skin}: wzór tła, gradient marki i miniatura galerii`, () => {
      const sel = escape(`html[data-skin="${skin}"]`);
      if (skin !== "odblask") {
        expect(ALL_CSS, "brak wzoru tła (.paper-grid::before z background-image)").toMatch(
          new RegExp(`${sel}[^{]*\\.paper-grid::before\\s*\\{[^}]*background(-image)?:`),
        );
      }
      expect(ALL_CSS, "brak gradientu marki (--brand-from)").toMatch(new RegExp(`${sel}[^{]*\\{[^}]*--brand-from:`));
      expect(ALL_CSS, "brak miniatury galerii").toMatch(new RegExp(escape(`.skin-thumb[data-thumb="${skin}"]`)));
    });
  }

  // Dwie `@keyframes` o tej samej nazwie: wygrywa późniejsza i cicho psuje pierwszą animację
  // (tak fala zapisu Zorzy była niewidoczna, bo przejęła ją animacja wejścia gwiazd).
  it("nazwy `@keyframes` są unikalne w całym CSS", () => {
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const { path, text } of CSS) {
      for (const m of text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/@keyframes\s+([\w-]+)/g)) {
        if (seen.has(m[1])) dupes.push(`${m[1]} (${seen.get(m[1])} i ${path})`);
        else seen.set(m[1], path);
      }
    }
    expect(dupes).toEqual([]);
  });

  it("selektory `data-skin` wskazują tylko istniejące skórki", () => {
    const unknown = new Set<string>();
    for (const { path, text } of CSS) {
      for (const m of text.matchAll(/data-skin=["']?([\w-]+)/g)) {
        if (!(SKINS as readonly string[]).includes(m[1])) unknown.add(`${m[1]} (${path})`);
      }
    }
    expect([...unknown]).toEqual([]);
  });
});
