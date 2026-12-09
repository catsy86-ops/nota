/**
 * Wspólne formaty dat (P2.1 planu Pracy 2026-12-08) — dawniej ten sam „dd.mm.rrrr” był napisany
 * w każdym pliku osobno. Czas lokalny urządzenia, cyfry z zerem wiodącym jak w dokumentach papierowych.
 */
const two = (n: number) => String(n).padStart(2, "0");

/** „09.12.2026” — data w protokołach, rozliczeniach, PDF-ach i podpisach zdjęć. */
export const dateDmy = (at: number | Date): string => {
  const d = new Date(at);
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;
};

/** „09.12” — krótka data przy etapach, brakach i w tabelach raportu. */
export const dateDm = (at: number | Date): string => {
  const d = new Date(at);
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}`;
};

/** Klucz dnia „2026-12-09” → „09.12.2026”. */
export const dayKeyDmy = (key: string): string => key.split("-").reverse().join(".");
