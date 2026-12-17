import { PAPER } from "@/lib/paint/colors";

/**
 * Eksport arkusza (plan końcowy P5): podkład z nakładką (trasy, symbole, pomiary, znaczniki) jako PNG w rozdzielczości
 * podkładu albo PDF z tym obrazem (leniwy jsPDF). Ładowany dopiero przy eksporcie.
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
}

const VAR_RE = /var\((--[a-z0-9-]+)\)/gi;

/** Tylko w atrybutach koloru — tekst znacznika (np. od innego urządzenia) z „var(--x)” zostaje dosłowny. */
const COLOR_ATTR_RE = /(?<=<[^>]*\s)(fill|stroke|style|stop-color)="([^"]*)"/g;

function resolveVars(svg: string): string {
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

/** Arkusz jako PNG w rozdzielczości podkładu. */
export async function planPng({ base, imageW, imageH, overlay }: PlanExportInput): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = base.width;
  canvas.height = base.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Brak płótna");
  try {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(base, 0, 0);
    const img = overlay ? await overlayImage(overlay, canvas.width, canvas.height, imageW, imageH) : null;
    if (img) ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    if (!blob) throw new Error("Za mało pamięci na eksport");
    return blob;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

/** Arkusz jako PDF: jedna strona w proporcjach planu z obrazem PNG. */
export async function planPdf(input: PlanExportInput, title: string): Promise<Blob> {
  const png = await planPng(input);
  const { default: jsPDF } = await import("jspdf");
  const w = input.base.width, h = input.base.height;
  const doc = new jsPDF({ orientation: w >= h ? "landscape" : "portrait", unit: "px", format: [w, h], hotfixes: ["px_scaling"] });
  doc.setProperties({ title });
  doc.addImage(new Uint8Array(await png.arrayBuffer()), "PNG", 0, 0, w, h);
  return doc.output("blob");
}

/** Bezpieczna nazwa pliku z nazwy analizy. */
export const exportName = (name: string, ext: "png" | "pdf") => `${(name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "plan").slice(0, 80)}.${ext}`;
