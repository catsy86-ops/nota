/**
 * Paleta AutoCAD Color Index (1–255) jako liczby `0xRRGGBB` — nie `#hex` (`hexColors.test.ts` liczy napisy `#…`).
 * 1–9 i 250–255 jak w AutoCAD; 10–249 to 24 odcienie co 15° po 10 wariantów (jasność i nasycenie) — przybliżenie
 * standardowej palety, wystarczające do rozróżnienia warstw.
 */
const FIXED: Record<number, number> = {
  1: 0xff0000, 2: 0xffff00, 3: 0x00ff00, 4: 0x00ffff, 5: 0x0000ff, 6: 0xff00ff, 7: 0xffffff, 8: 0x808080, 9: 0xc0c0c0,
  250: 0x333333, 251: 0x505050, 252: 0x696969, 253: 0x828282, 254: 0xbebebe, 255: 0xffffff,
};
const VALUE = [1, 1, 0.8, 0.8, 0.6, 0.6, 0.5, 0.5, 0.3, 0.3];

function hsv(h: number, s: number, v: number): number {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return (f(5) << 16) | (f(3) << 8) | f(1);
}

export function aciColor(index: number): number {
  const i = Math.abs(Math.trunc(index));
  if (FIXED[i] !== undefined) return FIXED[i];
  if (i >= 10 && i <= 249) {
    const v = (i - 10) % 10;
    return hsv(Math.floor((i - 10) / 10) * 15, v % 2 ? 0.5 : 1, VALUE[v]);
  }
  return 0xffffff;
}

/** Kolor do rysowania na białym papierze: biały i bardzo jasne kolory (ACI 7 „biały/czarny”) stają się ciemne. */
export function inkOnPaper(rgb: number): number {
  const r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 200 ? 0x202020 : rgb;
}

export const rgbCss = (rgb: number): string => `rgb(${(rgb >> 16) & 255} ${(rgb >> 8) & 255} ${rgb & 255})`;
