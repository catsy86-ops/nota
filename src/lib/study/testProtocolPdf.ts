import { timeHm } from "@/lib/dateFormat";
import { PDF_TYPE } from "@/lib/pdfType";
import { PdfWriter, pdfFileName, type PdfPhoto } from "./pdfWriter";
import type { TestProtocol } from "./testProtocol";
import { docDate, docDecimals, docName, docPdfWords, docT, type DocLang, type DocText } from "./docLang";

/** P3.1 / P3.2 Protokół próby szczelności jako PDF — układ jak protokół odbioru (`handoverPdf.ts`). */

const FILE_PREFIX: Record<DocLang, string> = { pl: "Protokol proby", de: "Protokoll Dichtheitspruefung", en: "Leak test certificate" };
export const testProtocolPdfName = (site: string, lang: DocLang = "pl") => pdfFileName(FILE_PREFIX[lang], site);

const time = (at: number) => timeHm(new Date(at));

export async function buildTestProtocolPdf(p: TestProtocol, opts: { company: string; photo?: PdfPhoto; signatureDataUrl?: string; footer?: string; lang?: DocLang }): Promise<Blob> {
  const lang = opts.lang ?? "pl";
  const t = (s: DocText) => docT(lang, s);
  const date = (at: number) => docDate(lang, at);
  const w = await PdfWriter.create(docPdfWords(lang));
  w.header(opts.company, docName(lang, p.title));
  w.line(p.site, PDF_TYPE.heading, "bold");
  if (p.address) w.line(`${t("Adres")}: ${p.address}`);
  if (p.investor) w.line(`${t("Inwestor")}: ${p.investor}`);
  w.line(`${t("Data próby")}: ${date(p.at)}, ${time(p.at)}`);
  w.line(`${t("Medium próby")}: ${docName(lang, p.medium)}`);

  w.heading(t("Przebieg próby"));
  for (const [label, value] of p.rows) w.keyValue(docName(lang, label), docDecimals(lang, value));
  if (p.readings) w.line(`${t("Odczyty")}: ${docDecimals(lang, p.readings)}`, PDF_TYPE.table, "normal", 2);

  w.heading(t("Wynik"));
  if (p.result) w.line(`${t("Wynik próby")}: ${docName(lang, p.result)}`, PDF_TYPE.body, "bold");
  else w.line(`${t("Wynik próby")}: ______________________________`, PDF_TYPE.body, "bold");
  if (p.notice) w.line(docName(lang, p.notice), PDF_TYPE.small);
  if (p.notes) { w.gap(1); w.line(`${lang === "pl" ? "Uwagi" : t("Uwagi do próby")}: ${p.notes}`); }

  if (opts.photo) {
    w.heading(t("Manometr"));
    w.photos([opts.photo]);
  }

  // Samo imię to nie podpis (audyt P16): bez obrazu zostaje puste miejsce, a imię stoi przy roli.
  const signed = p.signature
    ? { dataUrl: opts.signatureDataUrl, caption: `${p.signer ?? t("bez imienia")}${p.signedAt !== undefined ? `, ${date(p.signedAt)}` : ""}${!opts.signatureDataUrl ? ` (${t("obraz podpisu niedostępny")})` : ""}` }
    : undefined;
  w.signatures([t("Wykonawca"), p.signer && !p.signature ? `${t("Inwestor / kierownik")}: ${p.signer}` : t("Inwestor / kierownik")], signed);
  return w.finish(opts.footer);
}
