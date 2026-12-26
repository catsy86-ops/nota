import { useState } from "react";
import { toast } from "sonner";
import { haptic } from "@/lib/haptics";
import { imageStore } from "@/lib/imageStore";
import { prepareImage } from "@/lib/imagePrepare";
import { pluralPl } from "@/lib/plural";
import { requestPersistentStorage } from "@/lib/storagePersistence";
import { measureSpan } from "@/lib/perf";
import { JOURNAL_MAX_IMAGES } from "@/lib/study/store";
import { guardPhoto, resumePhotoQueue } from "@/lib/study/photoQueue";
import { photoSiteId, placePhoto, type PhotoTarget } from "@/lib/study/photoEntry";
import { draftSiteName, getJournalDraft } from "@/lib/study/draft";
import { isNewEntryOpen } from "@/lib/study/entrySheet";
import { siteKey } from "@/lib/study/sites";
import { getStudy, siteDirectoryOf } from "@/lib/study/studyProjection";
import { photoSaveFailed } from "../useJournalPhotoEdits";
import type { EntryForm } from "./entryForm";

// Prośba o trwały zapis przy pierwszym zdjęciu: zdjęcia z budowy to najcięższe i najcenniejsze
// dane w przeglądarce, a Chrome chętniej przyznaje trwałość przy wyraźnym zaangażowaniu.
let persistAsked = false;

/** Szkic nowego wpisu należy teraz do innej budowy niż `site`. */
function draftElsewhereNow(site: string): boolean {
  const s = getStudy();
  return siteKey(draftSiteName(getJournalDraft(), s.site, siteDirectoryOf(s))) !== siteKey(site);
}

/** Dodawanie zdjęć do wpisu: zmniejszenie do 2 MB, magazyn, limit wpisu i licznik `processing` (blokuje „Zapisz”). */
export function useEntryPhotos({ getForm, patch, editId, site }: Pick<EntryForm, "getForm" | "patch"> & { editId: string | null; site: string }) {
  const [processing, setProcessing] = useState(0);
  const target: PhotoTarget = editId ? { edit: editId } : { draft: true };

  /** Zwraca, ile zdjęć faktycznie trafiło do wpisu (licznik zdjęć z aparatu liczy tylko te). */
  async function addPhotos(files: File[]): Promise<number> {
    let skipped = 0;
    let added = 0;
    // Miejsca liczone z góry: dwa szybkie wybory zdjęć nie przekroczą limitu wpisu.
    const room = JOURNAL_MAX_IMAGES - getForm().images.length - processing;
    if (files.length > room) toast(`Wpis mieści maksymalnie ${JOURNAL_MAX_IMAGES} ${pluralPl(JOURNAL_MAX_IMAGES, ["zdjęcie", "zdjęcia", "zdjęć"])}`);
    const batch = files.slice(0, Math.max(0, room));
    if (batch.length === 0) return 0;
    if (!persistAsked) { persistAsked = true; void requestPersistentStorage(); }
    setProcessing((n) => n + batch.length);
    // Ile zdjęć z paczki jeszcze nie oddało swojej części licznika: wyjątek przerywa pętlę, a przycisk „Zapisz wpis”
    // czeka na `processing === 0` — bez tego zostawał zablokowany na stałe.
    let unreleased = batch.length;
    const takenAt = Date.now();
    const siteId = photoSiteId(site);
    // Cała paczka od razu na dysk: zamknięcie aplikacji przy pierwszym zdjęciu nie zabiera pozostałych.
    const guards = await Promise.all(batch.map((file) => guardPhoto(file, { site, target, ok: "Dokończono zdjęcie z przerwanego wpisu" })));
    let next = 0;
    try {
      for (const file of batch) {
        const release = guards[next];
        try {
          const done = measureSpan("zdjecie-zapis");
          const prepared = await prepareImage(file);
          if (!prepared) { skipped += 1; next += 1; await release("too-big"); continue; }
          const ref = await imageStore.putBlob(prepared);
          done();
          // Arkusz zamknięty i wybrana inna budowa, zanim zdjęcie się zmniejszyło: zostaje przy budowie, na której powstało.
          // Przy otwartym arkuszu zmiana budowy to poprawka tego wpisu, więc zdjęcie idzie razem z nim.
          if (!editId && !isNewEntryOpen() && draftElsewhereNow(site)) {
            const placed = placePhoto(ref, { site, siteId, at: takenAt, target });
            next += 1;
            await release(placed === "ok" ? "saved" : "failed");
            if (placed === "ok") toast(`Zdjęcie zapisane jako osobny wpis: ${site}`);
            continue;
          }
          // Szkic czytany na świeżo: w trakcie obróbki mogło zniknąć inne zdjęcie albo zmienić się tekst.
          const now = getForm().images;
          if (now.length < JOURNAL_MAX_IMAGES && !now.includes(ref)) { patch({ images: [...now, ref] }); added += 1; haptic("tap"); }
          next += 1;
          await release("saved");
        } finally {
          unreleased -= 1;
          setProcessing((n) => n - 1);
        }
      }
    } catch (err) {
      const kept = await Promise.all(guards.slice(next).map((release) => release("failed")));
      photoSaveFailed(err, kept.some(Boolean) ? { queued: true, run: () => { void resumePhotoQueue({ now: true }); } } : undefined);
    } finally {
      if (unreleased > 0) setProcessing((n) => n - unreleased);
    }
    if (skipped > 0) toast.error("Nie udało się zmniejszyć zdjęcia do 2 MB");
    return added;
  }

  return { processing, setProcessing, addPhotos };
}
