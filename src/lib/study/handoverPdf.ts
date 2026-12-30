import { handoverPointLine, handoverTitle, noRemarks, remarkMeta, showsPressureTests, signerLabel, STALE_SIGNATURE, type Handover } from "./handover";
import { PdfWriter, pdfFileName, photoPages, sharePdf, signatureDataUrl, type PdfPhoto } from "./pdfWriter";
import { PDF_TYPE } from "@/lib/pdfType";
import { docDate, docPdfWords, docT, type DocLang, type DocText } from "./docLang";

/**
 * P2.5: protokół odbioru jako plik PDF. Układ i czcionka są we wspólnym `pdfWriter.ts`; tu tylko treść.
 * Zdjęcia dostaje od wywołującego jako data URL (bajty są w `imageStore`).
 */

export { photoPages, sharePdf, signatureDataUrl };
export type HandoverPdfPhoto = PdfPhoto;

interface HandoverPdfOptions {
  /** Nazwa firmy z Ustawień Pracy (pusta = bez nagłówka). */
  company: string;
  photos: HandoverPdfPhoto[];
  /** P2.5: pary punktów „przed zakryciem → po montażu”, kolejno przed i po (jedna para = jeden rząd siatki 2×3). */
  pairPhotos?: HandoverPdfPhoto[];
  /** P2.4: obraz podpisu klienta jako data URL (bajty z `imageStore`); brak = puste pola. */
  signatureDataUrl?: string;
  /** B4.4: tekst stopki z odciskiem dokumentu (na każdej stronie); brak = bez stopki. */
  footer?: string;
}

const FILE_PREFIX: Record<DocLang, string> = { pl: "Protokol odbioru", de: "Abnahmeprotokoll", en: "Handover certificate" };
/** Nazwa pliku dla protokołu. */
export const handoverPdfName = (site: string, lang: DocLang = "pl") => pdfFileName(FILE_PREFIX[lang], site);

export async function buildHandoverPdf(h: Handover, opts: HandoverPdfOptions): Promise<Blob> {
  const w = await PdfWriter.create(docPdfWords(h.lang));
  const t = (s: DocText) => docT(h.lang, s);
  const shortDate = (at: number) => docDate(h.lang, at);

  w.header(opts.company, handoverTitle(h, "paper"));
  w.line(h.site, PDF_TYPE.heading, "bold");
  if (h.scope) w.line(`${t("Zakres odbioru")}: ${h.scope.join(", ")}`, PDF_TYPE.body, "bold");
  if (h.address) w.line(`${t("Adres")}: ${h.address}`);
  if (h.investor) w.line(`${t("Inwestor")}: ${h.investor}`);
  if (h.period) w.line(`${t("Okres prac")}: ${h.period}`);
  w.line(`${t("Data protokołu")}: ${h.date}`);

  if (h.work) {
    w.heading(t("Zakres prac z wyceny"));
    for (const x of h.work) w.line(`• ${x}`, PDF_TYPE.body, "normal", 2);
  }

  if (h.stages && h.stages.length > 0) {
    w.heading(t("Zakres prac (etapy)"));
    for (const s of h.stages) w.line(`[${s.done !== undefined ? "x" : " "}] ${s.name}${s.done !== undefined ? ` — ${shortDate(s.done)}` : ""}`, PDF_TYPE.body, "normal", 2);
  }

  if (h.rooms && h.pointsDone) {
    w.heading(`${t("Punkty")} (${h.pointsDone.done}/${h.pointsDone.total} ${t("gotowe")})`);
    for (const r of h.rooms) {
      w.line(r.name, PDF_TYPE.body, "bold", 2);
      for (const p of r.points) w.line(handoverPointLine(p, h.lang), PDF_TYPE.body, "normal", 4);
    }
  }

  if (h.checklist) {
    w.heading(t("Lista kontrolna przed odbiorem"));
    for (const c of h.checklist) w.line(`[${c.done ? "x" : " "}] ${c.item}`, PDF_TYPE.body, "normal", 2);
  }

  if (opts.pairPhotos && opts.pairPhotos.length > 0) {
    w.heading(t("Punkty — przed zakryciem i po montażu"));
    w.photos(opts.pairPhotos);
  }

  if (showsPressureTests(h)) w.heading(t("Próby szczelności"));
  if (showsPressureTests(h) && h.tests.length === 0) w.line(t("Brak protokołów prób w dzienniku."), PDF_TYPE.body, "normal", 2);
  for (const test of h.tests) {
    w.line(`${shortDate(test.at)} ${test.line}`, PDF_TYPE.body, "normal", 2);
    if (test.readings) w.line(`${t("Odczyty")}: ${test.readings}`, PDF_TYPE.table, "normal", 6);
  }

  if (h.slopes.length > 0) {
    w.heading(t("Spadki rur (pomiar orientacyjny z telefonu)"));
    for (const sl of h.slopes) w.line(`${shortDate(sl.at)} ${sl.line}`, PDF_TYPE.body, "normal", 2);
    w.line(t("Czujnik telefonu myli się o ok. 0,1–0,2°; pomiar nie zastępuje poziomicy."), PDF_TYPE.small, "normal", 2);
  }

  w.heading(t("Uwagi (otwarte problemy)"));
  if (h.remarks.length === 0) w.line(noRemarks(h), PDF_TYPE.body, "normal", 2);
  for (const r of h.remarks) {
    const meta = remarkMeta(r, h.lang);
    w.line(`${shortDate(r.at)} ${r.text}${meta.length ? ` (${meta.join(", ")})` : ""}`, PDF_TYPE.body, "normal", 2);
  }

  if (opts.photos.length > 0) {
    w.heading(t("Zdjęcia"));
    w.photos(opts.photos);
  }

  const signed = h.signature
    ? { dataUrl: opts.signatureDataUrl, caption: `${signerLabel(h.signature, h.lang)}, ${shortDate(h.signature.at)}${opts.signatureDataUrl ? "" : ` (${t("obraz podpisu niedostępny")})`}${h.signatureStale ? ` — ${t(STALE_SIGNATURE)}` : ""}` }
    : undefined;
  w.signatures([t("Wykonawca"), t("Inwestor")], signed);
  return w.finish(opts.footer);
}
