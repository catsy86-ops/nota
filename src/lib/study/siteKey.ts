/**
 * Klucze budów i nazw bez zależności od reszty działu Praca. Wydzielone z `sites.ts`,
 * żeby `siteHours.ts` nie musiał importować `sites.ts` (cykl w czasie działania).
 */
import type { JournalEntry } from "./journalEntry";

export const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/Ł/g, "l").toLowerCase();

/** Nazwa do porównań: bez ogonków, wielkości liter i podwójnych spacji. */
export const foldName = (s: string) => fold(s).replace(/\s+/g, " ").trim();

/** Id budowy ze starej nazwy tekstowej — to samo na każdym urządzeniu. */
export function siteKey(name: string): string {
  let h = 0x811c9dc5;
  for (const ch of foldName(name)) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `n-${h.toString(16).padStart(8, "0")}`;
}

/** Stałe id przykładowej budowy (P0.1, `demoSite.ts`) — tu, żeby filtr przypomnień nie ciągnął paczki przykładu. */
export const DEMO_SITE_ID = "przyklad-lipowa-5";

/**
 * Wpisy bez przykładowej budowy — dla przypomnień (raport dnia/tygodnia, „brak wpisu w dzienniku”, alarmy push):
 * przykład ma wpis sprzed godziny, więc inaczej tłumiłby „brak wpisu” i kazał wysłać szefowi raport z pokazu.
 */
export const withoutDemoEntries = <T extends Pick<JournalEntry, "siteId">>(journal: readonly T[]): T[] =>
  journal.filter((e) => e.siteId !== DEMO_SITE_ID);

/** Budowa wpisu; `""` = bez budowy. */
export const entrySiteId = (e: Pick<JournalEntry, "site" | "siteId">): string =>
  e.siteId || (e.site.trim() ? siteKey(e.site) : "");
