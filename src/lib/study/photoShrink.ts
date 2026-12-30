import { imageStore } from "@/lib/imageStore";
import { swapEntryImages } from "@/lib/study/store";
import type { JournalEntry } from "@/lib/study/journalEntry";
import { PAPER } from "@/lib/paint/colors";

/** Najdłuższy bok miniatury po zakończeniu budowy (P-4, plan Pracy 3.3). */
export const SHRINK_MAX_SIDE = 800;

/** Nowe wymiary tak, by dłuższy bok był co najwyżej `max`; `null` = już mieści się (nic nie robić). */
export function shrinkDimensions(width: number, height: number, max = SHRINK_MAX_SIDE): { width: number; height: number } | null {
  const longest = Math.max(width, height);
  if (longest <= max) return null;
  const k = max / longest;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** Miniatura JPEG zdjęcia (dłuższy bok ≤ `max`); `null`, gdy przeglądarka nie umie albo zdjęcie już mieści się w `max`. */
export async function makeThumbnail(blob: Blob, max = SHRINK_MAX_SIDE): Promise<Blob | null> {
  if (typeof createImageBitmap !== "function") return null;
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (!bitmap) return null;
  try {
    const size = shrinkDimensions(bitmap.width, bitmap.height, max);
    if (!size) return null;
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(bitmap, 0, 0, size.width, size.height);
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.85));
  } finally {
    // Zdjęcie 12 MP to ok. 48 MB pamięci — przy serii nie czekamy na odśmiecanie.
    bitmap.close();
  }
}

/** Najdłuższy bok zdjęcia w PDF: miniatury w dzienniku budowy, zwykłe zdjęcia, ekran miernika (cyfry mają być czytelne). */
export const PDF_PHOTO_SIDE = { tile: 800, photo: 1200, meter: 1600 } as const;

/** Zdjęcie z magazynu zmniejszone do PDF: kilkadziesiąt oryginałów po 2 MB nie mieści się w pamięci słabszego telefonu. */
export async function photoForPdf(rec: { bytes: BlobPart; type: string }, max: number): Promise<Blob> {
  const blob = new Blob([rec.bytes], { type: rec.type });
  return (await makeThumbnail(blob, max).catch(() => null)) ?? blob;
}

/** Podmienia zdjęcia wpisów budowy na miniatury (ref → nowy ref). Oryginały znikają z magazynu przy GC. */
export async function shrinkSitePhotos(entries: readonly JournalEntry[]): Promise<{ shrunk: number; skipped: number }> {
  const refs = Array.from(new Set(entries.flatMap((e) => e.images)));
  const map = new Map<string, string>();
  let skipped = 0;
  for (const ref of refs) {
    const rec = await imageStore.get(ref).catch(() => undefined);
    const blob = rec ? new Blob([rec.bytes], { type: rec.type }) : null;
    const small = blob ? await makeThumbnail(blob).catch(() => null) : null;
    if (!small) { skipped++; continue; }
    map.set(ref, await imageStore.putBlob(small));
  }
  for (const e of entries) {
    if (e.images.some((r) => map.has(r))) swapEntryImages(e.id, map);
  }
  return { shrunk: map.size, skipped };
}
