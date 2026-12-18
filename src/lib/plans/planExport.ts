import { PAPER } from "@/lib/paint/colors";
import { needsDetail, type TileSource } from "@/lib/plans/render/tiles";
import { safeLine } from "@/lib/safeText";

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

/**
 * Arkusz na płótnie wyniku (`W`×`H`, skala `s`): bez ostrego źródła — podkład w całości; z nim — kafle 2048 px wyniku po
 * kolei (jeden w pamięci naraz, PDF i tak renderuje w jednym wątku), krawędzie na całych pikselach. Podkład rysujemy
 * tylko pod kaflem, który się nie udał — nie powiększamy go do 24 MP, żeby od razu zakryć kaflami.
 */
async function drawSheet(ctx: CanvasRenderingContext2D, base: ImageBitmap, imageW: number, imageH: number, s: number, detail: TileSource | undefined, onProgress?: (done: number) => void): Promise<void> {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const baseRes = base.width / imageW;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  /** Wycinek podkładu pod prostokątem wyniku. */
  const drawBase = (x: number, y: number, w: number, h: number) => ctx.drawImage(base, (x / W) * base.width, (y / H) * base.height, (w / W) * base.width, (h / H) * base.height, x, y, w, h);
  if (!detail || !(detail.replacesBase || needsDetail(s, baseRes, detail.maxLevel))) { drawBase(0, 0, W, H); return; }
  const cols = Math.ceil(W / EXPORT_TILE_PX), rows = Math.ceil(H / EXPORT_TILE_PX);
  for (let row = 0, done = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++, done++) {
      const x = col * EXPORT_TILE_PX, y = row * EXPORT_TILE_PX;
      const w = Math.min(EXPORT_TILE_PX, W - x), h = Math.min(EXPORT_TILE_PX, H - y);
      const region = { x: x / s, y: y / s, w: w / s, h: h / s };
      const bmp = await detail.render(region, s, { w, h }).catch(() => null);
      if (bmp) {
        ctx.drawImage(bmp, x, y, w, h);
        bmp.close();
      } else drawBase(x, y, w, h);
      onProgress?.((done + 1) / (cols * rows));
    }
  }
}

/** Arkusz jako PNG w skali `scale` (domyślnie rozdzielczość podkładu). */
export async function planPng({ base, imageW, imageH, overlay, scale, detail, onProgress }: PlanExportInput): Promise<Blob> {
  const s = scale ?? base.width / imageW;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(imageW * s));
  canvas.height = Math.max(1, Math.round(imageH * s));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Brak płótna");
  try {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await drawSheet(ctx, base, imageW, imageH, s, detail, onProgress);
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
  const doc = new jsPDF({ orientation: w >= h ? "landscape" : "portrait", unit: page ? "pt" : "px", format: [w, h], ...(page ? {} : { hotfixes: ["px_scaling"] }) });
  doc.setProperties({ title });
  doc.addImage(new Uint8Array(await png.arrayBuffer()), "PNG", 0, 0, w, h);
  return doc.output("blob");
}

/** Bezpieczna nazwa pliku z nazwy analizy. */
export const exportName = (name: string, ext: "png" | "pdf") => `${(safeLine(name.replace(/[\\/:*?"<>|]+/g, " ")) || "plan").slice(0, 80)}.${ext}`;
