import { PAPER } from "@/lib/paint/colors";
/** Najdłuższy bok miniatury w siatkach (80 px × ~3 gęstość ekranu). */
const THUMB_SIDE = 256;
/** Duża miniatura tych typów to WebP: zostaje przezroczystość i ostre linie rzutu. */
const KEEP_ALPHA = /^image\/(png|webp)$/;
/** Duża miniatura zabrałaby animację albo ostrość wektora — zostaje oryginał. */
const KEEP_AS_IS = /^image\/(gif|svg\+xml)$/;

/**
 * Miniatura do siatek, pasków i kafli zdjęć (B5.5). `null` = nie trzeba (obraz już mały, animacja, przeglądarka bez
 * `createImageBitmap`). Nieudane dekodowanie albo zapis rzuca: na telefonie bywa to chwilowy brak pamięci, więc
 * wołający pokazuje oryginał, ale próbuje ponownie następnym razem.
 */
export async function makeThumbBlob(bytes: ArrayBuffer, type: string, side = THUMB_SIDE): Promise<Blob | null> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
  if (side > THUMB_SIDE && KEEP_AS_IS.test(type)) return null;
  const bitmap = await createImageBitmap(new Blob([bytes], { type }));
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    if (longest <= side) return null;
    const k = side / longest;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * k));
    canvas.height = Math.max(1, Math.round(bitmap.height * k));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Brak canvasu");
    const alpha = side > THUMB_SIDE && KEEP_ALPHA.test(type);
    if (!alpha) {
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Nie udało się zapisać miniatury"))), alpha ? "image/webp" : "image/jpeg", alpha ? 0.9 : 0.8));
  } finally {
    bitmap.close?.();
  }
}
