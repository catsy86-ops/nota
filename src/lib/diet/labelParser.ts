import { DIET_KCAL_MAX, DIET_PROTEIN_MAX } from "./model";

/** Wartości odczytane z tabeli odżywczej (C4.5) — zawsze do poprawienia przez użytkownika. Zwykle „na 100 g”. */
export interface LabelValues {
  kcal?: number;
  protein?: number;
}

const NUM = String.raw`(?<![\d.,])(\d{1,4}(?:[.,]\d{1,2})?)(?![\d])`;

/** OCR myli litery z cyframi w liczbach: `O`→0, `l`/`I`→1, `S`→5 — tylko tuż obok cyfry albo przecinka. */
function fixDigits(line: string): string {
  return line.replace(/(?<=\d|[.,])[Oo](?=\d|\b)/g, "0").replace(/(?<=\d)[lI](?=\d|\b)/g, "1").replace(/(?<=\d)S(?=\d)/g, "5");
}

function toNumber(s: string): number {
  return Number(s.replace(",", "."));
}

/**
 * Szuka kalorii i białka w liniach OCR. Kalorie: liczba przed „kcal”; bez niej — kJ ÷ 4,184. Białko: liczba po
 * słowie „białko”/„protein” (nie „białko roślinne” w składzie — bierzemy pierwszą linię z jednostką g).
 * Wartości spoza zakresu modelu diety są odrzucane, a nie przycinane.
 */
export function parseNutritionLabel(lines: readonly string[]): LabelValues {
  const out: LabelValues = {};
  const fixed = lines.map((l) => fixDigits(l.replace(/\s+/g, " ").trim()));
  const kcalRe = new RegExp(String.raw`${NUM}\s*kcal`, "i");
  const kjRe = new RegExp(String.raw`${NUM}\s*kj`, "i");
  // Układ „jednostka przed liczbą” („kJ 1046 kcal 250”): ogólne „liczba przed kcal” wzięłoby 1046 (przegląd 2026-11-30).
  const unitFirstRe = new RegExp(String.raw`kj\s*${NUM}\s*[/|]?\s*kcal\s*${NUM}`, "i");
  const proteinRe = new RegExp(String.raw`(?:bia[łl]ko|protein\w*)\D{0,12}?${NUM}\s*g`, "i");
  let kj: number | undefined;
  for (const line of fixed) {
    if (out.kcal === undefined) {
      const k = unitFirstRe.exec(line)?.slice(1) ?? kcalRe.exec(line);
      if (k) { const v = Math.round(toNumber(k[1])); if (v >= 0 && v <= DIET_KCAL_MAX) out.kcal = v; }
    }
    if (kj === undefined) {
      const k = kjRe.exec(line);
      if (k) kj = toNumber(k[1]);
    }
    if (out.protein === undefined) {
      const p = proteinRe.exec(line);
      if (p) { const v = Math.round(toNumber(p[1]) * 10) / 10; if (v >= 0 && v <= DIET_PROTEIN_MAX) out.protein = v; }
    }
  }
  if (out.kcal === undefined && kj !== undefined) {
    const v = Math.round(kj / 4.184);
    if (v >= 0 && v <= DIET_KCAL_MAX) out.kcal = v;
  }
  return out;
}
