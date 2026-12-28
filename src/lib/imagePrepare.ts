import { logDiag } from "@/lib/diagnostics";
import { PAPER } from "@/lib/paint/colors";
import { pluralPl } from "@/lib/plural";

/**
 * Przygotowanie obrazu do zapisu: pliki do limitu przechodzą bez zmian, większe
 * (zrzuty ekranu, zdjęcia z telefonu) są skalowane i kodowane do JPEG tak, żeby
 * zmieściły się w limicie — zamiast być odrzucane.
 */

/** Limit jednego obrazu (zgodny z limitem synchronizacji P2P w `imageSync`). */
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

/**
 * Limit pikseli przed dekodowaniem. Dekoder rezerwuje ok. 4 bajty na piksel: 120 Mpx to ok. 480 MB, a PNG 30000×30000
 * z kilkuset kilobajtów rozpakowałby się do 3,6 GB. Mieszczą się zdjęcia 108 Mpx (12000×9000); tryb 200 Mpx już nie.
 * Bez limitu boku, bo długi zrzut strony ma mało pikseli.
 */
export const MAX_IMAGE_PIXELS = 120_000_000;

const MAX_SIDES = [2560, 2048, 1600, 1280, 1024, 800];
const QUALITIES = [0.86, 0.72];

/** Formaty, których przekodowanie do JPEG zepsułoby zawartość (animacja, wektor). */
const KEEP_AS_IS = /^image\/(gif|svg\+xml)$/;

/** Kształt wyjściowy z wymiarami po skalowaniu: dłuższy bok ≤ `maxSide`, proporcje zachowane. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const k = maxSide / longest;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

async function encode(bitmap: ImageBitmap, maxSide: number, quality: number): Promise<Blob | null> {
  const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // JPEG nie ma przezroczystości — podkład w kolorze kartki zamiast czarnego tła.
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/**
 * Czy obraz przekracza {@link MAX_IMAGE_PIXELS}, sprawdzone po nagłówku. Nieznane wymiary = `false`: taki plik idzie dalej
 * jak dotąd. Czytnik nagłówków wczytuje się dopiero przy pierwszym obrazie, żeby nie obciążać startu; gdy się nie
 * wczyta, zdjęcie też idzie dalej, bo utrata zdjęcia byłaby gorsza niż brak tej kontroli.
 */
export async function hasTooManyPixels(blob: Blob): Promise<boolean> {
  try {
    const { blobPixels } = await import("@/lib/imageHeader");
    return ((await blobPixels(blob)) ?? 0) > MAX_IMAGE_PIXELS;
  } catch (err) {
    logDiag("warn", "imagePrepare", "cannot read image header", err);
    return false;
  }
}

/** Tytuł i opis komunikatu o obrazach ponad limitem pikseli; `othersAdded` = reszta z tej samej partii weszła. */
export function pixelLimitNotice(count: number, othersAdded: boolean): [title: string, options: { description: string }] {
  const limit = `(limit ${MAX_IMAGE_PIXELS / 1_000_000} Mpx)`;
  const title = count === 1
    ? `Obrazek ma za dużo pikseli ${limit}`
    : `${count} ${pluralPl(count, ["obrazek ma", "obrazki mają", "obrazków ma"])} za dużo pikseli ${limit}`;
  const hint = count === 1 ? "Zmniejsz go i dodaj ponownie." : "Zmniejsz je i dodaj ponownie.";
  return [title, { description: othersAdded ? `${hint} Pozostałe zostały dodane.` : hint }];
}

/** `pixels` = za dużo pikseli (nie był dekodowany), `unfit` = nie mieści się w limicie bajtów albo się nie otwiera. */
export type PreparedImage = { ok: true; blob: Blob } | { ok: false; reason: "pixels" | "unfit" };

/** Jak {@link prepareImage}, z powodem odrzucenia — dla miejsc, które pokazują osobny komunikat. */
export async function prepareImageOrReason(file: File, maxBytes: number = MAX_IMAGE_BYTES): Promise<PreparedImage> {
  if (await hasTooManyPixels(file)) return { ok: false, reason: "pixels" };
  const blob = await fitImage(file, maxBytes);
  return blob ? { ok: true, blob } : { ok: false, reason: "unfit" };
}

/**
 * Zwraca blob gotowy do zapisu albo `null`, gdy obraz ma za dużo pikseli, nie da się go zmieścić w limicie
 * albo otworzyć (nieobsługiwany format, uszkodzony plik, GIF/SVG ponad limit).
 */
export async function prepareImage(file: File, maxBytes?: number): Promise<Blob | null> {
  const prepared = await prepareImageOrReason(file, maxBytes);
  return prepared.ok ? prepared.blob : null;
}

async function fitImage(file: File, maxBytes: number): Promise<Blob | null> {
  const canDecode = !KEEP_AS_IS.test(file.type) && typeof createImageBitmap === "function";
  if (file.size <= maxBytes) {
    // Mały plik zostaje bez zmian, ale musi się otwierać: tekst z końcówką .jpg albo HEIC, którego przeglądarka nie czyta,
    // zapisywał się jako „zdjęcie” z pustą ramką.
    if (!canDecode || !file.type.startsWith("image/")) return file;
    try { (await createImageBitmap(file)).close(); return file; } catch { return null; }
  }
  if (!canDecode) return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  try {
    for (const side of MAX_SIDES) {
      for (const q of QUALITIES) {
        const blob = await encode(bitmap, side, q);
        if (blob && blob.size <= maxBytes) return blob;
      }
    }
    return null;
  } finally {
    bitmap.close();
  }
}
