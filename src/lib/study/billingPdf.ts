import { clientSiteName } from "./clientSiteName";
import { money, type BillingStatement } from "./billing";
import { PdfWriter, pdfFileName } from "./pdfWriter";
import { PDF_TYPE } from "@/lib/pdfType";

/** H3.2: zestawienie należności budowy jako PDF. `st.warnings` to uwagi robocze wykonawcy: widać je na ekranie, nie tutaj (2.10). Układ i czcionka we wspólnym `pdfWriter.ts`. */

export const billingPdfName = (site: string) => pdfFileName("Rozliczenie", clientSiteName(site));

const dmy = (key: string) => key.split("-").reverse().join(".");

export async function buildBillingPdf(site: string, st: BillingStatement, opts: { company: string; today: string; account?: string }): Promise<Blob> {
  const w = await PdfWriter.create();
  w.header(opts.company, "Rozliczenie budowy");
  w.line(clientSiteName(site), PDF_TYPE.heading, "bold");
  w.line(`Stan na ${dmy(opts.today)}`);

  w.heading("Naliczone");
  if (st.lines.length === 0) w.line("Nic jeszcze nie naliczone.", PDF_TYPE.body, "normal", 2);
  for (const l of st.lines) w.line(`${l.label}: ${l.detail} = ${money(l.amount)}`, PDF_TYPE.body, "normal", 2);
  w.line(`Razem: ${money(st.accrued)}`, PDF_TYPE.body, "bold", 2);

  w.heading("Otrzymane");
  if (st.payments.length === 0) w.line("Brak wpłat.", PDF_TYPE.body, "normal", 2);
  for (const p of st.payments) w.line(`${dmy(p.day)}: ${money(p.amount)}${p.note ? ` (${p.note})` : ""}`, PDF_TYPE.body, "normal", 2);
  if (st.payments.length > 0) w.line(`Razem: ${money(st.paid)}`, PDF_TYPE.body, "bold", 2);

  w.gap(4);
  w.line(st.due >= 0 ? `Zostało do zapłaty: ${money(st.due)}` : `Nadpłata: ${money(-st.due)}`, PDF_TYPE.subtitle, "bold");
  if (st.due > 0 && opts.account) w.line(`Numer konta: ${opts.account}`);
  return w.finish();
}
