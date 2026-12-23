/** Limity przekaźnika bez samego przekaźnika — Ustawienia (rozmiar dokumentu, DA1) nie ciągną jego kodu. */

/** Limit wpisu serwera (`relay-server/core.js` `MAX_ENTRY_CHARS`, ~16 MB po odkodowaniu). */
export const MAX_ENTRY_CHARS = 22_400_000;
/** U2.5: surowe bajty, które po zaszyfrowaniu (IV 12 B + znacznik 16 B) i base64url zmieszczą się w `MAX_ENTRY_CHARS`. */
export const MAX_ENTRY_RAW_BYTES = Math.floor(MAX_ENTRY_CHARS / 4) * 3 - 64;
