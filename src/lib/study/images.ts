import { isImageRef } from "@/lib/imageStore";
import { yjsStore } from "@/lib/yjsStore";
import { JOURNAL_DRAFT_KEY, STUDY_STORAGE_KEY } from "./keys";
import { legacyStudyMerged } from "./data";
import { journalRefsIn } from "./journalRefs";
import { journalEditImageRefs } from "./entrySheet";


/**
 * Klucze obrazów używanych w dzienniku z budowy: wpisy w dokumencie (te zna też
 * `yjsStore.referencedImages()`), niezapisany szkic wpisu i otwarta edycja — ich
 * zdjęcia leżą w `imageStore`, zanim wpis się zapisze — i dawny zapis z localStorage, dopóki
 * to urządzenie go nie przeniosło. Bez tej listy zdjęcia znikałyby po karencji.
 *
 * `doc` podaje kopia zapasowa: dokument bez kosza wpisów (`withoutJournalTrash`).
 *
 * Bez `store.ts`: ten moduł jest w głównej paczce (odśmiecanie, kopia
 * zapasowa), a sklep ciągnie za sobą cały materiał do nauki (`content.ts`).
 */
export function journalImageRefs(doc: Parameters<typeof journalRefsIn>[0] = yjsStore.doc): Set<string> {
  const refs = journalRefsIn(doc);
  const addFrom = (images: unknown) => {
    if (Array.isArray(images)) for (const r of images) if (typeof r === "string" && isImageRef(r)) refs.add(r);
  };
  if (!legacyStudyMerged()) {
    try {
      const raw = localStorage.getItem(STUDY_STORAGE_KEY);
      const journal: unknown = raw ? JSON.parse(raw)?.journal : null;
      if (Array.isArray(journal)) for (const e of journal) addFrom(e?.images);
    } catch {
      /* uszkodzony zapis — migracja go nie przeniesie */
    }
  }
  addFrom(journalEditImageRefs());
  try {
    const raw = localStorage.getItem(JOURNAL_DRAFT_KEY);
    const draft = raw ? JSON.parse(raw) : null;
    addFrom(draft?.images);
    // Oryginały narysowanych zdjęć szkicu (H0.1) — „Cofnij rysunek” je przywraca.
    addFrom(draft?.drawnFrom && typeof draft.drawnFrom === "object" ? Object.values(draft.drawnFrom) : null);
    // Nagrania szkicu (W9): bajty leżą w `imageStore` od chwili nagrania, a wpis jeszcze ich nie wskazuje.
    addFrom(Array.isArray(draft?.recordings) ? draft.recordings.map((r: { hash?: unknown }) => r?.hash) : null);
  } catch {
    /* uszkodzony szkic — szkic wróci pusty */
  }
  return refs;
}
