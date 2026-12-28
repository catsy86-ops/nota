import { addPdfFonts, PDF_FONT, PDF_TYPE } from "@/lib/pdfType";
import type { BoardSheet } from "./board";
import { pdfFileName, pdfText } from "./pdfWriter";

/**
 * Opis rozdzielnicy do druku (E2): lista obwodów na drzwiczki (A5 albo A4) i paski etykiet pod aparaty. Osobno od
 * `PdfWriter`, bo ten zna tylko A4 z marginesem dokumentu, a tu liczy się format drzwiczek i wymiar modułu w milimetrach.
 */
export type BoardFormat = "a5" | "a4" | "labels";

export const boardPdfName = (site: string, format: BoardFormat) => pdfFileName(format === "labels" ? "Etykiety rozdzielnicy" : "Opis rozdzielnicy", site);

/** Szerokość modułu aparatu na szynie i wysokość paska [mm]. */
export const MODULE_MM = 18;
const LABEL_H = 14;

const BOARD_COLUMNS = [
  { header: "Nr", width: 9 },
  { header: "Obwód", width: 48 },
  { header: "Zabezp.", width: 20 },
  { header: "Przewód", width: 27 },
  { header: "RCD", width: 26 },
] as const;

const LIST = {
  a5: { w: 148, h: 210, margin: 9, size: PDF_TYPE.table },
  a4: { w: 210, h: 297, margin: 15, size: PDF_TYPE.subtitle },
} as const;

type Doc = InstanceType<typeof import("jspdf").default>;

/** Wysokość wiersza pisma w milimetrach. */
const lineH = (pt: number) => pt * 0.45;

function font(doc: Doc, style: "normal" | "bold", size: number) {
  doc.setFont(PDF_FONT, style);
  doc.setFontSize(size);
}

const wrap = (doc: Doc, text: string, width: number) => doc.splitTextToSize(pdfText(text), width) as string[];

function drawList(doc: Doc, sheet: BoardSheet, { w, h, margin, size }: (typeof LIST)["a4" | "a5"]) {
  const width = w - margin * 2;
  const bottom = h - margin - 5;
  const lh = lineH(size);
  const scale = width / BOARD_COLUMNS.reduce((a, c) => a + c.width, 0);
  let y = margin + 5;
  const text = (t: string, style: "normal" | "bold", pt: number) => {
    font(doc, style, pt);
    for (const l of wrap(doc, t, width)) { doc.text(l, margin, y); y += lineH(pt); }
  };
  text("Rozdzielnica", "bold", PDF_TYPE.title);
  text([sheet.site, sheet.address].filter(Boolean).join(", "), "normal", size);
  y += 2;

  const row = (cells: readonly string[], head: boolean) => {
    font(doc, head ? "bold" : "normal", size);
    const lines = cells.map((t, i) => wrap(doc, t, BOARD_COLUMNS[i].width * scale - 2));
    const height = Math.max(...lines.map((l) => l.length)) * lh;
    if (!head && y + height > bottom) { doc.addPage(); y = margin + 5; row(BOARD_COLUMNS.map((c) => c.header), true); font(doc, "normal", size); }
    let x = margin;
    lines.forEach((cell, i) => {
      cell.forEach((l, k) => doc.text(l, x + 1, y + k * lh));
      x += BOARD_COLUMNS[i].width * scale;
    });
    y += height - lh + 1.8;
    doc.setDrawColor(head ? 60 : 190);
    doc.setLineWidth(head ? 0.3 : 0.1);
    doc.line(margin, y, w - margin, y);
    y += lh + 1;
  };
  row(BOARD_COLUMNS.map((c) => c.header), true);
  for (const r of sheet.rows) row(r, false);

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    font(doc, "normal", PDF_TYPE.small);
    doc.text(pdfText(`Stan na ${sheet.date}${pages > 1 ? `, strona ${p} z ${pages}` : ""}`), margin, h - margin);
  }
}

/** Napis etykiety zmniejszany do dwóch wierszy pod numerem; dłuższy jest ucięty z wielokropkiem. */
function fitLabel(doc: Doc, text: string, width: number): { lines: string[]; size: number } {
  for (const size of [7, 6, 5]) {
    font(doc, "normal", size);
    const lines = wrap(doc, text, width);
    if (lines.length <= 2) return { lines, size };
    if (size === 5) return { lines: [lines[0], `${lines[1].replace(/.{1}$/u, "")}…`], size };
  }
  return { lines: [], size: 5 };
}

function drawLabels(doc: Doc, sheet: BoardSheet) {
  const left = 15, right = 195, bottom = 282;
  let y = 20;
  font(doc, "bold", PDF_TYPE.heading);
  doc.text(pdfText(`Etykiety rozdzielnicy: ${sheet.site}`), left, y);
  y += 5;
  font(doc, "normal", PDF_TYPE.small);
  doc.text(pdfText(`Drukuj w skali 100%. Jeden moduł ma ${MODULE_MM} mm.`), left, y);
  y += 5;
  let x = left;
  doc.setDrawColor(120);
  doc.setLineWidth(0.1);
  for (const l of sheet.labels) {
    const w = l.modules * MODULE_MM;
    if (x + w > right + 0.01) { x = left; y += LABEL_H + 4; }
    if (y + LABEL_H > bottom) { doc.addPage(); x = left; y = 20; }
    doc.rect(x, y, w, LABEL_H);
    font(doc, "bold", l.head.length > 6 ? 8 : 11);
    doc.text(wrap(doc, l.head, w - 2)[0] ?? "", x + w / 2, y + 5, { align: "center" });
    const { lines, size } = fitLabel(doc, l.text, w - 2);
    lines.forEach((t, i) => doc.text(t, x + w / 2, y + 8.7 + i * lineH(size), { align: "center" }));
    x += w;
  }
}

export async function buildBoardPdf(sheet: BoardSheet, format: BoardFormat): Promise<Blob> {
  const { default: jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: format === "a5" ? "a5" : "a4" });
  await addPdfFonts(doc);
  if (format === "labels") drawLabels(doc, sheet); else drawList(doc, sheet, LIST[format]);
  return doc.output("blob");
}
