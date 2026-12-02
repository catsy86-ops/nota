import { PDF_TYPE } from "@/lib/pdfType";
import { PdfWriter, pdfFileName, type PdfPhoto } from "./pdfWriter";
import { DIARY_NOTICE, type SiteDiary } from "./siteDiary";
import { WEATHER_CREDIT } from "./weather";

/** P2.4 Dziennik budowy jako PDF — wspólny `PdfWriter` (jak raport dnia i protokół), miniatury zdjęć pod każdym dniem. */

export const siteDiaryPdfName = (site: string) => pdfFileName("Dziennik budowy", site);

export async function buildSiteDiaryPdf(d: SiteDiary, opts: { company: string; photos: ReadonlyMap<string, PdfPhoto>; footer?: string }): Promise<Blob> {
  const w = await PdfWriter.create();
  if (opts.company.trim()) w.line(opts.company.trim(), PDF_TYPE.table, "bold");
  w.line("Dziennik budowy (wykonawcy)", PDF_TYPE.title, "bold");
  w.line(d.site, PDF_TYPE.heading, "bold");
  if (d.address) w.line(`Adres: ${d.address}`);
  if (d.investor) w.line(`Inwestor: ${d.investor}`);
  const counts = [`dni z wpisami: ${d.days.length}`, d.decisions ? `decyzje: ${d.decisions}` : "", d.extraWorks ? `roboty dodatkowe: ${d.extraWorks}` : ""].filter(Boolean);
  w.line(`Okres: ${d.period} · ${counts.join(" · ")}`);
  w.line(DIARY_NOTICE, PDF_TYPE.small);

  if (d.days.length === 0) w.line("Brak wpisów w wybranym okresie.", PDF_TYPE.body, "normal", 2);
  for (const day of d.days) {
    w.heading(day.label);
    if (day.people.length > 0) w.line(`Osoby: ${day.people.join(", ")}`, PDF_TYPE.table, "normal", 2);
    const photos: PdfPhoto[] = [];
    for (const e of day.entries) {
      if (e.mark) w.line(e.mark, PDF_TYPE.body, "bold", 2);
      w.line(`${e.time}  ${e.kind}: ${e.text}${e.by ? ` (${e.by})` : ""}`, PDF_TYPE.body, e.mark ? "bold" : "normal", 2);
      for (const det of e.details) w.line(det, PDF_TYPE.table, "normal", 8);
      for (const ref of e.images) {
        const p = opts.photos.get(ref);
        if (p) photos.push({ ...p, caption: p.caption || e.time });
      }
    }
    if (photos.length > 0) { w.gap(1); w.thumbnails(photos); }
  }
  // P2.6: uznanie autorstwa danych pogodowych (CC BY 4.0), gdy dziennik je zawiera.
  if (d.days.some((day) => day.entries.some((e) => e.details.some((x) => x.startsWith("Pogoda"))))) { w.gap(2); w.line(WEATHER_CREDIT, PDF_TYPE.small); }
  return w.finish(opts.footer);
}
