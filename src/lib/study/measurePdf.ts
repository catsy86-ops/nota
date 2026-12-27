import { dateDmy } from "@/lib/dateFormat";
import { PDF_TYPE } from "@/lib/pdfType";
import { STALE_SIGNATURE } from "./handover";
import { MEASURE_NOTICE, type MeasureProtocol } from "./measure";
import { PdfWriter, pdfFileName, type PdfColumn, type PdfPhoto } from "./pdfWriter";

/** Protokół pomiarów instalacji elektrycznej jako PDF — układ jak protokół odbioru (`handoverPdf.ts`). */

export const measurePdfName = (site: string) => pdfFileName("Protokol pomiarow", site);

/** Jednostki słownie: czcionka dokumentów nie ma znaku „Ω” (`pdfText` w `pdfWriter.ts`). */
const MEASURE_COLUMNS: PdfColumn[] = [
  { header: "Lp.", width: 7 },
  { header: "Obwód", width: 34 },
  { header: "Zabezpie- czenie", width: 17 },
  { header: "Ciągłość PE [omy]", width: 16, align: "right" },
  { header: "Izolacja [megaomy]", width: 18, align: "right" },
  { header: "Pętla zwarcia [omy]", width: 16, align: "right" },
  { header: "Typ RCD", width: 10 },
  { header: "Prąd RCD [mA]", width: 15, align: "right" },
  { header: "Czas RCD [ms]", width: 15, align: "right" },
  { header: "Biegunowość", width: 19 },
  { header: "Ocena", width: 16 },
];

export async function buildMeasurePdf(p: MeasureProtocol, opts: { company: string; signatureDataUrl?: string; photos?: PdfPhoto[]; footer?: string }): Promise<Blob> {
  const w = await PdfWriter.create();
  w.header(opts.company, "Protokół pomiarów instalacji elektrycznej");
  w.line(p.site, PDF_TYPE.heading, "bold");
  if (p.address) w.line(`Adres: ${p.address}`);
  if (p.investor) w.line(`Inwestor: ${p.investor}`);
  w.line(`Data pomiarów: ${p.date}`);
  w.line(`Układ sieci: ${p.grid}`);
  w.line(`Napięcie próby izolacji: ${p.isoVolts}`);
  w.line(`Wynik oględzin: ${p.visual}`);

  w.heading("Wyniki pomiarów");
  w.gap(2);
  w.table(MEASURE_COLUMNS, p.rows);
  w.line("Ocenę wpisała osoba wykonująca pomiary. Kreska oznacza brak wpisu.", PDF_TYPE.small);

  if (p.notes.length > 0) {
    w.heading("Uwagi do obwodów");
    for (const n of p.notes) w.line(n, PDF_TYPE.body, "normal", 2);
  }

  w.heading("Osoba wykonująca pomiary");
  w.line(`Imię i nazwisko: ${p.person}`);
  w.line(`Numer uprawnień: ${p.license}`);
  w.line(`Miernik: ${p.meter}`);
  w.gap(2);
  w.line(MEASURE_NOTICE, PDF_TYPE.small);

  const sig = p.signature;
  const signed = sig
    ? { dataUrl: opts.signatureDataUrl, caption: `${sig.name || "bez imienia"}, ${dateDmy(sig.at)}${opts.signatureDataUrl ? "" : " (obraz podpisu niedostępny)"}${p.signatureStale ? ` — ${STALE_SIGNATURE}` : ""}` }
    : undefined;
  w.signatures(["Inwestor", "Osoba z uprawnieniami"], signed);
  if (opts.photos?.length) {
    w.heading("Zdjęcia miernika");
    w.photos(opts.photos);
  }
  return w.finish(opts.footer);
}
