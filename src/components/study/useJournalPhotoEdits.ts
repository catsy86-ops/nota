import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { toast } from "sonner";
import { haptic } from "@/lib/haptics";
import { prepareImage } from "@/lib/imagePrepare";
import { dataUrlToBlob, imageStore } from "@/lib/imageStore";
import type { JournalDraft } from "@/lib/study/draft";
import type { PhotoEntryResult } from "@/lib/study/photoEntry";
import type { Dimension } from "@/lib/study/dimensions";
import { isQuota } from "@/lib/study/failToast";


/**
 * Zdjęcie z kolejki, którego telefon nie zmniejszył (B4). `kept` — plik leży w kolejce zdjęć i można go stamtąd pobrać.
 */
export function photoUnreadable(kept: boolean) {
  toast.error("Telefon nie odczytał zdjęcia", {
    description: kept
      ? "Zdjęcie nie przepadło: jest w „Kolejka zdjęć” na Budowie. Tam ponowisz zapis albo je pobierzesz."
      : "Zrób je jeszcze raz albo dodaj z galerii w formacie JPEG.",
    duration: 10_000,
  });
}

/**
 * Błąd zapisu zdjęcia — wspólny komunikat dla kolejki, podpisu i rysunku. Opis według przyczyny (P0.3): brak miejsca
 * mówi, co zwolnić; inny błąd (zamknięta baza, przerwany zapis) nie straszy brakiem miejsca. `retry` dodaje „Ponów”.
 * `atRisk` (B5): zdjęcia nie ma nawet w bazie kolejki — komunikat zostaje na ekranie i mówi, żeby nie zamykać aplikacji.
 */
export function photoSaveFailed(err?: unknown, retry?: { label?: string; run: () => void; queued?: boolean; atRisk?: boolean }) {
  const description = retry?.atRisk
    ? `Zdjęcie jest tylko w pamięci aplikacji — nie zamykaj jej. ${isQuota(err) ? "Zwolnij miejsce i stuknij" : "Stuknij"} „Ponów”.`
    : isQuota(err)
    ? "Brakuje miejsca w pamięci przeglądarki. Usuń stare zdjęcia albo zrób kopię zapasową i spróbuj ponownie."
    : retry?.queued
      ? "Zdjęcie czeka w kolejce na telefonie — nie przepadło. Ponów teraz albo wróć do Pracy później."
      : "Zapis został przerwany. Spróbuj ponownie.";
  toast.error("Nie udało się zapisać zdjęcia", {
    description,
    ...(retry?.atRisk ? { duration: Infinity } : {}),
    ...(retry ? { action: { label: retry.label ?? "Ponów", onClick: retry.run } } : {}),
  });
}

/** Komunikat po zdjęciu z aparatu jako nowym wpisie (oś, karta, przypomnienie); `okMessage` przy sukcesie. */
export function photoEntryToast(result: PhotoEntryResult, okMessage: string, action?: { label: string; onClick: () => void }) {
  if (result === "too-big") { toast.error("Nie udało się zmniejszyć zdjęcia do 2 MB"); return; }
  if (result === "failed") { toast.error("Nie zapisano zdjęcia"); return; }
  haptic("tap");
  toast.success(okMessage, action ? { action, duration: 8000 } : undefined);
}

interface JournalPhotoEditsDeps {
  getForm: () => Pick<JournalDraft, "captions" | "images" | "drawnFrom" | "dimensions">;
  patch: (p: Partial<Pick<JournalDraft, "captions" | "images" | "drawnFrom" | "dimensions">>) => void;
  setProcessing: Dispatch<SetStateAction<number>>;
  setCaptioning: (ref: string | null) => void;
  setCaptionDraft: (text: string) => void;
}

/**
 * Zdjęcia we wpisie budowy (K-…, P6.1): podpis zapisywany w `captions`, rysunek podmienia zdjęcie
 * we wpisie, a oryginał zostaje w `drawnFrom` (H0.1) do „Cofnij rysunek”.
 */
