import type { PlanSource } from "./model";

/**
 * Rozdzielczość eksportu arkusza (Fala 0.2, obietnica P5): ile pikseli wyniku na piksel obrazu analizy (`s`). PDF — w DPI
 * arkusza (strona ma wymiar w punktach), raster i DXF — względem podkładu i oryginału. Czysta logika, bez płótna.
 */

/** Najwięcej pikseli wyniku: arkusz A3 w 300 DPI (17,4 MP) się mieści; większy dostaje mniejszą rozdzielczość. */
export const EXPORT_MAX_PIXELS = 24_000_000;
/** Najdłuższy bok płótna, który przeglądarki rysują niezawodnie. */
export const EXPORT_MAX_SIDE = 16_384;
const PDF_DPI = [150, 300, 600] as const;

export interface ExportResolution {
  id: string;
  label: string;
  /** Piksele wyniku na piksel obrazu (po przycięciu do limitu). */
  s: number;
  w: number;
  h: number;
  /** Zmniejszone do `EXPORT_MAX_PIXELS` / `EXPORT_MAX_SIDE` — wtedy etykieta „Maks.”, nie obiecana wartość. */
  capped: boolean;
  /** Rzeczywiste DPI arkusza (tylko PDF). */
  dpi?: number;
}

function fit(id: string, label: string, s: number, image: { w: number; h: number }, pageW?: number): ExportResolution {
  const f = Math.min(1, Math.sqrt(EXPORT_MAX_PIXELS / (image.w * s * image.h * s)), EXPORT_MAX_SIDE / (Math.max(image.w, image.h) * s));
  const k = s * f;
  const capped = f < 1;
  return {
    id, label: capped && id !== "base" ? "Maks." : label, s: k,
    w: Math.max(1, Math.round(image.w * k)), h: Math.max(1, Math.round(image.h * k)), capped,
    ...(pageW ? { dpi: Math.round((k * image.w * 72) / pageW) } : {}),
  };
}

/**
 * Opcje dla analizy: zawsze „Podkład” (jak dotąd — rozdzielczość podkładu, `baseRes` pikseli podkładu na piksel obrazu).
 * Z ostrym źródłem (`sharp`): PDF — 150/300/600 DPI arkusza; DXF — „Pełna” (piksel obrazu) i „2×”; raster z kopią roboczą
 * — „Oryginał”. Opcja ponad limit pamięci dostaje etykietę „Maks.” (największa, która się mieści); kolejne, które po
 * przycięciu wychodzą (prawie) takie same jak poprzednia, są pomijane.
 */
export function exportResolutions(image: { w: number; h: number }, baseRes: number, source: PlanSource | null, sharp: boolean): ExportResolution[] {
  const pageW = source?.kind === "pdf" ? source.pageW : undefined;
  const out = [fit("base", "Podkład", baseRes, image, pageW)];
  const more: [string, string, number][] = [];
  if (sharp && source?.kind === "pdf") for (const dpi of PDF_DPI) more.push([`dpi${dpi}`, `${dpi} DPI`, (dpi / 72) * (source.pageW / image.w)]);
  else if (sharp && source?.kind === "dxf") more.push(["full", "Pełna", 1], ["x2", "2×", 2]);
  else if (sharp && baseRes < 0.98) more.push(["orig", "Oryginał", 1]);
  for (const [id, label, s] of more) {
    const r = fit(id, label, s, image, pageW);
    if (Math.abs(r.s - out[out.length - 1].s) > out[out.length - 1].s * 0.02) out.push(r);
  }
  return out;
}

/**
 * Domyślna opcja: 300 DPI dla PDF, chyba że to mniej niż podkład (mały arkusz zaimportowany gęściej) — wtedy podkład;
 * inaczej najostrzejsza bez przycięcia, a gdy każda jest przycięta — podkład. Pusta lista — `undefined`.
 */
export function defaultResolution(options: readonly ExportResolution[]): ExportResolution | undefined {
  const base = options.find((o) => o.id === "base");
  const dpi300 = options.find((o) => o.id === "dpi300");
  if (dpi300) return base && dpi300.s < base.s * 0.98 ? base : dpi300;
  return [...options].reverse().find((o) => !o.capped) ?? options[0];
}
