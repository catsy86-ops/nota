import { JOURNAL_MAX_IMAGES, type JournalEntry } from "./journalEntry";
import { entrySiteId } from "./siteKey";

/**
 * P1.3 Serie zdjęć: zdjęcia z szybkiego przycisku zrobione w ciągu 10 minut na tej samej budowie łączą się w jeden
 * wpis (do limitu zdjęć we wpisie), a „Rozdziel zdjęcia” robi z serii osobne wpisy. Czyste funkcje; zapis
 * w `photoEntry.ts` (dopisanie) i `JournalItemMenu.tsx` (rozdzielenie).
 */

export const PHOTO_SERIES_MS = 10 * 60 * 1000;

/** Wpis „samo zdjęcie”: bez tekstu, etapu, punktu, próby, materiału i nagrań — tylko taki przyjmuje kolejne zdjęcia. */
export function isPhotoOnly(e: JournalEntry): boolean {
  return e.kind === "ok" && e.text.trim() === "" && e.images.length > 0 && !e.stage && !e.point && !e.test
    && !(e.fittings?.length) && !(e.pipes?.length) && !(e.recordings?.length) && !(e.captions && Object.keys(e.captions).length);
}

/** Wpis serii, do którego dopisać zdjęcie, albo `null` (nowy wpis). Ten sam autor, budowa i najwyżej 10 min od założenia
 * wpisu (`added`, pierwsze zdjęcie) — seria trwa do 10 min, nie przedłuża się kolejnymi zdjęciami. */
export function photoSeriesTarget(journal: readonly JournalEntry[], siteId: string, by: string | undefined, now: number): JournalEntry | null {
  let last: JournalEntry | null = null;
  for (const e of journal) {
    if (entrySiteId(e) !== siteId) continue;
    if (!last || (e.added ?? e.at) > (last.added ?? last.at)) last = e;
  }
  if (!last || !isPhotoOnly(last) || last.images.length >= JOURNAL_MAX_IMAGES) return null;
  if ((last.by ?? "") !== (by ?? "")) return null;
  const t = last.added ?? last.at;
  return now >= t && now - t <= PHOTO_SERIES_MS ? last : null;
}

/**
 * Rozdziela wpis z kilkoma zdjęciami: pierwszy zostaje z pierwszym zdjęciem, każde następne to nowy wpis (`newId`).
 * Tylko czysta seria zdjęć (`isPhotoOnly`) — kopiowanie kształtek, próby czy problemu do każdego wpisu liczyłoby je kilka razy.
 */
export function splitPhotoEntry(e: JournalEntry, newId: () => string): { kept: JournalEntry; added: JournalEntry[] } | null {
  if (e.images.length < 2 || !isPhotoOnly(e)) return null;
  const [first, ...rest] = e.images;
  const kept: JournalEntry = { ...e, images: [first] };
  // Kolejne zdjęcia o milisekundę później — kolejność na osi zostaje taka jak w serii.
  const added = rest.map((ref, i): JournalEntry => ({ ...e, id: newId(), images: [ref], at: e.at + i + 1, ...(e.added !== undefined ? { added: e.added + i + 1 } : {}) }));
  return { kept, added };
}
