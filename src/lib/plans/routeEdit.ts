/**
 * Edycja punktów trasy (plan końcowy P4, z raportu końcowego Analizatora): wstawienie punktu w połowie odcinka obok
 * wybranego i usunięcie punktu w środku. Trasa zostaje co najmniej dwupunktowa. Czyste funkcje na `[x0, y0, …]`.
 */
const round = (v: number) => Math.round(v * 10) / 10;

/** Nowy punkt w połowie odcinka za punktem `i` (przy ostatnim — przed nim); zwraca punkty i indeks nowego punktu. */
export function insertPoint(pts: readonly number[], i: number): { pts: number[]; index: number } {
  const n = pts.length / 2;
  if (n < 2 || i < 0 || i >= n) return { pts: [...pts], index: i };
  const a = i === n - 1 ? i - 1 : i;
  const mx = round((pts[a * 2] + pts[a * 2 + 2]) / 2), my = round((pts[a * 2 + 1] + pts[a * 2 + 3]) / 2);
  const out = [...pts];
  out.splice(a * 2 + 2, 0, mx, my);
  return { pts: out, index: a + 1 };
}

/** Usuwa punkt `i`; trasa dwupunktowa zostaje bez zmian. */
export function deletePoint(pts: readonly number[], i: number): number[] {
  const n = pts.length / 2;
  if (n <= 2 || i < 0 || i >= n) return [...pts];
  const out = [...pts];
  out.splice(i * 2, 2);
  return out;
}
