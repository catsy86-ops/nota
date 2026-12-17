import type * as Pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { PAPER } from "@/lib/paint/colors";

/**
 * PDF.js dla Planów (plan końcowy P3). Biblioteka leży w `public/pdf/<wersja>/` (kopiuje `scripts/copy-pdf.mjs`) i ładuje
 * się dopiero przy pierwszym PDF — poza paczką i precache. Worker modułowy z własnego źródła (polityka Trusted Types
 * przepuszcza takie adresy). Używamy tylko renderu strony na płótno i operatorów; nigdy warstwy tekstu ani adnotacji
 * jako HTML (bez ujść HTML).
 */

/** Wersja w `public/pdf/<wersja>/` — równa wersji `pdfjs-dist` z `package.json` (pilnuje `pdfClient.test.ts`). */
export const PDF_VERSION = "6.5.438";
const BASE = `/pdf/${PDF_VERSION}/`;

/**
 * Limity pliku z zewnątrz (przegląd bezpieczeństwa P3a): obraz w PDF do 40 MP (jak zrzut planu), płótno pośrednie do
 * 64 MB, otwarcie do 20 s, render do 30 s (duży raster strony — 2 s więcej na megapiksel). Po przekroczeniu czasu worker jest zabijany — pętla w złośliwym PDF nie
 * zostawia wątku, który mieli w tle; następne otwarcie startuje nowy.
 */
const MAX_IMAGE_PIXELS = 40_000_000;
const CANVAS_MAX_BYTES = 64 * 1024 * 1024;
const OPEN_TIMEOUT_MS = 20_000;
const RENDER_TIMEOUT_MS = 30_000;

type Lib = typeof Pdfjs;
let loading: Promise<Lib> | null = null;
let worker: Worker | null = null;
/** Pokolenie workera: dokument otwarty na zabitym workerze nie odpowie — od razu błąd `timeout` zamiast czekania. */
let epoch = 0;
const docEpoch = new WeakMap<PDFDocumentProxy, number>();
const pageEpoch = new WeakMap<PDFPageProxy, number>();

async function engine(): Promise<Lib> {
  loading ??= (import(/* @vite-ignore */ `${BASE}pdf.min.mjs`) as Promise<Lib>).catch((e) => { loading = null; throw e; });
  const lib = await loading;
  if (!worker) {
    worker = new Worker(`${BASE}pdf.worker.min.mjs`, { type: "module" });
    lib.GlobalWorkerOptions.workerPort = worker;
  }
  return lib;
}

/** Zabija worker (np. po przekroczeniu czasu) — wszystkie otwarte dokumenty przestają działać. */
function killEngine(): void {
  worker?.terminate();
  worker = null;
  epoch++;
}

function assertAlive(e: number | undefined): void {
  if (e !== epoch) throw new PdfOpenError("timeout");
}

export type PdfErrorCode = "password" | "invalid" | "engine" | "timeout";

/** Błąd otwarcia albo renderu; tekst dla użytkownika daje wołający (`PlanImportError`). */
export class PdfOpenError extends Error {
  constructor(readonly code: PdfErrorCode) {
    super(`pdf: ${code}`);
  }
}

/** Obietnica z limitem czasu; po nim `onTimeout` (sprzątanie) i błąd `timeout`. */
function withTimeout<T>(p: Promise<T>, ms: number, onTimeout: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { onTimeout(); reject(new PdfOpenError("timeout")); }, ms);
  });
  return Promise.race([p, limit]).finally(() => clearTimeout(timer));
}

/**
 * Otwiera PDF z bajtów. Bufor przechodzi do workera (odłączony po tej funkcji) — wołający nie może go dalej używać.
 * Pliki pomocnicze (CMapy, czcionki standardowe, WASM dekoderów obrazów, profile ICC) z tego samego katalogu.
 */
