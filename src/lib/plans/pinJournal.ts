import { imageStore } from "@/lib/imageStore";
import { addJournalEntry } from "@/lib/study/journalActions";
import type { JournalEntry } from "@/lib/study/journalEntry";
import { tokenColor } from "@/lib/paint/colors";
import type { AnalysisProject, PlanMark } from "./model";
import { decodePlanImage } from "./planDecode";

/** Bok wycinka planu w zdjęciu usterki (px pliku) i zasięg wokół pinezki (px obrazu analizy). */
const CROP_SIDE = 1024;
const CROP_SPAN = 900;

/**
 * Kwadrat wycinka wokół pinezki `(x, y)` w pikselach obrazu analizy: bok `CROP_SPAN` (mniejszy obraz — jego krótszy
 * bok), przesunięty tak, żeby nie wychodził poza obraz — pinezka przy krawędzi jest wtedy poza środkiem, ale w kadrze.
 */
export function pinCropRect(image: { w: number; h: number }, x: number, y: number): { sx: number; sy: number; span: number } {
  const span = Math.min(CROP_SPAN, image.w, image.h);
  return {
    sx: Math.max(0, Math.min(image.w - span, x - span / 2)),
    sy: Math.max(0, Math.min(image.h - span, y - span / 2)),
    span,
  };
}

/**
 * Wycinek planu wokół pinezki jako zdjęcie wpisu (JPEG w magazynie): z kopii roboczej, a bez niej z oryginału; pinezka
 * zaznaczona kółkiem w kolorze usterki. `null`, gdy obrazu nie ma na urządzeniu — wpis powstaje wtedy bez zdjęcia.
 */
async function pinCrop(project: AnalysisProject, mark: PlanMark): Promise<string | null> {
  const src = project.work ?? project.image;
  const bmp = await decodePlanImage(src).catch(() => null);
  if (!(bmp instanceof ImageBitmap)) return null;
  try {
    const r = src.w / project.image.w;
    const [x, y] = mark.pts;
    const { sx, sy, span } = pinCropRect(project.image, x, y);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = CROP_SIDE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bmp, sx * r, sy * r, span * r, span * r, 0, 0, CROP_SIDE, CROP_SIDE);
    const k = CROP_SIDE / span;
    ctx.strokeStyle = tokenColor("--destructive", "red");
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc((x - sx) * k, (y - sy) * k, 28, 0, Math.PI * 2);
    ctx.stroke();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.88));
    canvas.width = canvas.height = 0;
    return blob ? await imageStore.putBlob(blob) : null;
  } finally {
    bmp.close();
  }
}

/**
 * „Dodaj usterkę” z pinezki (P5): wpis `problem` z wycinkiem planu jako zdjęciem, przypisany do budowy analizy
 * (`siteName` z katalogu budów; `undefined` — bieżąca budowa Dziennika, pusty tekst — bez budowy). Wołający łączy pinezkę z wpisem (`entryId`)
 * i otwiera arkusz wpisu do uzupełnienia — dalej działa zwykły przepływ (zdjęcia, opis, termin).
 */
export async function defectFromPin(project: AnalysisProject, mark: PlanMark, siteName?: string): Promise<JournalEntry | null> {
  const photo = await pinCrop(project, mark).catch(() => null);
  const text = `Usterka na planie „${project.name}”${mark.text ? `: ${mark.text}` : ""}`;
  return addJournalEntry({ kind: "problem", topic: null, text, images: photo ? [photo] : [], ...(siteName !== undefined ? { site: siteName } : {}) });
}
