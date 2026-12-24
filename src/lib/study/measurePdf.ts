import { dateDmy } from "@/lib/dateFormat";
import { PDF_TYPE } from "@/lib/pdfType";
import { STALE_SIGNATURE } from "./handover";
import { MEASURE_NOTICE, type MeasureProtocol } from "./measure";
import { PdfWriter, pdfFileName, type PdfColumn } from "./pdfWriter";

/** Protokół pomiarów instalacji elektrycznej jako PDF — układ jak protokół odbioru (`handoverPdf.ts`). */

export const measurePdfName = (site: string) => pdfFileName("Protokol pomiarow", site);

/** Jednostki słownie: czcionka dokumentów nie ma znaku „Ω” (wyszłaby pusta kratka). */
const MEASURE_COLUMNS: PdfColumn[] = [
  { header: "Lp.", width: 7 },
  { header: "Obwód", width: 42 },
  { header: "Zabezpie- czenie", width: 17 },
  { header: "Ciągłość PE [omy]", width: 16, align: "right" },
  { header: "Izolacja [megaomy]", width: 18, align: "right" },
  { header: "Pętla zwarcia [omy]", width: 16, align: "right" },
  { header: "Prąd RCD [mA]", width: 15, align: "right" },
  { header: "Czas RCD [ms]", width: 15, align: "right" },
  { header: "Biegunowość", width: 19 },
  { header: "Ocena", width: 16 },
];

/** Znaki, których nie ma w czcionce, a elektryk je wpisze w nazwie, uwadze albo mierniku. */
const pdfText = (s: string) => s.replace(/[\u03A9\u2126]/g, "om").replace(/[\u0394\u2206]/g, "d").replace(/\u2264/g, "<=").replace(/\u2265/g, ">=").replace(/\u03BC/g, "\u00B5");

export async function buildMeasurePdf(p: MeasureProtocol, opts: { company: string; signatureDataUrl?: string; footer?: string }): Promise<Blob> {
  const w = await PdfWriter.create();
  // Odstęp, bo `line` przesuwa o własny rozmiar pisma, a wyższy tytuł zachodziłby na nazwę firmy.
  if (opts.company.trim()) { w.line(opts.company.trim(), PDF_TYPE.table, "bold"); w.gap(2.5); }
  w.line("Protokół pomiarów instalacji elektrycznej", PDF_TYPE.title, "bold");
  w.line(p.site, PDF_TYPE.heading, "bold");
  if (p.address) w.line(`Adres: ${p.address}`);
  if (p.investor) w.line(`Inwestor: ${p.investor}`);
  w.line(`Data pomiarów: ${p.date}`);

  w.heading("Wyniki pomiarów");
  w.gap(2);
  w.table(MEASURE_COLUMNS, p.rows.map((r) => r.map(pdfText)));
  w.line("Ocenę wpisała osoba wykonująca pomiary. Kreska oznacza brak wpisu.", PDF_TYPE.small);

  if (p.notes.length > 0) {
    w.heading("Uwagi do obwodów");
    for (const n of p.notes) w.line(pdfText(n), PDF_TYPE.body, "normal", 2);
  }

  w.heading("Osoba wykonująca pomiary");
  w.line(`Imię i nazwisko: ${pdfText(p.person)}`);
  w.line(`Numer uprawnień: ${pdfText(p.license)}`);
  w.line(`Miernik: ${pdfText(p.meter)}`);
  w.gap(2);
  w.line(MEASURE_NOTICE, PDF_TYPE.small);

  const sig = p.signature;
  const signed = sig
    ? { dataUrl: opts.signatureDataUrl, caption: `${sig.name || "bez imienia"}, ${dateDmy(sig.at)}${opts.signatureDataUrl ? "" : " (obraz podpisu niedostępny)"}${p.signatureStale ? ` — ${STALE_SIGNATURE}` : ""}` }
    : undefined;
  w.signatures(["Inwestor", "Osoba z uprawnieniami"], signed);
  return w.finish(opts.footer);
}
