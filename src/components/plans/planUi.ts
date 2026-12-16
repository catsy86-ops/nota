/**
 * Wspólne klasy paneli edytora planów (plan końcowy, P1). Wcześniej każdy panel miał własną kopię, a nagłówek sekcji był
 * 12 px szary — mniejszy od tekstu pod nim. Nagłówek bierze rolę `title-card` (`docs/typografia.md`).
 */
export const planSection = "space-y-2 border-b border-border/60 px-3 py-3 last:border-b-0";
export const planHeading = "title-card";
/** Pole tekstowe i lista wyboru w panelu — wysokość jak `Input` (44 px na dotyku). */
export const planField = "h-10 w-full rounded-field border border-border bg-background px-3 text-base text-foreground outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm";
/** Ułamek 0–1 jako procent („pewność 85%”, tolerancja koloru). */
export const pct = (v: number) => `${Math.round(v * 100)}%`;
