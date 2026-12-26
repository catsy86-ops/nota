import { PdfWriter, pdfFileName } from "@/lib/study/pdfWriter";
import { money } from "@/lib/study/billing";
import { hasExempt, rateText, computeInvoice, computeLines, type Invoice } from "./invoice";
import { invoiceQrUrl, qrPngDataUrl } from "./qr";
import type { InvoiceBalance } from "./invoiceState";
import type { InvoiceRecord } from "./yInvoices";
import { PDF_TYPE } from "@/lib/pdfType";

/**
 * Wizualizacja faktury w PDF (KSeF Etap 1, ADR-6) — czytelna kopia dla klienta; prawnie obowiązuje plik XML. Zawiera
 * KOD I (adres z NIP, datą i skrótem XML) z numerem KSeF, a dopóki aplikacja go nie zna — z podpisem „OFFLINE”.
 * Ładowana leniwie.
 */

export const invoicePdfName = (number: string) => pdfFileName("Faktura", number);

const zl = (grosze: number) => money(grosze / 100);
const dmy = (key: string) => key.split("-").reverse().join(".");
const PAY_LABEL: Record<number, string> = { 1: "gotówka", 2: "karta", 6: "przelew", 7: "płatność mobilna" };

/** `balance` — saldo z listy faktur; gdy są wpłaty, PDF pokazuje, ile zostało. Bez niego i bez wpłat jest sama kwota faktury. `sent` — oznaczona jako wgrana, numer jeszcze niewpisany. */
export async function buildInvoicePdf(r: InvoiceRecord, ksefNumber?: string, balance?: InvoiceBalance | null, sent = false): Promise<Blob> {
  const inv = r.invoice;
  // Konsument i faktura poza KSeF: kod QR prowadziłby donikąd, a zdanie o XML nic mu nie mówi.
  const outside = !inv.buyer.nip.trim() && !ksefNumber && !sent;
  const t = computeInvoice(inv);
  /** Same pozycje „zw”: podział na netto i brutto nic nie mówi, a tytuł „Faktura VAT” by mylił. */
  const exempt = t.byRate.length > 0 && t.byRate.every((r) => r.rate === "zw");
  const w = await PdfWriter.create();

  const c = inv.correction;
  w.line(c ? "Faktura korygująca" : exempt ? "Faktura" : "Faktura VAT", PDF_TYPE.title, "bold");
  w.line(`Nr ${r.number}`, PDF_TYPE.subtitle, "bold");
  if (!outside && !ksefNumber) w.line(sent ? "Wgrana do KSeF, numer KSeF w potwierdzeniu" : "Niewysłana do KSeF", PDF_TYPE.body, "bold");
  if (c) {
    w.line(`Dotyczy faktury ${c.originalNumber} z dnia ${dmy(c.originalIssueDate)}${c.ksefNumber ? ` (KSeF: ${c.ksefNumber})` : ""}`);
    w.line(`Przyczyna korekty: ${c.reason}`);
  }
  w.line(`Data wystawienia: ${dmy(inv.issueDate)}   ·   Data wykonania usługi: ${dmy(inv.saleDate)}`);

  w.heading("Sprzedawca");
  w.line(inv.seller.name, PDF_TYPE.body, "bold");
  w.line([inv.seller.address1, inv.seller.address2].filter(Boolean).join(", "));
  w.line(`NIP: ${inv.seller.nip}`);

  w.heading("Nabywca");
  w.line(inv.buyer.name, PDF_TYPE.body, "bold");
  if (inv.buyer.address1) w.line([inv.buyer.address1, inv.buyer.address2].filter(Boolean).join(", "));
  if (inv.buyer.nip) w.line(`NIP: ${inv.buyer.nip}`);

  const prices = exempt ? "" : ` (ceny ${inv.priceMode === "gross" ? "brutto" : "netto"})`;
  const lineText = (l: Invoice["lines"][number], i: number, a: { net: number; gross: number }) => {
    const qty = String(l.qtyMilli / 1000).replace(".", ",");
    return `${i + 1}. ${l.name} — ${qty} ${l.unit} × ${zl(l.unitPrice)} = ${zl(inv.priceMode === "gross" ? a.gross : a.net)} (${l.rate === "zw" ? "zw" : `VAT ${rateText(l.rate)}`})`;
  };
  if (c) {
    w.heading(`Przed korektą${prices}`);
    const before = computeLines({ lines: c.linesBefore, priceMode: inv.priceMode });
    c.linesBefore.forEach((l, i) => w.line(lineText(l, i, before.lines[i]), PDF_TYPE.body, "normal", 2));
  }
  w.heading(c ? `Po korekcie${prices}` : `Pozycje${prices}`);
  if (inv.lines.length === 0) w.line("Brak pozycji (faktura anulowana w całości)", PDF_TYPE.body, "normal", 2);
  inv.lines.forEach((l, i) => w.line(lineText(l, i, t.lines[i]), PDF_TYPE.body, "normal", 2));

  w.heading(c ? "Różnica (po korekcie − przed)" : "Podsumowanie");
  for (const g of t.byRate) w.line(g.rate === "zw" ? `Zwolnione z VAT (zw): ${zl(g.gross)}` : `Stawka ${rateText(g.rate)}: netto ${zl(g.net)}, VAT ${zl(g.vat)}, brutto ${zl(g.gross)}`, PDF_TYPE.body, "normal", 2);
  if (inv.exemption && hasExempt(inv)) w.line(`Podstawa zwolnienia z VAT: ${inv.exemption}`, PDF_TYPE.body, "normal", 2);
  // Zlecenie „Zapłacone” zeruje saldo bez zapisanych wpłat: „Wpłacono” i „Pozostało” nie dałyby wtedy kwoty faktury.
  if (!c && balance && balance.paid > 0 && !(balance.settledByJob && balance.paid < balance.gross)) {
    w.line(`Razem brutto: ${zl(t.gross)}`, PDF_TYPE.body, "bold");
    if (balance.gross !== t.gross) w.line(`Razem brutto po korektach: ${zl(balance.gross)}`, PDF_TYPE.body, "bold");
    w.line(`Wpłacono: ${zl(balance.paid)}`);
    w.line(`Pozostało do zapłaty: ${zl(balance.due)}`, PDF_TYPE.subtitle, "bold");
  } else w.line(c ? `Razem różnica: ${zl(t.gross)}` : `Razem do zapłaty: ${zl(t.gross)}`, PDF_TYPE.subtitle, "bold");

  if (inv.payment) {
    w.heading("Płatność");
    const p = inv.payment;
    w.line(`Forma: ${PAY_LABEL[p.form] ?? "inna"}${p.dueDate ? `   ·   Termin: ${dmy(p.dueDate)}` : ""}`);
    if (p.form === 6 && p.account) w.line(`Rachunek: ${p.account}`);
  }
  if (inv.splitPayment) w.line("Mechanizm podzielonej płatności", PDF_TYPE.body, "bold");

  if (outside) return w.finish();

  w.gap(4);
  const url = invoiceQrUrl(r);
  const png = await qrPngDataUrl(url);
  w.ensure(png ? 52 : 14);
  if (png) {
    w.doc.addImage(png, "PNG", 15, w.y, 34, 34);
    w.y += 36;
    w.line(ksefNumber ?? "OFFLINE", PDF_TYPE.small, "bold");
  }
  if (ksefNumber && !png) w.line(`Numer KSeF: ${ksefNumber}`, PDF_TYPE.small, "bold");
  w.line(ksefNumber ? "Kod QR prowadzi do tej faktury w KSeF. Obowiązującą wersją jest faktura w KSeF." : "Kod QR i skrót prowadzą do tej faktury w KSeF po wgraniu pliku XML. Obowiązującą wersją faktury jest plik XML (FA(3)).", PDF_TYPE.small);
  w.line(`SHA-256 pliku XML: ${r.hash}`, PDF_TYPE.small);
  return w.finish();
}