export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  let lib: Lib;
  try {
    lib = await engine();
  } catch {
    throw new PdfOpenError("engine");
  }
  const task = lib.getDocument({
    data: bytes,
    cMapUrl: `${BASE}cmaps/`,
    standardFontDataUrl: `${BASE}standard_fonts/`,
    wasmUrl: `${BASE}wasm/`,
    iccUrl: `${BASE}iccs/`,
    useWorkerFetch: true,
    enableXfa: false,
    maxImageSize: MAX_IMAGE_PIXELS,
    canvasMaxAreaInBytes: CANVAS_MAX_BYTES,
  });
  try {
    const at = epoch;
    const doc = await withTimeout(task.promise, OPEN_TIMEOUT_MS, () => { void task.destroy(); killEngine(); });
    docEpoch.set(doc, at);
    return doc;
  } catch (e) {
    if (e instanceof PdfOpenError) throw e;
    throw new PdfOpenError((e as { name?: string } | null)?.name === "PasswordException" ? "password" : "invalid");
  }
}

/** Zamyka dokument; błąd zamykania (worker już zabity) nie ma znaczenia. */
export function closePdf(doc: PDFDocumentProxy): void {
  void doc.loadingTask.destroy().catch(() => {});
}

/** Strona dokumentu z limitem czasu (zapętlony słownik strony nie wiesza kafli ani okna). */
export async function getPage(doc: PDFDocumentProxy, n: number): Promise<PDFPageProxy> {
  const at = docEpoch.get(doc);
  assertAlive(at);
  const page = await withTimeout(doc.getPage(n), OPEN_TIMEOUT_MS, killEngine);
  pageEpoch.set(page, at!);
  return page;
}

/** Rozmiar strony w punktach PDF, po obrocie strony (tak, jak się ją ogląda). */
export function pageSize(page: PDFPageProxy): { w: number; h: number } {
  const vp = page.getViewport({ scale: 1 });
  return { w: vp.width, h: vp.height };
}

export interface Region { x: number; y: number; w: number; h: number }

/**
 * Wycinek strony na nowym płótnie: `scale` pikseli na punkt PDF, prostokąt `region` w pikselach tej skali. `signal`
 * przerywa render (`renderTask.cancel()`) — wtedy `null`. Render ponad limit czasu zabija worker (błąd `timeout`).
 * Płótno zwalnia wołający (`releaseCanvas`).
 */
export async function renderToCanvas(page: PDFPageProxy, scale: number, region: Region, signal?: AbortSignal): Promise<HTMLCanvasElement | null> {
  if (signal?.aborted) return null;
  assertAlive(pageEpoch.get(page));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(region.w));
  canvas.height = Math.max(1, Math.round(region.h));
  const task = page.render({ canvas, viewport: page.getViewport({ scale }), transform: [1, 0, 0, 1, -region.x, -region.y], background: PAPER });
  const abort = () => task.cancel();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const limit = RENDER_TIMEOUT_MS + 2000 * (canvas.width * canvas.height) / 1e6;
    await withTimeout(task.promise, limit, () => { task.cancel(); killEngine(); });
    return canvas;
  } catch (e) {
    releaseCanvas(canvas);
    if ((e as { name?: string } | null)?.name === "RenderingCancelledException") return null;
    throw e;
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}

/** Zwolnienie pamięci płótna od razu, nie przy odśmiecaniu (na telefonie kilkadziesiąt MB na podgląd strony). */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/** Wycinek strony jako bitmapa (kafel planu). */
export async function renderRegion(page: PDFPageProxy, scale: number, region: Region, signal?: AbortSignal): Promise<ImageBitmap | null> {
  const canvas = await renderToCanvas(page, scale, region, signal);
  if (!canvas) return null;
  try {
    return await createImageBitmap(canvas);
  } finally {
    releaseCanvas(canvas);
  }
}

/**
 * Strona będąca jednym obrazem (eksport z FastView „jako obraz”) nie ma rysunku wektorowego — taką analizę traktujemy jak
 * raster, bez źródła PDF (kafle z PDF nic by nie wyostrzyły).
 */
export async function isImageOnlyPage(page: PDFPageProxy): Promise<boolean> {
  assertAlive(pageEpoch.get(page));
  const { OPS } = await engine();
  const { fnArray } = await withTimeout(page.getOperatorList(), RENDER_TIMEOUT_MS, killEngine);
  const images = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat, OPS.paintImageMaskXObject]);
  const vector = new Set([OPS.constructPath, OPS.showText, OPS.stroke, OPS.fill]);
  let image = false;
  for (const op of fnArray) {
    if (vector.has(op)) return false;
    if (images.has(op)) image = true;
  }
  return image;
}
