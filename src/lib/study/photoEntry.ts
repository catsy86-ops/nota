import { prepareImage } from "@/lib/imagePrepare";
import { imageStore } from "@/lib/imageStore";
import { addJournalEntry, setSite } from "@/lib/study/store";
import { measureSpan } from "./perf";
import { currentAuthor } from "./companyPrefs";
import { yStudy } from "./data";
import { photoSeriesTarget, splitPhotoEntry } from "./photoSeries";
import type { JournalEntry } from "./journalEntry";
import { findSiteByName, siteKey } from "./sites";
import { getStudy, siteDirectoryOf } from "./studyProjection";

export type PhotoEntryResult = "ok" | "too-big" | "failed";

/**
 * Zdjęcie z aparatu jako wpis budowy (P2.1). P1.3: kolejne zdjęcie z szybkiego przycisku w ciągu 10 minut na tej
 * samej budowie dopisuje się do poprzedniego wpisu-zdjęcia (seria, do limitu zdjęć we wpisie; `photoSeries.ts`),
 * inaczej powstaje nowy wpis. Ze `stage` albo `caption` (np. zdjęcie przed zakryciem, P2.2) zawsze nowy wpis.
 * Błędy zapisu rzuca wyjątkiem; wynik `too-big` / `failed` to odmowa, którą wywołujący pokazuje w komunikacie.
 */
export async function addPhotoEntry(
  file: File,
  siteName: string,
  extra: { stage?: string; caption?: string } = {},
): Promise<PhotoEntryResult> {
  // R4.2: czas od wybrania zdjęcia do zapisu bajtów (zmniejszanie + IndexedDB) — do raportu diagnostyki z telefonu.
  const done = measureSpan("zdjecie-zapis");
  const prepared = await prepareImage(file);
  if (!prepared) return "too-big";
  const ref = await imageStore.putBlob(prepared);
  done();
  setSite(siteName);
  if (!extra.stage && !extra.caption) {
    const s = getStudy();
    const siteId = findSiteByName(siteDirectoryOf(s), siteName)?.id ?? siteKey(siteName);
    const target = photoSeriesTarget(s.journal, siteId, currentAuthor(), Date.now());
    if (target) {
      // To samo zdjęcie drugi raz (ten sam skrót) nie dubluje klucza w serii.
      if (!target.images.includes(ref)) yStudy.updateEntry({ ...target, images: [...target.images, ref] });
      return "ok";
    }
  }
  const entry = addJournalEntry({
    kind: "ok",
    topic: null,
    text: "",
    images: [ref],
    stage: extra.stage ?? null,
    captions: extra.caption ? { [ref]: extra.caption } : undefined,
  });
  return entry ? "ok" : "failed";
}

/**
 * P1.3 „Rozdziel zdjęcia”: seria staje się osobnymi wpisami (pierwsze zdjęcie zostaje w tym wpisie). Zwraca liczbę
 * nowych wpisów i „Cofnij”, albo `null`, gdy wpisu nie da się rozdzielić.
 */
export function splitPhotoSeries(e: JournalEntry): { added: number; undo: () => void } | null {
  const r = splitPhotoEntry(e, () => crypto.randomUUID());
  if (!r) return null;
  yStudy.updateEntry(r.kept);
  for (const x of r.added) yStudy.restoreEntry(x);
  return {
    added: r.added.length,
    undo: () => {
      for (const x of r.added) yStudy.removeEntry(x.id);
      yStudy.updateEntry(e);
    },
  };
}
