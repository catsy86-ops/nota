import type { PDFDocumentProxy } from "pdfjs-dist";
import { imageStore } from "@/lib/imageStore";
import { cleanSource, PLAN_PDF_BYTES_MAX, PLAN_PDF_PAGES_MAX, type PlanImage, type PlanSource } from "../model";
import { PlanImportError, storePlanRaster } from "../imageImport";
import { sniffVector, VECTOR_HEAD_BYTES } from "../vectorSniff";
import { closePdf, getPage, isImageOnlyPage, openPdf, pageSize, PdfOpenError, releaseCanvas, renderToCanvas } from "./pdfClient";

/**
 * Import planu z PDF (plan końcowy P3). Wybór strony pokazuje mały podgląd; dopiero „Utwórz” renderuje stronę do PNG,
 * który staje się zwykłym rastrem analizy (`image`/`work`: OCR, wykrywanie kolorów, miniatury i starsze wersje działają
 * bez zmian), a sam PDF idzie do magazynu jako źródło (`x␁pid`) — z niego są ostre kafle przy powiększeniu.
 */

/** Raster analizy: dłuższy bok i liczba pikseli. 16 MP to granica płótna w Safari na iOS; ostrość dają kafle z PDF. */
const RASTER_SIDE_MAX = 8192;
const RASTER_PIXELS_MAX = 16_000_000;
/** Podgląd strony w oknie wyboru — wystarczy do rozpoznania arkusza, a renderuje się w ułamku sekundy. */
const PREVIEW_SIDE = 1024;

/** Otwarty PDF czekający na wybór strony. Bajtów nie trzymamy w pamięci — do magazynu idą z `file` przy tworzeniu. */
export interface PdfPick {
  doc: PDFDocumentProxy;
  file: File;
  pages: number;
}

export interface PdfPreview {
  page: number;
  url: string;
}

/** Błąd PDF.js jako błąd importu z polskim tekstem. */
function importError(e: unknown, fallback: "pdf-invalid" | "pdf-render"): PlanImportError {
  if (e instanceof PlanImportError) return e;
  return new PlanImportError(e instanceof PdfOpenError ? `pdf-${e.code}` : fallback);
}

/** Sprawdza plik (po bajtach, limity) i otwiera PDF. Bufor przechodzi do workera PDF.js bez kopii. */
/**
 * Stary Android WebView (aplikacja APK na telefonie bez aktualizacji): build „legacy” PDF.js wymaga Chrome 125+ (jak `scripts/copy-pdf.mjs`).
 * Wykrycie po `; wv)` i wersji Chrome w `userAgent` — import PNG działa dalej.
 */
export function isOldWebView(ua: string = typeof navigator === "undefined" ? "" : navigator.userAgent): boolean {
  if (!/; wv\)/.test(ua)) return false;
  const v = Number(/Chrome\/(\d+)/.exec(ua)?.[1] ?? 0);
  return v > 0 && v < WEBVIEW_CHROME_MIN;
}
const WEBVIEW_CHROME_MIN = 125;

export async function openPdfFile(file: File): Promise<PdfPick> {
  if (isOldWebView()) throw new PlanImportError("pdf-webview");
  if (file.size > PLAN_PDF_BYTES_MAX) throw new PlanImportError("pdf-size");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (sniffVector(bytes.subarray(0, VECTOR_HEAD_BYTES)) !== "pdf") throw new PlanImportError("pdf-invalid");
  const doc = await openPdf(bytes).catch((e: unknown) => { throw importError(e, "pdf-invalid"); });
  if (doc.numPages > PLAN_PDF_PAGES_MAX) {
    closePdf(doc);
    throw new PlanImportError("pdf-pages");
  }
  return { doc, file, pages: doc.numPages };
}

async function renderPng(pick: PdfPick, pageNo: number, side: number, pixels: number): Promise<{ png: Blob; w: number; h: number }> {
  try {
    const page = await getPage(pick.doc, pageNo);
    const { w, h } = pageSize(page);
    const scale = Math.min(side / Math.max(w, h), Math.sqrt(pixels / (w * h)));
    const canvas = await renderToCanvas(page, scale, { x: 0, y: 0, w: Math.floor(w * scale), h: Math.floor(h * scale) });
    if (!canvas) throw new PlanImportError("pdf-render");
    try {
      const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!png) throw new PlanImportError("pdf-render");
      return { png, w, h };
    } finally {
      releaseCanvas(canvas);
    }
  } catch (e) {
    throw importError(e, "pdf-render");
  }
}

/** Mały podgląd strony (adres obiektu — wołający zwalnia go `URL.revokeObjectURL`); nic nie trafia do magazynu. */
export async function previewPdfPage(pick: PdfPick, pageNo: number): Promise<PdfPreview> {
  const { png } = await renderPng(pick, pageNo, PREVIEW_SIDE, PREVIEW_SIDE * PREVIEW_SIDE);
  return { page: pageNo, url: URL.createObjectURL(png) };
}

/**
 * Raster wybranej strony (zapisany jak zrzut) i źródło PDF. Bez źródła: strona będąca jednym obrazem (kafle z PDF nic by
 * nie wyostrzyły) i strona poza limitami źródła (`cleanSource`) — analiza powstaje wtedy z samego rastra. `null` — przerwane
 * (`signal`, zamknięte okno) między krokami, zanim zapis do magazynu poszedł dalej.
 */
export async function importPdfPage(pick: PdfPick, pageNo: number, signal?: AbortSignal): Promise<{ image: PlanImage; work?: PlanImage; source?: PlanSource } | null> {
  // Limit czasu przy liście operatorów zabija worker — wtedy błąd od razu, nie render na martwym dokumencie.
  const imageOnly = await getPage(pick.doc, pageNo).then(isImageOnlyPage).catch((e: unknown) => {
    if (e instanceof PdfOpenError) throw importError(e, "pdf-render");
    return false;
  });
  if (signal?.aborted) return null;
  const { png, w, h } = await renderPng(pick, pageNo, RASTER_SIDE_MAX, RASTER_PIXELS_MAX);
  if (signal?.aborted) return null;
  const { previewUrl, ...raster } = await storePlanRaster(png, "image/png");
  URL.revokeObjectURL(previewUrl);
  if (imageOnly) return raster;
  const draft: PlanSource = { kind: "pdf", ref: "0".repeat(64), size: pick.file.size, page: pageNo, pages: pick.pages, pageW: w, pageH: h };
  if (!cleanSource(draft)) return raster;
  if (signal?.aborted) return null;
  // Plik zmieniony albo odebrany przez system od wyboru — to nie brak miejsca, tylko „wybierz ponownie”.
  const bytes = await pick.file.arrayBuffer().catch(() => { throw new PlanImportError("pdf-invalid"); });
  let ref: string;
  try {
    ref = await imageStore.putBytes(new Uint8Array(bytes), "application/pdf");
  } catch {
    throw new PlanImportError("storage");
  }
  return { ...raster, source: { ...draft, ref } };
}
