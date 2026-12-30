/** Arytmetyka godzin zmiany dla `TimeStepper`. */

const DAY = 24 * 60;

const pad = (n: number) => String(n).padStart(2, "0");

/** „HH:MM” ± `delta` minut, zawijane przez północ. */
export function shiftTime(hm: string, delta: number): string {
  const [h, m] = hm.split(":").map(Number);
  const t = (((h * 60 + m + delta) % DAY) + DAY) % DAY;
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}