export function useJournalPhotoEdits({ getForm, patch, setProcessing, setCaptioning, setCaptionDraft }: JournalPhotoEditsDeps) {
  /**
   * Podpis zdjęcia (P-1): zapisuje tekst w `captions` wpisu; zdjęcie zostaje bez zmian. Wypalenie w pliku
   * dopiero przy eksporcie (ZIP, raport). Pusty tekst = usunięcie podpisu.
   */
  function saveCaption(ref: string, text: string) {
    const clean = text.trim().replace(/\s+/g, " ").slice(0, 80);
    const next = { ...getForm().captions };
    if (clean) next[ref] = clean;
    else delete next[ref];
    patch({ captions: next });
    haptic("success");
    setCaptioning(null);
    setCaptionDraft("");
  }

  /** Zdjęcie otwarte do rysowania (strzałka, wymiar „przed zakryciem”); `null` = płótno zamknięte. */
  const [drawing, setDrawing] = useState<{ ref: string; url: string } | null>(null);
  useEffect(() => () => { if (drawing) URL.revokeObjectURL(drawing.url); }, [drawing]);

  async function openDrawing(ref: string) {
    const rec = await imageStore.get(ref);
    if (!rec) { toast.error("Tego zdjęcia nie ma na tym urządzeniu"); return; }
    setDrawing({ ref, url: URL.createObjectURL(new Blob([rec.bytes], { type: rec.type })) });
  }

  /**
   * Podmienia zdjęcie `from` na `to` we wpisie razem z podpisem. `original` to oryginał, który ma zostać
   * zapamiętany przy `to` (rysunek); `null` = `to` jest oryginałem (cofnięcie rysunku).
   */
  function swapPhoto(from: string, to: string, original: string | null) {
    const form = getForm();
    if (!form.images.includes(from)) return;
    const captions = { ...form.captions };
    if (captions[from] !== undefined) { captions[to] = captions[from]; delete captions[from]; }
    const drawnFrom = { ...form.drawnFrom };
    delete drawnFrom[from];
    if (original) drawnFrom[to] = original;
    // Wymiary (B3.3) są względne (0–1), więc wędrują z podmienionym zdjęciem.
    const dimensions = { ...form.dimensions };
    if (dimensions[from]) { dimensions[to] = dimensions[from]; delete dimensions[from]; }
    patch({ images: form.images.map((r) => (r === from ? to : r)), captions, drawnFrom, ...(Object.keys(dimensions).length ? { dimensions } : { dimensions: undefined }) });
  }

  /** „Cofnij rysunek” (H0.1): wraca oryginał sprzed pierwszego rysowania. */
  function undoDrawing(ref: string) {
    const original = getForm().drawnFrom?.[ref];
    if (!original) return;
    swapPhoto(ref, original, null);
    haptic("success");
  }

  /** Rysunek na zdjęciu podmienia zdjęcie we wpisie; oryginał (sprzed pierwszego rysunku) zostaje w `drawnFrom`. */
  async function saveDrawing(dataUrl: string) {
    const ref = drawing?.ref;
    if (!ref) return;
    setProcessing((n) => n + 1);
    try {
      const blob = dataUrlToBlob(dataUrl);
      const fitted = await prepareImage(new File([blob], "rysunek.jpg", { type: blob.type || "image/jpeg" }));
      if (!fitted) { toast.error("Nie udało się zapisać rysunku na zdjęciu"); return; }
      const next = await imageStore.putBlob(fitted);
      swapPhoto(ref, next, getForm().drawnFrom?.[ref] ?? ref);
      haptic("success");
    } catch {
      photoSaveFailed();
    } finally {
      setProcessing((n) => n - 1);
    }
  }

  /** Zdjęcie otwarte do wymiarowania (B3.3); `null` = okno zamknięte. */
  const [measuring, setMeasuring] = useState<{ ref: string; url: string } | null>(null);
  useEffect(() => () => { if (measuring) URL.revokeObjectURL(measuring.url); }, [measuring]);

  async function openDimensions(ref: string) {
    const rec = await imageStore.get(ref);
    if (!rec) { toast.error("Tego zdjęcia nie ma na tym urządzeniu"); return; }
    setMeasuring({ ref, url: URL.createObjectURL(new Blob([rec.bytes], { type: rec.type })) });
  }

  /** Zapis wymiarów zdjęcia we wpisie; pusta lista kasuje wymiary tego zdjęcia. */
  function saveDimensions(list: Dimension[]) {
    const ref = measuring?.ref;
    if (!ref) return;
    const next = { ...getForm().dimensions };
    if (list.length) next[ref] = list; else delete next[ref];
    patch({ dimensions: Object.keys(next).length ? next : undefined });
    haptic("success");
  }

  return { saveCaption, drawing, setDrawing, openDrawing, saveDrawing, undoDrawing, measuring, setMeasuring, openDimensions, saveDimensions };
}
