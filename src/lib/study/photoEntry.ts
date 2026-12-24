import { prepareImage } from "@/lib/imagePrepare";
import { imageStore } from "@/lib/imageStore";
import { addJournalEntry } from "@/lib/study/store";
import { measureSpan } from "@/lib/perf";
import { currentAuthor } from "./companyPrefs";
import { yStudy } from "./data";
import { photoSeriesTarget, splitPhotoEntry } from "./photoSeries";
import type { JournalEntry } from "./journalEntry";
import { entrySiteId, findSiteByName, siteKey } from "./sites";
import { getStudy, siteDirectoryOf } from "./studyProjection";

export type PhotoEntryResult = "ok" | "too-big" | "failed";

/** Id budowy o tej nazwie (bez karty — klucz z nazwy). */
export const photoSiteId = (name: string): string => findSiteByName(siteDirectoryOf(getStudy()), name)?.id ?? siteKey(name);

/**
 * Zmniejsza zdjęcie i zapisuje bajty w magazynie obrazów; zwraca klucz albo `null`, gdy nie mieści się w limicie.
 * R4.2: czas od wybrania zdjęcia do zapisu bajtów (zmniejszanie + IndexedDB) — do raportu diagnostyki z telefonu.
 */
export async function storePhoto(file: Blob): Promise<string | null> {
  const done = measureSpan("zdjecie-zapis");
  const prepared = await prepareImage(file as File);
  if (!prepared) return null;
  const ref = await imageStore.putBlob(prepared);
  done();
  return ref;
}

/**
 * Zdjęcie z aparatu jako wpis budowy (P2.1), wołane z kolejki zdjęć (`photoQueue.ts`). P1.3: kolejne zdjęcie z szybkiego
 * przycisku w ciągu 10 minut na tej samej budowie dopisuje się do poprzedniego wpisu-zdjęcia (seria, do limitu zdjęć
 * we wpisie; `photoSeries.ts`), inaczej powstaje nowy wpis. Ze `stage` albo `caption` (np. zdjęcie przed zakryciem,
 * P2.2) zawsze nowy wpis. `at` = chwila zrobienia zdjęcia, nie zapisu: zdjęcie dokończone rano po wieczornym
 * zamknięciu aplikacji zostaje przy wczorajszym dniu. Bieżącej budowy nie zmienia — kolejka ustawia ją przy stuknięciu.
 * `fault` (PR1): wpis-problem, zawsze osobny — każda usterka ma własny stan i termin.
 * `once` (ponowienie po zamknięciu aplikacji): gdy wpis tej budowy już ma ten klucz, nic nie dopisuje — wpis powstał
 * przed przerwą.
 */
export function attachPhotoEntry(
  ref: string,
  name: string,
  extra: { siteId?: string; stage?: string; caption?: string; once?: boolean; at?: number; fault?: boolean } = {},
): PhotoEntryResult {
  const at = extra.at ?? Date.now();
  const s = getStudy();
  // Id z chwili zdjęcia ma pierwszeństwo, dopóki ta budowa istnieje: nazwa mogła się w tym czasie zmienić.
  const known = extra.siteId ? siteDirectoryOf(s).find((x) => x.id === extra.siteId) : undefined;
  const siteName = known?.name ?? name;
  const siteId = known?.id ?? photoSiteId(name);
  if (extra.once && s.journal.some((e) => entrySiteId(e) === siteId && e.images.includes(ref))) return "ok";
  if (!extra.stage && !extra.caption && !extra.fault) {
    const target = photoSeriesTarget(s.journal, siteId, currentAuthor(), at);
    if (target) {
      // To samo zdjęcie drugi raz (ten sam skrót) nie dubluje klucza w serii.
      if (!target.images.includes(ref)) yStudy.updateEntry({ ...target, images: [...target.images, ref] });
      return "ok";
    }
  }
  const entry = addJournalEntry({
    kind: extra.fault ? "problem" : "ok",
    topic: null,
    text: "",
    site: siteName,
    images: [ref],
    stage: extra.stage ?? null,
    captions: extra.caption ? { [ref]: extra.caption } : undefined,
  }, at);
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
