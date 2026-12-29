import { reportBody, reportTitle, type JournalReport } from "./report";
import { docPdfWords } from "./docLang";
import { PL_WORDS, type DocWords } from "./docWords";
import { PdfWriter, pdfFileName, type PdfPhoto } from "./pdfWriter";
import { PDF_TYPE } from "@/lib/pdfType";

/**
 * P2.5: raport dnia/tygodnia jako PDF. Treść to ta sama co w tekście raportu (`reportBody`):
 * nagłówki `##` → nagłówki PDF, punkty → lista. Zdjęcia z podpisami z raportu.
 */

/** Najwięcej zdjęć w PDF raportu; reszta zostaje w paczce ZIP (jak w protokole). */
export const REPORT_PDF_PHOTOS_MAX = 24;

export function reportPdfName(r: JournalReport, w: DocWords = PL_WORDS): string {
  const prefix = w.t("Raport");
  const title = reportTitle(r, w);
  return pdfFileName(prefix, title.startsWith(`${prefix}: `) ? title.slice(prefix.length + 2) : title);
}

export async function buildReportPdf(r: JournalReport, opts: { company: string; photos: PdfPhoto[]; words?: DocWords }): Promise<Blob> {
  const d = opts.words ?? PL_WORDS;
  const w = await PdfWriter.create(docPdfWords(d.lang));
  w.header(opts.company, reportTitle(r, d));
  w.line(d.period(r.from, r.to), PDF_TYPE.body);
  for (const l of reportBody(r, d).split("\n")) {
    if (l.startsWith("## ")) w.heading(l.slice(3));
    else if (l === "") w.gap(1);
    else if (l.startsWith("- ")) w.line(`• ${l.slice(2)}`, PDF_TYPE.body, "normal", 2);
    else w.line(l);
  }
  if (opts.photos.length > 0) {
    w.heading(d.t("Zdjęcia"));
    w.photos(opts.photos.slice(0, REPORT_PDF_PHOTOS_MAX).map((p) => ({ ...p, caption: p.caption && d.caption(p.caption) })));
  }
  return w.finish();
}
