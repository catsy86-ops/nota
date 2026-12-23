/** Pola liczb w Diecie (posiłek, cele, ulubione). */

/** Liczba z pola: pusta = brak wartości; poza zakresem lub nie-liczba = `null` (pole pokazuje błąd). */
export function parseAmountField(text: string, max: number, decimals = 0): number | undefined | null {
  const t = text.trim();
  if (!t) return undefined;
  const n = Number(t.replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

/** Wartość do pola, z przecinkiem. */
export const amountText = (n: number | undefined) => (n === undefined ? "" : String(n).replace(".", ","));
