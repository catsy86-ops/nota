import { dateDmy, timeHm } from "@/lib/dateFormat";
import { PDF_TYPE } from "@/lib/pdfType";
import { PdfWriter, pdfFileName, type PdfPhoto } from "./pdfWriter";
import type { TestProtocol } from "./testProtocol";

/** P3.1 / P3.2 Protokół próby szczelności jako PDF — układ jak protokół odbioru (`handoverPdf.ts`). */

export const testProtocolPdfName = (site: string) => pdfFileName("Protokol proby", site);

const date = (at: number) => dateDmy(new Date(at));
const time = (at: number) => timeHm(new Date(at));

export async function buildTestProtocolPdf(p: TestProtocol, opts: { company: string; photo?: PdfPhoto; signatureDataUrl?: string; footer?: string }): Promise<Blob> {
  const w = await PdfWriter.create();
  if (opts.company.trim()) w.line(opts.company.trim(), PDF_TYPE.table, "bold");
  w.line(p.title, PDF_TYPE.title, "bold");
  w.line(p.site, PDF_TYPE.heading, "bold");
  if (p.address) w.line(`Adres: ${p.address}`);
  if (p.investor) w.line(`Inwestor: ${p.investor}`);
  w.line(`Data próby: ${date(p.at)}, ${time(p.at)}`);
  w.line(`Medium próby: ${p.medium}`);

  w.heading("Przebieg próby");
  for (const [label, value] of p.rows) w.keyValue(label, value);
  if (p.readings) w.line(`Odczyty: ${p.readings}`, PDF_TYPE.table, "normal", 2);

  w.heading("Wynik");
  if (p.result) w.line(`Wynik próby: ${p.result}`, PDF_TYPE.body, "bold");
  else w.line("Wynik próby: ______________________________", PDF_TYPE.body, "bold");
  if (p.notice) w.line(p.notice, PDF_TYPE.small);
  if (p.notes) { w.gap(1); w.line(`Uwagi: ${p.notes}`); }

  if (opts.photo) {
    w.heading("Manometr");
    w.photos([opts.photo]);
  }

  // Samo imię to nie podpis (audyt P16): bez obrazu zostaje puste miejsce, a imię stoi przy roli.
  const signed = p.signature
    ? { dataUrl: opts.signatureDataUrl, caption: `${p.signer ?? "bez imienia"}${p.signedAt !== undefined ? `, ${date(p.signedAt)}` : ""}${!opts.signatureDataUrl ? " (obraz podpisu niedostępny)" : ""}` }
    : undefined;
  w.signatures(["Wykonawca", p.signer && !p.signature ? `Inwestor / kierownik: ${p.signer}` : "Inwestor / kierownik"], signed);
  return w.finish(opts.footer);
}
