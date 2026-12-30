import { clientSiteName } from "./clientSiteName";
import { round2 } from "./billing";
import { itemClientPrice, itemClientTotal, QUOTE_KIND_LABEL, QUOTE_KINDS, jobCurrency, jobDue, jobPayable, quoteSummary, signatureConfirmsWork, signatureValidFor, type Job, type JobInvoiced } from "./jobs";
import { effectiveValidUntil } from "./quoteDoc";
import { PdfWriter, pdfFileName, type PdfColumn } from "./pdfWriter";
import type { SiteSignature } from "./signature";
import { PDF_TYPE } from "@/lib/pdfType";
import { docDate, docPdfWords, type DocText } from "./docLang";
import { PL_WORDS, type DocWords } from "./docWords";

/**
 * H3.4 / plan wycen i klientów 3.4: wycena zlecenia własnego jako PDF dla klienta — numer, daty, dane klienta, tabela
 * pozycji, rabat, VAT, uwagi i warunki, miejsce na podpis (z obrazem podpisu klienta, gdy jest ważny dla obecnej treści,
 * 3.6). Ceny materiału już z marżą — marży osobno klient nie widzi. Bez numeru faktury (faktura to osobny dokument, `ksef/`).
 */

export const jobPdfName = (site: string, d: DocWords = PL_WORDS) => pdfFileName(d.t("Wycena"), clientSiteName(site));
export const jobDonePdfName = (site: string, d: DocWords = PL_WORDS) => pdfFileName(d.t("Potwierdzenie wykonania"), clientSiteName(site));

const signatureCaption = (d: DocWords, sig: SiteSignature, image: boolean) =>
  `${sig.name || d.t("klient")}, ${docDate(d.lang, sig.at)}${image ? "" : ` (${d.t("obraz podpisu niedostępny")})`}`;

interface PdfClient {
  name?: string;
  nip?: string;
  address?: string;
  phone?: string;
}

/** Kwoty w walucie zlecenia, w zapisie języka dokumentu. */
const moneyOf = (job: Pick<Job, "doc">, d: DocWords) => (amount: number) => d.money(amount, jobCurrency(job));

type SummaryRow = { label: string; value: string };

/** Podsumowanie wyceny: wiersze pośrednie (suma pozycji i rabat, rozbicie VAT — gdy są) oraz wiersz „do zapłaty” osobno. */
export function summaryParts(job: Pick<Job, "items" | "margin" | "doc">, d: DocWords = PL_WORDS): { detail: SummaryRow[]; total: SummaryRow } {
  const s = quoteSummary(job);
  const money = moneyOf(job, d);
  const detail: SummaryRow[] = [];
  const vatMode = job.doc?.vatMode;
  if (s.discount > 0) {
    detail.push({ label: `${d.t("Suma pozycji")}${vatMode === "gross" ? ` (${d.t("brutto")})` : vatMode === "net" ? ` (${d.t("netto")})` : ""}`, value: money(s.subtotal) });
    detail.push({ label: `${d.t("Rabat")} ${d.num(job.doc?.discount ?? 0)}%`, value: `−${money(s.discount)}` });
  }
  if (s.net !== undefined && s.vat !== undefined) {
    detail.push({ label: d.t(vatMode === "gross" ? "w tym netto" : "Razem netto"), value: money(s.net) });
    detail.push({ label: `${vatMode === "gross" ? `${d.t("w tym")} ` : ""}${d.t("VAT")} ${s.vatRate}%`, value: money(s.vat) });
  }
  return { detail, total: { label: d.t(s.net !== undefined ? "Razem brutto do zapłaty" : "Razem"), value: money(s.payable) } };
}

/** Wiersze zaliczki na wycenie: żądana kwota i to, co zostaje do zapłaty po niej; nic, gdy zaliczki nie ma. */
export function depositRows(job: Pick<Job, "items" | "margin" | "doc">, d: DocWords = PL_WORDS): { label: string; value: string }[] {
  const deposit = job.doc?.deposit;
  if (!deposit) return [];
  const payable = quoteSummary(job).payable;
  const money = moneyOf(job, d);
  return [
    { label: d.t("Zaliczka przed rozpoczęciem prac"), value: money(Math.min(deposit, payable)) },
    { label: d.t("Pozostało po zaliczce"), value: money(Math.max(0, round2(payable - deposit))) },
  ];
}

/** Dane firmy z `companyHeader`: nazwa, pod nią adres, NIP i telefon. */
const companyLines = (company: string) => company.split("\n").map((l) => l.trim()).filter(Boolean);

