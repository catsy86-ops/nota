import type * as Pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { PAPER } from "@/lib/paint/colors";
import { imageStore } from "@/lib/imageStore";
import { PLAN_PDF_BYTES_MAX, type PlanSource } from "../model";
import { sniffVector, VECTOR_HEAD_BYTES } from "../vectorSniff";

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

/**
 * Strona źródła analizy (`x␁pid`) z magazynu. Źródło przychodzi z danych synchronizacji, więc przed otwarciem: typ
 * `application/pdf`, rozmiar w limicie i nagłówek PDF; po otwarciu rozmiar strony zgodny z analizą (±1 %).
 * `null` — pliku nie ma na urządzeniu albo nie przeszedł sprawdzeń; błąd — PDF się nie otworzył.
 */
export async function openSource(source: PlanSource): Promise<{ doc: PDFDocumentProxy; page: PDFPageProxy } | null> {
  const rec = await imageStore.get(source.ref);
  if (!rec || rec.type !== "application/pdf" || rec.bytes.byteLength > PLAN_PDF_BYTES_MAX) return null;
  const bytes = new Uint8Array(rec.bytes);
  if (sniffVector(bytes.subarray(0, VECTOR_HEAD_BYTES)) !== "pdf") return null;
  const doc = await openPdf(bytes);
  try {
    const page = await getPage(doc, source.page);
    const { w, h } = pageSize(page);
    if (Math.abs(w - source.pageW) > source.pageW * 0.01 || Math.abs(h - source.pageH) > source.pageH * 0.01) {
      closePdf(doc);
      return null;
    }
    return { doc, page };
  } catch (e) {
    closePdf(doc);
    throw e;
  }
}

/** Fragment tekstu strony: napis i prostokąt `[x, y, w, h]` w pikselach rastra analizy. */
export interface PageTextItem {
  str: string;
  box: [number, number, number, number];
}

/** Najwięcej fragmentów tekstu ze strony i znaków na fragment — rysunek z obcego pliku nie zapcha pamięci. */
const TEXT_ITEMS_MAX = 20_000;
const TEXT_ITEM_CHARS = 200;

/**
 * Tekst strony (`getTextContent`) z położeniem w pikselach rastra (`k` — piksele na punkt PDF). Prostokąt obejmuje
 * obrócony napis (rzuty na osie). Pismo SHX narysowane liniami nie ma tekstu — wtedy pusta lista (szukanie proponuje OCR).
 */
export async function pageText(page: PDFPageProxy, k: number): Promise<PageTextItem[]> {
  assertAlive(pageEpoch.get(page));
  const { Util } = await engine();
  const vp = page.getViewport({ scale: k });
  const { items } = await withTimeout(page.getTextContent(), RENDER_TIMEOUT_MS, killEngine);
  const out: PageTextItem[] = [];
  for (const it of items) {
    if (out.length >= TEXT_ITEMS_MAX) break;
    if (!("str" in it) || !it.str.trim()) continue;
    const m = Util.transform(vp.transform, it.transform) as number[];
    const len = Math.hypot(m[0], m[1]) || 1;
    const ux = (m[0] / len) * it.width * k, uy = (m[1] / len) * it.width * k;
    const xs = [m[4], m[4] + ux, m[4] + m[2], m[4] + ux + m[2]];
    const ys = [m[5], m[5] + uy, m[5] + m[3], m[5] + uy + m[3]];
    const x = Math.min(...xs), y = Math.min(...ys);
    const w = Math.max(...xs) - x, h = Math.max(...ys) - y;
    if (![x, y, w, h].every(Number.isFinite)) continue;
    out.push({ str: it.str.slice(0, TEXT_ITEM_CHARS), box: [x, y, Math.max(w, 1), Math.max(h, 1)] });
  }
  return out;
}

/** Najwięcej odcinków rysunku do przyciągania — gęsty arkusz i tak nie potrzebuje więcej, a pamięć telefonu tak. */
const SEGMENTS_MAX = 200_000;

/** Kody `DrawOPS` w buforze ścieżki PDF.js 6.x (`moveTo` 0, `lineTo` 1, `curveTo` 2, `quadraticCurveTo` 3, `closePath` 4). */
const DRAW = { moveTo: 0, lineTo: 1, curveTo: 2, quad: 3, close: 4 } as const;
type M6 = [number, number, number, number, number, number];
const mul = (m: M6, n: M6): M6 => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

/**
 * Odcinki rysunku strony do przyciągania (P4) jako `[x1, y1, x2, y2, …]` w pikselach rastra. Jeden adapter przypięty
 * do formatu listy operatorów PDF.js 6.x (`constructPath`: `[op, [Float32Array ścieżki], minMax]`, współrzędne w układzie
 * użytkownika, macierz z `transform`/`save`/`restore` i formularzy). Krzywe dają cięciwę (koniec–koniec). Inna wersja
 * PDF.js = sprawdzić ten adapter (`PDF_VERSION`).
 */
export async function pageSegments(page: PDFPageProxy, k: number): Promise<Float32Array> {
  assertAlive(pageEpoch.get(page));
  const { OPS } = await engine();
  const { fnArray, argsArray } = await withTimeout(page.getOperatorList(), RENDER_TIMEOUT_MS, killEngine);
  const vp = page.getViewport({ scale: k }).transform as M6;
  const out = new Float32Array(SEGMENTS_MAX * 4);
  let n = 0;
  let ctm: M6 = [1, 0, 0, 1, 0, 0];
  const stack: M6[] = [];
  const push = (m: M6, x1: number, y1: number, x2: number, y2: number) => {
    if (n >= SEGMENTS_MAX) return;
    const t = mul(vp, m);
    const o = n * 4;
    out[o] = t[0] * x1 + t[2] * y1 + t[4]; out[o + 1] = t[1] * x1 + t[3] * y1 + t[5];
    out[o + 2] = t[0] * x2 + t[2] * y2 + t[4]; out[o + 3] = t[1] * x2 + t[3] * y2 + t[5];
    if (out.subarray(o, o + 4).every(Number.isFinite)) n++;
  };
  for (let i = 0; i < fnArray.length && n < SEGMENTS_MAX; i++) {
    const fn = fnArray[i], args = argsArray[i] as unknown[] | null;
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.transform && args) ctm = mul(ctm, args as M6);
    else if (fn === OPS.paintFormXObjectBegin && args) { stack.push(ctm); if (Array.isArray(args[0])) ctm = mul(ctm, args[0] as M6); }
    else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.constructPath && args) {
      const data = (args[1] as unknown[] | undefined)?.[0];
      if (!(data instanceof Float32Array)) continue;
      let x = 0, y = 0, sx = 0, sy = 0;
      for (let j = 0; j < data.length;) {
        const op = data[j++];
        if (op === DRAW.moveTo) { x = sx = data[j++]; y = sy = data[j++]; }
        else if (op === DRAW.lineTo) { const nx = data[j++], ny = data[j++]; push(ctm, x, y, nx, ny); x = nx; y = ny; }
        else if (op === DRAW.curveTo) { j += 4; const nx = data[j++], ny = data[j++]; push(ctm, x, y, nx, ny); x = nx; y = ny; }
        else if (op === DRAW.quad) { j += 2; const nx = data[j++], ny = data[j++]; push(ctm, x, y, nx, ny); x = nx; y = ny; }
        else if (op === DRAW.close) { if (x !== sx || y !== sy) push(ctm, x, y, sx, sy); x = sx; y = sy; }
        else break;
      }
    }
  }
  return out.slice(0, n * 4);
}
