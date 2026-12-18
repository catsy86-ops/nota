import { imageStore } from "@/lib/imageStore";
import { PAPER } from "@/lib/paint/colors";
import { PLAN_DXF_BYTES_MAX, type DxfSource, type PlanCalibration } from "../model";
import { PlanImportError, storePlanRaster, type ImportedPlan } from "../imageImport";
import { sniffVector, VECTOR_HEAD_BYTES } from "../vectorSniff";
import { parseDxfBytes, rememberDxf, type ParseOptions } from "./dxfClient";
import { drawDxf, hiddenLayers } from "./dxfDraw";
import { INSUNITS_METERS, type DxfResult } from "./parse";

/**
 * Import planu z DXF (plan końcowy P6): parsowanie w workerze, raster zasięgu rysunku (widoczne warstwy, dłuższy bok do
 * 8192 px, do 16 MP — jak strona PDF) jako zwykły obraz analizy, plik DXF w magazynie jako źródło (`x␁pid`, kind `dxf`).
 * Skala z `$INSUNITS` (mm, cm, m, cal, stopa) — kalibracja gotowa od razu.
 *
 * Fala 0.3: `onProgress` (parsowanie to 85 %, raster i zapis — reszta), `signal` przerywa parsowanie (zamyka Worker)
 * i jest sprawdzany przed zapisem rastra i przed zapisem pliku — przerwanie zostawia najwyżej raster do zwykłego
 * odśmiecania. Wynik parsowania trafia od razu do pamięci rysunków (`rememberDxf`: sesja i IndexedDB), więc pierwsze
 * otwarcie edytora nie parsuje drugi raz.
 */
const RASTER_SIDE_MAX = 8192;
const RASTER_PIXELS_MAX = 16_000_000;

export interface DxfImport extends ImportedPlan {
  source: DxfSource;
  /** Kalibracja z jednostek rysunku (gdy plik je podaje). */
  calibration: Omit<PlanCalibration, "at"> | null;
  layers: number;
  warnings: string[];
}

function render(r: DxfResult): HTMLCanvasElement {
  const W = r.maxX - r.minX || 1, H = r.maxY - r.minY || 1;
  const k = Math.min(RASTER_SIDE_MAX / Math.max(W, H), Math.sqrt(RASTER_PIXELS_MAX / (W * H)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(W * k));
  canvas.height = Math.max(1, Math.floor(H * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PlanImportError("pdf-render");
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawDxf(ctx, r, hiddenLayers(r, null), { k, ox: 0, oy: 0, w: canvas.width, h: canvas.height }, 1.5);
  return canvas;
}

export async function importDxfFile(file: File, { signal, onProgress }: ParseOptions = {}): Promise<DxfImport> {
  if (file.size > PLAN_DXF_BYTES_MAX) throw new PlanImportError("dxf-size");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (sniffVector(bytes.subarray(0, VECTOR_HEAD_BYTES)) !== "dxf") throw new PlanImportError("dxf-invalid");
  let r: DxfResult;
  try {
    r = await parseDxfBytes(bytes, { signal, onProgress: onProgress && ((f) => onProgress(f * 0.85)) });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new PlanImportError("pdf-timeout");
  }
  if (!r.segs.some((s) => s.length) && r.texts.length === 0) throw new PlanImportError("dxf-empty");
  signal?.throwIfAborted();
  const canvas = render(r);
  onProgress?.(0.9);
  let png: Blob | null;
  try {
    png = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
  } finally {
    canvas.width = canvas.height = 0;
  }
  if (!png) throw new PlanImportError("pdf-render");
  signal?.throwIfAborted();
  const raster = await storePlanRaster(png, "image/png");
  signal?.throwIfAborted();
  let ref: string;
  try {
    ref = await imageStore.putBytes(bytes, "application/dxf");
  } catch {
    throw new PlanImportError("storage");
  }
  rememberDxf(ref, r);
  onProgress?.(1);
  const w = r.maxX - r.minX || 1, h = r.maxY - r.minY || 1;
  const unit = INSUNITS_METERS[r.insunits];
  return {
    ...raster,
    source: { kind: "dxf", ref, size: bytes.length, minX: r.minX, minY: r.minY, w, h, units: r.insunits },
    calibration: unit && w * unit <= 10_000 ? { a: { x: 0, y: 0 }, b: { x: raster.image.w, y: 0 }, meters: Math.round(w * unit * 1000) / 1000 } : null,
    layers: r.layers.length,
    warnings: r.warnings,
  };
}