const noteLines = (notes: string) => notes.split("\n").map((l) => l.trim()).filter(Boolean);

export async function buildJobPdf(
  job: Job,
  card: { name: string; address: string; investor: string; phone?: string; signature?: SiteSignature },
  opts: { company: string; today: string; client?: PdfClient; signatureDataUrl?: string; account?: string; words?: DocWords },
): Promise<Blob> {
  const d = opts.words ?? PL_WORDS;
  const money = moneyOf(job, d);
  const w = await PdfWriter.create(docPdfWords(d.lang));
  const doc = job.doc;
  w.header("", d.t("Wycena"));
  if (doc?.number) w.line(`${d.t("Nr")} ${doc.number}`, PDF_TYPE.subtitle, "bold");
  const validUntil = effectiveValidUntil(doc);
  w.line(`${d.t("Data wystawienia")}: ${d.dayFull(doc?.issued ?? opts.today)}${validUntil ? `   ·   ${d.t("Ważna do")}: ${d.dayFull(validUntil)}` : ""}`);

  const c = opts.client;
  const forName = c?.name || card.investor;
  const phone = c?.phone || card.phone;
  w.parties([
    { label: d.t("Wykonawca"), lines: companyLines(opts.company) },
    { label: d.t("Klient"), lines: forName ? [forName, c?.address ?? "", c?.nip ? `NIP: ${c.nip}` : "", phone ? `${d.t("Tel.")} ${phone}` : ""].filter(Boolean) : [] },
  ]);
  w.line(clientSiteName(card.name), PDF_TYPE.heading, "bold");
  if (card.address) w.line(`${d.t("Miejsce wykonania")}: ${card.address}`);

  if (job.scope) {
    w.heading(d.t("Zakres prac"));
    w.line(job.scope, PDF_TYPE.body, "normal", 2);
  }

  w.heading(d.t("Pozycje"));
  if (job.items.length === 0) {
    w.line(d.t("Brak pozycji wyceny."), PDF_TYPE.body, "normal", 2);
  } else {
    const tag = doc?.vatMode === "net" ? ` ${d.t("netto")}` : doc?.vatMode === "gross" ? ` ${d.t("brutto")}` : "";
    const cols: PdfColumn[] = [
      { header: d.t("Lp."), width: 6 },
      { header: d.t("Nazwa"), width: 44 },
      { header: d.t("Ilość"), width: 11, align: "right" },
      { header: d.t("J.m."), width: 9 },
      { header: `${d.t("Cena")}${tag}`, width: 16, align: "right" },
      { header: `${d.t("Wartość")}${tag}`, width: 18, align: "right" },
    ];
    // Robocizna przed materiałem, w obrębie rodzaju kolejność z wyceny; rodzaj w nawiasie przy nazwie, gdy są oba.
    const ordered = QUOTE_KINDS.flatMap((k) => job.items.filter((i) => i.kind === k));
    const both = new Set(job.items.map((i) => i.kind)).size > 1;
    w.table(cols, ordered.map((i, n) => [
      String(n + 1),
      both ? `${d.item(i.name)} (${d.t(QUOTE_KIND_LABEL[i.kind].toLowerCase() as DocText)})` : d.item(i.name),
      d.num(i.qty),
      d.unit(i.unit),
      money(itemClientPrice(i, job.margin)),
      money(itemClientTotal(i, job)),
    ]));
  }

  w.gap(3);
  const { detail, total: grand } = summaryParts(job, d);
  for (const r of detail) w.keyValue(r.label, r.value);
  w.total(grand.label, grand.value);
  const deposit = depositRows(job, d);
  for (const r of deposit) w.keyValue(r.label, r.value);
  if (deposit.length > 0 && opts.account) w.line(`${d.t("Konto do wpłaty zaliczki")}: ${opts.account}`);

  if (doc?.notes) {
    w.heading(d.t("Uwagi i warunki"));
    for (const l of noteLines(doc.notes)) w.line(l, PDF_TYPE.body, "normal", 2);
  }

  // Podpis sprzed ostatniej zmiany wyceny nie trafia pod nową treść — zostaje puste pole do podpisu długopisem.
  const sig = signatureValidFor(job, card.signature) ? card.signature : undefined;
  w.heading(d.t("Akceptacja wyceny"));
  w.signatures([d.t("Wykonawca"), d.t("Klient")], sig
    ? { dataUrl: opts.signatureDataUrl, caption: signatureCaption(d, sig, !!opts.signatureDataUrl) }
    : undefined);
  return w.finish();
}

