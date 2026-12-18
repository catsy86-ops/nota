import { PAPER } from "@/lib/paint/colors";
import { detailTiles, tilePixels, tilesFor, type TileSource } from "@/lib/plans/render/tiles";

/**
 * Eksport arkusza (plan końcowy P5, Fala 0.2): podkład z nakładką (trasy, symbole, pomiary, znaczniki) jako PNG w wybranej
 * rozdzielczości (`exportResolution.ts`) albo PDF z tym obrazem (leniwy jsPDF). Ładowany dopiero przy eksporcie.
 *
 * Powyżej rozdzielczości podkładu obraz składa się z ostrych kafli źródła (`TileSource`: PDF, DXF, oryginał rastra) po
 * 2048 px — te same, z których rysuje edytor, tylko większe. PDF z analizy PDF ma wymiar arkusza w punktach, więc
 * wydrukowany w 100 % zachowuje skalę rysunku.
 *
 * Nakładka to SVG z edytora: klon grupy `plan-overlay` w układzie obrazu. Kolory z tokenów (`var(--…)`) zamieniamy na
 * wartości odczytane z CSS — obraz SVG wczytany jako plik nie widzi stylów strony. Grubości linii są takie jak w widoku
 * w chwili eksportu (arkusz wygląda jak „Dopasuj do ekranu”).
 */
export interface PlanExportInput {
  base: ImageBitmap;
  /** Wymiary oryginału — układ współrzędnych nakładki. */
  imageW: number;
  imageH: number;
  overlay: SVGGElement | null;
  /** Piksele wyniku na piksel obrazu; bez — rozdzielczość podkładu (jak przed Falą 0.2). */
  scale?: number;
  /** Ostre kafle ponad podkład. */
  detail?: TileSource;
  /** Postęp 0–1 (kafle). */
  onProgress?: (done: number) => void;
}

/** Bok kafla eksportu w pikselach wyniku: mniej wywołań renderu niż kafle 512 px edytora, a płótno kafla wciąż małe (16 MB). */
const EXPORT_TILE_PX = 2048;

const VAR_RE = /var\((--[a-z0-9-]+)\)/gi;

/** Tylko w atrybutach koloru — tekst znacznika (np. od innego urządzenia) z „var(--x)” zostaje dosłowny. */
const COLOR_ATTR_RE = /(?<=<[^>]*\s)(fill|stroke|style|stop-color)="([^"]*)"/g;

/** Wartości `var(--…)` z CSS strony — tylko w atrybutach koloru (eksportowane do testu). */
export function resolveVars(svg: string): string {
  const css = getComputedStyle(document.documentElement);
  return svg.replace(COLOR_ATTR_RE, (_, attr: string, value: string) => `${attr}="${value.replace(VAR_RE, (all, name: string) => css.getPropertyValue(name).trim() || all)}"`);
}

async function overlayImage(overlay: SVGGElement, w: number, h: number, imageW: number, imageH: number): Promise<HTMLImageElement | null> {
  const g = overlay.cloneNode(true) as SVGGElement;
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${imageW} ${imageH}">${resolveVars(new XMLSerializer().serializeToString(g))}</svg>`;
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Kafle źródła w skali `s` narysowane na płótno wyniku; kafel, który się nie udał, zostawia podkład pod spodem. */
async function drawDetail(ctx: CanvasRenderingContext2D, detail: TileSource, s: number, baseRes: number, imageW: number, imageH: number, onProgress?: (done: number) => void): Promise<void> {
  const full = { x: 0, y: 0, w: imageW, h: imageH };
  if (!detailTiles(detail, s, full, baseRes, imageW, imageH)) return;
  // Poziom dokładnie w skali wyniku (ułamkowy — źródła liczą `2 ** z`), najwyżej `maxLevel`: bez renderu 4× większego niż
  // trzeba przy np. 300 DPI (s ≈ 1,04). Bok kafla to 2048 px wyniku, więc krawędzie kafli wypadają na całych pikselach.
  const z = Math.min(detail.maxLevel, Math.log2(s));
  const tiles = tilesFor(z, full, imageW, imageH, EXPORT_TILE_PX / 2 ** z);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  for (const [i, t] of tiles.entries()) {
    // Po kolei: w pamięci jest jeden kafel naraz, a PDF i tak renderuje w jednym wątku.
    const bmp = await detail.tile(t, tilePixels(t)).catch(() => null);
    if (bmp) {
      ctx.drawImage(bmp, t.x * s, t.y * s, t.w * s, t.h * s);
      bmp.close();
    }
    onProgress?.((i + 1) / tiles.length);
  }
}

/** Arkusz jako PNG w skali `scale` (domyślnie rozdzielczość podkładu). */
export async function planPng({ base, imageW, imageH, overlay, scale, detail, onProgress }: PlanExportInput): Promise<Blob> {
  const baseRes = base.width / imageW;
  const s = scale ?? baseRes;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(imageW * s));
  canvas.height = Math.max(1, Math.round(imageH * s));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Brak płótna");
  try {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(base, 0, 0, canvas.width, canvas.height);
    if (detail) await drawDetail(ctx, detail, s, baseRes, imageW, imageH, onProgress);
    const img = overlay ? await overlayImage(overlay, canvas.width, canvas.height, imageW, imageH) : null;
    if (img) ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    if (!blob) throw new Error("Za mało pamięci na eksport");
    return blob;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

/**
 * Arkusz jako PDF: jedna strona z obrazem PNG. `page` — wymiar arkusza w punktach (analiza z PDF), wtedy wydruk w 100 %
 * ma skalę rysunku; bez niego strona w pikselach obrazu, jak dotąd.
 */
export async function planPdf(input: PlanExportInput, title: string, page?: { w: number; h: number }): Promise<Blob> {
  const png = await planPng(input);
  const { default: jsPDF } = await import("jspdf");
  const s = input.scale ?? input.base.width / input.imageW;
  const w = page?.w ?? Math.round(input.imageW * s), h = page?.h ?? Math.round(input.imageH * s);
  const doc = page
    ? new jsPDF({ orientation: w >= h ? "landscape" : "portrait", unit: "pt", format: [w, h] })
    : new jsPDF({ orientation: w >= h ? "landscape" : "portrait", unit: "px", format: [w, h], hotfixes: ["px_scaling"] });
  doc.setProperties({ title });
  doc.addImage(new Uint8Array(await png.arrayBuffer()), "PNG", 0, 0, w, h);
  return doc.output("blob");
}

/** Bezpieczna nazwa pliku z nazwy analizy. */
export const exportName = (name: string, ext: "png" | "pdf") => `${(name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "plan").slice(0, 80)}.${ext}`;
