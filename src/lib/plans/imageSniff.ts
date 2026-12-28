import { PLAN_FILE_BYTES_MAX, PLAN_IMAGE_PIXELS_MAX, PLAN_IMAGE_SIDE_MAX } from "./model";
import { sniffImage, type SniffedImage } from "@/lib/imageHeader";

/**
 * Rozpoznanie obrazu planu po bajtach, nie po `file.type` (rozszerzenie i typ MIME z systemu da się
 * podmienić). Wymiary czytamy z nagłówka PRZED dekodowaniem — ogromny obraz („bomba dekompresji”)
 * odrzucamy, zanim przeglądarka zarezerwuje na niego pamięć. SVG i GIF nie przechodzą.
 */

export type ImportError = "type" | "tooBig" | "tooLarge" | "empty";

export const IMPORT_ERROR_TEXT: Record<ImportError, string> = {
  type: "To nie jest obraz PNG, JPG ani WebP. Zapisz plan w DWG FastView jako zrzut ekranu (PNG) i spróbuj jeszcze raz.",
  tooBig: `Plik jest większy niż ${PLAN_FILE_BYTES_MAX / 1024 / 1024} MB. Zmniejsz zrzut albo zapisz go jako PNG.`,
  tooLarge: `Obraz jest za duży (ponad ${PLAN_IMAGE_SIDE_MAX} px na boku albo ${PLAN_IMAGE_PIXELS_MAX / 1_000_000} MP). Zrób zrzut mniejszego fragmentu planu.`,
  empty: "Plik jest pusty albo uszkodzony.",
};

/** Sprawdzenie pliku przed dekodowaniem; `ok` = typ i wymiary z nagłówka. */
export function checkPlanFile(size: number, head: Uint8Array): { ok: SniffedImage } | { error: ImportError } {
  if (size === 0) return { error: "empty" };
  if (size > PLAN_FILE_BYTES_MAX) return { error: "tooBig" };
  const s = sniffImage(head);
  if (!s) return { error: "type" };
  if (s.w < 1 || s.h < 1) return { error: "empty" };
  if (s.w > PLAN_IMAGE_SIDE_MAX || s.h > PLAN_IMAGE_SIDE_MAX || s.w * s.h > PLAN_IMAGE_PIXELS_MAX) return { error: "tooLarge" };
  return { ok: s };
}

/**
 * Bajty planu z magazynu przed dekodowaniem (przegląd bezpieczeństwa W2): od innego urządzenia albo
 * z kopii mogą przyjść dowolne bajty pod kluczem planu — mały PNG, który rozpakowuje się do dziesiątek
 * tysięcy pikseli, wywróciłby kartę przy otwarciu analizy, OCR albo wyszukiwaniu tras. Te same limity co
 * przy imporcie, a wymiary z nagłówka muszą się zgadzać z zapisanymi w analizie.
 */
export function checkStoredPlanImage(bytes: ArrayBuffer, expected?: { w: number; h: number }): SniffedImage | null {
  const head = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 64 * 1024));
  const checked = checkPlanFile(bytes.byteLength, head);
  if ("error" in checked) return null;
  const s = checked.ok;
  // Zdjęcie JPEG z obrotem EXIF: przeglądarka zamienia boki przy dekodowaniu, więc zamiana też pasuje.
  if (expected && !((s.w === expected.w && s.h === expected.h) || (s.w === expected.h && s.h === expected.w))) return null;
  return s;
}