/**
 * H3.5: potwierdzenie wykonania fuchy dla klienta — zakres, pozycje, kwota i podpis klienta z karty
 * (`SiteCard.signature`, ten sam co na protokole, P2.4). Bez faktury (H-3). Podpis tylko jako obraz
 * w PDF — tekst nie powtarza nic poza imieniem i datą.
 */
export async function buildJobDonePdf(
  job: Job,
  card: { name: string; address: string; investor: string; phone?: string; signature?: SiteSignature },
  /** `invoiced` — wpłaty do faktur i kwota po korekcie: PDF pokazuje to samo „do zapłaty” co ekran (audyt P11). */
  opts: { company: string; today: string; signatureDataUrl?: string; invoiced?: JobInvoiced; account?: string; words?: DocWords },
): Promise<Blob> {
  const d = opts.words ?? PL_WORDS;
  const money = moneyOf(job, d);
  const w = await PdfWriter.create(docPdfWords(d.lang));
  w.header("", d.t("Potwierdzenie wykonania"));
  if (job.doc?.number) w.line(`${d.t("Dotyczy wyceny")} ${job.doc.number}`, PDF_TYPE.body);
  w.line(`${d.t("Data")}: ${d.dayFull(opts.today)}`);
  w.parties([
    { label: d.t("Wykonawca"), lines: companyLines(opts.company) },
    { label: d.t("Klient"), lines: card.investor ? [card.investor] : [] },
  ]);
  w.line(clientSiteName(card.name), PDF_TYPE.heading, "bold");
  if (card.address) w.line(`${d.t("Adres")}: ${card.address}`);
  w.heading(d.t("Wykonane prace"));
  if (job.scope) w.line(job.scope, PDF_TYPE.body, "normal", 2);
  for (const i of job.items) {
    w.line(`${d.t(QUOTE_KIND_LABEL[i.kind] as DocText)}: ${d.item(i.name)}, ${d.num(i.qty)} ${d.unit(i.unit)} = ${money(itemClientTotal(i, job))}`, PDF_TYPE.body, "normal", 2);
  }
  if (!job.scope && job.items.length === 0) w.line(d.t("Zakres jak w zleceniu."), PDF_TYPE.body, "normal", 2);
  w.gap(4);
  const s = quoteSummary(job);
  const finished = job.status === "done" || job.status === "paid";
  const total = jobPayable(job, opts.invoiced);
  const due = finished ? jobDue(job, opts.invoiced) : s.due;
  const paid = Math.round((total - due) * 100) / 100;
  if (total > 0) {
    // Rabat i VAT z wyceny, żeby kwota na potwierdzeniu zgadzała się z wyceną (bez ostatniego wiersza — ten jest niżej).
    for (const r of summaryParts(job, d).detail) w.keyValue(r.label, r.value);
    if (opts.invoiced?.gross !== undefined && total !== s.payable) w.keyValue(d.t("Po uwzględnieniu faktury"), money(total));
    if (due <= 0) w.total(d.t("Zapłacono"), money(total));
    else {
      // Wpłacona zaliczka pomniejsza „do zapłaty” (5.3): klient widzi, co już wpłacił i ile zostało.
      if (paid > 0) { w.keyValue(d.t("Razem"), money(total)); w.keyValue(d.t(paid === s.paid ? "Wpłacono (zaliczka)" : "Wpłacono"), `−${money(paid)}`); }
      w.total(d.t("Do zapłaty"), money(due));
      if (opts.account) w.line(`${d.t("Numer konta")}: ${opts.account}`);
    }
  }
  w.gap(2);
  w.line(d.t("Klient potwierdza wykonanie prac."), PDF_TYPE.body);
  const sig = signatureConfirmsWork(job, card.signature) ? card.signature : undefined;
  // Miejsce na uwagi tylko przy podpisie długopisem: pod podpis z telefonu nikt już nic nie dopisze.
  if (!sig) {
    w.line(`${d.t("Uwagi klienta")}: ${"_".repeat(60)}`, PDF_TYPE.body);
    w.gap(2);
    w.line("_".repeat(74), PDF_TYPE.body);
  }
  w.signatures([d.t("Wykonawca"), d.t("Klient")], sig
    ? { dataUrl: opts.signatureDataUrl, caption: signatureCaption(d, sig, !!opts.signatureDataUrl) }
    : undefined);
  return w.finish();
}
