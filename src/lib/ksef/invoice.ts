import { cleanAccount } from "@/lib/paymentDetails";
import { isValidNip } from "./nip";
import { stripInvalidXml } from "./xml";

/**
 * Model faktury VAT (KSeF Etap 1, ADR-6) i obliczenia w groszach. Kwoty są liczbami całkowitymi (grosze), nigdy
 * `float`: sumy muszą się zgadzać co do grosza z tym, co trafi do XML FA(3). Ilości mają do 6 miejsc po przecinku
 * jak w schemacie (zapisane jako `qty` w tysięcznych: 1,5 szt. = 1500), ceny jednostkowe w groszach.
 */

/** Stawki obsługiwane w Etapie 1 (czynny podatnik, usługi dla klientów krajowych). `0` = „0 KR” (0% krajowa). */
export const VAT_RATES = [23, 8, 5, 0] as const;
/** Wszystkie stawki, które mogą stać na fakturze; „zw” wymaga podstawy zwolnienia (`Invoice.exemption`). */
export const INVOICE_RATES = [...VAT_RATES, "zw"] as const;
export type VatRate = (typeof INVOICE_RATES)[number];
export const rateText = (rate: VatRate): string => (rate === "zw" ? "zw" : `${rate}%`);
/** Najczęstsza podstawa zwolnienia małej firmy (limit obrotu); użytkownik może wpisać inną. */
export const DEFAULT_EXEMPTION = "art. 113 ust. 1 ustawy o VAT";
export const EXEMPTION_MAX = 256;

export type PriceMode = "net" | "gross";

export interface InvoiceLine {
  name: string;
  /** Jednostka miary, np. „szt.”, „godz.”, „kpl.”. */
  unit: string;
  /** Ilość w tysięcznych (1,5 → 1500). */
  qtyMilli: number;
  /** Cena jednostkowa w groszach — netto albo brutto, zależnie od `Invoice.priceMode`. */
  unitPrice: number;
  rate: VatRate;
}

export interface Party {
  name: string;
  /** NIP bez kresek; pusty u nabywcy konsumenta. */
  nip: string;
  /** Adres w jednym lub dwóch wierszach. */
  address1: string;
  address2?: string;
}

export interface InvoicePayment {
  /** Termin płatności „RRRR-MM-DD”. */
  dueDate?: string;
  /** 1 gotówka, 2 karta, 6 przelew, 7 mobilna. */
  form: 1 | 2 | 6 | 7;
  /** Numer rachunku do przelewu: IBAN albo 26 cyfr (polskie konto) z poprawną sumą kontrolną (`cleanAccount`). */
  account?: string;
}

/**
 * Dane faktury korygującej (RodzajFaktury = KOR). `Invoice.lines` to wtedy stan PO korekcie, a `linesBefore` — stan
 * przed (tak jak na fakturze korygowanej). Sumy na korekcie to różnice „po − przed”, więc mogą być ujemne.
 */
export interface InvoiceCorrection {
  /** Faktura korygowana: numer i data wystawienia (P_2 i P_1 oryginału). */
  originalNumber: string;
  originalIssueDate: string;
  /** Numer KSeF faktury korygowanej, jeśli została wgrana (puste = „poza KSeF”). */
  ksefNumber?: string;
  /** Przyczyna korekty (PrzyczynaKorekty). */
  reason: string;
  /** 1 = skutek w dacie ujęcia faktury pierwotnej (np. błąd), 2 = w dacie wystawienia korekty (np. rabat po sprzedaży). */
  type: 1 | 2;
  linesBefore: InvoiceLine[];
}

export interface Invoice {
  /** Numer faktury nadany przy wystawieniu (P_2), np. „FV/A/2026/11/001”. */
  number: string;
  /** Data wystawienia i data dostawy/wykonania usługi „RRRR-MM-DD”. */
  issueDate: string;
  saleDate: string;
  seller: Party;
  buyer: Party;
  priceMode: PriceMode;
  lines: InvoiceLine[];
  payment?: InvoicePayment;
  /** Przepis, na podstawie którego sprzedaż jest zwolniona z VAT (P_19A); wymagany przy pozycjach „zw”. */
  exemption?: string;
  /** „Mechanizm podzielonej płatności” (P_18A): nabywca płaci VAT na osobny rachunek sprzedawcy. */
  splitPayment?: true;
  /** Tylko faktura korygująca. */
  correction?: InvoiceCorrection;
}

interface RateTotals {
  rate: VatRate;
  net: number;
  vat: number;
  gross: number;
}

interface LineAmounts {
  /** Wartość netto i brutto pozycji (grosze). */
  net: number;
  gross: number;
}

interface InvoiceTotals {
  byRate: RateTotals[];
  net: number;
  vat: number;
  gross: number;
  lines: LineAmounts[];
}

/** Zaokrąglenie do grosza „half away from zero” — jak w obliczeniach podatkowych (nie bankowe). */
export const roundHalfUp = (n: number): number => Math.sign(n) * Math.round(Math.abs(n) + Number.EPSILON);

const rateFraction = (rate: VatRate) => (rate === "zw" ? 0 : rate / 100);
const rateFactor = (rate: VatRate) => 1 + rateFraction(rate);
/** Czy faktura ma pozycje zwolnione z VAT, także w stanie przed korektą. */
export const hasExempt = (inv: Pick<Invoice, "lines" | "correction">): boolean => [...inv.lines, ...(inv.correction?.linesBefore ?? [])].some((l) => l.rate === "zw");

/**
 * Sumy faktury. Pozycje: wartość = ilość × cena (zaokrąglona do grosza). Sumy per stawka:
 * - ceny netto: netto = Σ pozycji, VAT = netto × stawka (zaokrąglony raz na stawkę),
 * - ceny brutto: brutto = Σ pozycji, netto = brutto / (1 + stawka), VAT = brutto − netto.
 * Dzięki temu wartość brutto z cennika (np. 1 230 zł) pozostaje dokładnie taka na fakturze.
 */
export function computeLines(inv: Pick<Invoice, "lines" | "priceMode">): InvoiceTotals {
  const lines: LineAmounts[] = inv.lines.map((l) => {
    const value = roundHalfUp((l.qtyMilli * l.unitPrice) / 1000);
    return inv.priceMode === "net"
      ? { net: value, gross: roundHalfUp(value * rateFactor(l.rate)) }
      : { net: roundHalfUp(value / rateFactor(l.rate)), gross: value };
  });
  const byRate: RateTotals[] = [];
  for (const rate of INVOICE_RATES) {
    const idx = inv.lines.flatMap((l, i) => (l.rate === rate ? [i] : []));
    if (idx.length === 0) continue;
    if (inv.priceMode === "net") {
      const net = idx.reduce((s, i) => s + lines[i].net, 0);
      const vat = roundHalfUp(net * rateFraction(rate));
      byRate.push({ rate, net, vat, gross: net + vat });
    } else {
      const gross = idx.reduce((s, i) => s + lines[i].gross, 0);
      const net = roundHalfUp(gross / rateFactor(rate));
      byRate.push({ rate, net, vat: gross - net, gross });
    }
  }
  return {
    byRate, lines,
    net: byRate.reduce((s, r) => s + r.net, 0),
    vat: byRate.reduce((s, r) => s + r.vat, 0),
    gross: byRate.reduce((s, r) => s + r.gross, 0),
  };
}

/**
 * Sumy faktury do wyświetlenia i XML. Zwykła faktura: `computeLines`. Korekta: sumy per stawka to różnica „po − przed”
 * (wszystkie stawki z obu stanów), a `lines` opisują pozycje po korekcie.
 */
export function computeInvoice(inv: Pick<Invoice, "lines" | "priceMode" | "correction">): InvoiceTotals {
  const after = computeLines(inv);
  if (!inv.correction) return after;
  const before = computeLines({ lines: inv.correction.linesBefore, priceMode: inv.priceMode });
  const byRate: RateTotals[] = [];
  for (const rate of INVOICE_RATES) {
    const a = after.byRate.find((r) => r.rate === rate);
    const b = before.byRate.find((r) => r.rate === rate);
    if (!a && !b) continue;
    byRate.push({ rate, net: (a?.net ?? 0) - (b?.net ?? 0), vat: (a?.vat ?? 0) - (b?.vat ?? 0), gross: (a?.gross ?? 0) - (b?.gross ?? 0) });
  }
  return {
    byRate, lines: after.lines,
    net: after.net - before.net, vat: after.vat - before.vat, gross: after.gross - before.gross,
  };
}

/** Grosze → „1234.50” (kropka, dwa miejsca) do XML. */
export const toDecimal = (grosze: number): string => {
  const sign = grosze < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(grosze));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
};

/** Tysięczne → „1.5” (bez zbędnych zer), do 6 miejsc jak w schemacie. */
export const qtyToDecimal = (milli: number): string => {
  const abs = Math.abs(milli);
  const whole = Math.floor(abs / 1000);
  const frac = String(abs % 1000).padStart(3, "0").replace(/0+$/, "");
  return `${milli < 0 ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
};

// ── walidacja przed wystawieniem ─────────────────────────────────────────────────────────────

const INVOICE_LINES_MAX = 200;
const LINE_NAME_MAX = 256;
/** Nazwa i adres strony w FA(3): do 512 znaków (F-6). */
const PARTY_TEXT_MAX = 512;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const validDate = (s: string) => {
  if (!DATE_RE.test(s) || s < "2025-09-01" || s > "2049-12-31") return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

export interface InvoiceProblem {
  field: string;
  message: string;
}

export const KSEF_NUMBER_RE = /^([1-9]((\d[1-9])|([1-9]\d))\d{7}|M\d{9}|[A-Z]{3}\d{7})-(20[2-9][0-9]|2[1-9][0-9]{2}|[3-9][0-9]{3})(0[1-9]|1[0-2])(0[1-9]|[1-2][0-9]|3[0-1])-([0-9A-F]{6})-?([0-9A-F]{6})-([0-9A-F]{2})$/;

/** Pusty po odrzuceniu znaków, których XML nie dopuszcza — taki tekst zostawiłby na fakturze puste pole. */
const blank = (s: string) => !stripInvalidXml(s).trim();

function checkLines(list: InvoiceLine[], prefix: string, add: (field: string, message: string) => void): void {
  if (list.length > INVOICE_LINES_MAX) add("lines", `Najwyżej ${INVOICE_LINES_MAX} pozycji.`);
  list.forEach((l, i) => {
    const at = `${prefix}pozycja ${i + 1}`.replace(/^./, (ch) => ch.toUpperCase());
    if (blank(l.name) || l.name.length > LINE_NAME_MAX) add(`lines.${i}.name`, `${at}: nazwa (do ${LINE_NAME_MAX} znaków).`);
    if (blank(l.unit)) add(`lines.${i}.unit`, `${at}: jednostka.`);
    if (!Number.isInteger(l.qtyMilli) || l.qtyMilli <= 0 || l.qtyMilli > 1e12) add(`lines.${i}.qty`, `${at}: ilość większa od zera.`);
    if (!Number.isInteger(l.unitPrice) || l.unitPrice < 0 || l.unitPrice > 1e13) add(`lines.${i}.price`, `${at}: cena nieujemna.`);
    // Iloczyn ilości (w tysięcznych) i ceny w groszach musi mieścić się w liczbie całkowitej JS — inaczej kwoty by się zaokrągliły.
    else if (Number.isInteger(l.qtyMilli) && l.qtyMilli > 0 && l.qtyMilli * l.unitPrice > Number.MAX_SAFE_INTEGER) add(`lines.${i}.price`, `${at}: wartość pozycji jest zbyt duża.`);
    if (!INVOICE_RATES.includes(l.rate)) add(`lines.${i}.rate`, `${at}: nieobsługiwana stawka VAT.`);
  });
}

const POSTCODE_RE = /\d{2}-\d{3}/;

/** Próg obowiązkowej podzielonej płatności w groszach brutto: dopiero powyżej 15 000 zł (art. 108a ust. 1a ustawy o VAT). */
const SPLIT_PAYMENT_OVER = 1_500_000;

/**
 * Faktura, przy której trzeba rozstrzygnąć podzieloną płatność: dla firmy, z VAT i powyżej progu. Czy usługa jest w załączniku
 * nr 15 (większość robót budowlanych i instalacyjnych), wie wystawiający, więc aplikacja pyta, a nie zaznacza sama.
 */
export function splitPaymentApplies(inv: Pick<Invoice, "buyer" | "lines" | "priceMode">): boolean {
  if (!inv.buyer.nip.trim()) return false;
  const t = computeInvoice(inv);
  return t.vat > 0 && t.gross > SPLIT_PAYMENT_OVER;
}

/**
 * Braki, które nie blokują wystawienia, ale na niezmiennej fakturze zostałyby na zawsze: użytkownik widzi je przed
 * wystawieniem i decyduje. Osobno od `validateInvoice`, bo ta działa też przy zapisie i nie może odrzucać starszych faktur.
 */
export function invoiceGaps(inv: Omit<Invoice, "number">): InvoiceProblem[] {
  const p: InvoiceProblem[] = [];
  const { buyer, seller, payment } = inv;
  if (blank(buyer.address1) && blank(buyer.address2 ?? "")) p.push({ field: "buyer.address", message: "Brak adresu nabywcy." });
  if (blank(seller.address2 ?? "") && !POSTCODE_RE.test(seller.address1)) p.push({ field: "seller.address2", message: "Brak kodu pocztowego i miejscowości sprzedawcy." });
  if (payment?.form === 6 && !payment.account) p.push({ field: "payment.account", message: "Płatność przelewem, ale bez numeru konta." });
  if (!inv.splitPayment && splitPaymentApplies(inv)) p.push({ field: "splitPayment", message: "Faktura dla firmy powyżej 15 000 zł bez dopisku „mechanizm podzielonej płatności”. Przy robotach budowlanych jest zwykle obowiązkowy." });
  return p;
}

/** Lista problemów blokujących wystawienie; pusta = faktura jest poprawna formalnie. */
export function validateInvoice(inv: Invoice): InvoiceProblem[] {
  const p: InvoiceProblem[] = [];
  const add = (field: string, message: string) => p.push({ field, message });
  if (blank(inv.number) || inv.number.length > 256) add("number", "Podaj numer faktury (do 256 znaków).");
  if (!validDate(inv.issueDate)) add("issueDate", "Data wystawienia: RRRR-MM-DD, od 2025-09-01.");
  if (!validDate(inv.saleDate)) add("saleDate", "Data wykonania usługi: RRRR-MM-DD.");
  if (blank(inv.seller.name) || inv.seller.name.length > PARTY_TEXT_MAX) add("seller.name", `Podaj nazwę sprzedawcy (do ${PARTY_TEXT_MAX} znaków).`);
  if (!inv.seller.nip.trim()) add("seller.nip", "Wpisz NIP sprzedawcy.");
  else if (!isValidNip(inv.seller.nip)) add("seller.nip", "NIP sprzedawcy jest niepoprawny (10 cyfr, suma kontrolna).");
  if (blank(inv.seller.address1) || inv.seller.address1.length > PARTY_TEXT_MAX || (inv.seller.address2?.length ?? 0) > PARTY_TEXT_MAX) add("seller.address", `Podaj adres sprzedawcy (wiersz do ${PARTY_TEXT_MAX} znaków).`);
  if (blank(inv.buyer.name) || inv.buyer.name.length > PARTY_TEXT_MAX) add("buyer.name", `Podaj nazwę nabywcy (do ${PARTY_TEXT_MAX} znaków).`);
  if (inv.buyer.address1.length > PARTY_TEXT_MAX || (inv.buyer.address2?.length ?? 0) > PARTY_TEXT_MAX) add("buyer.address", `Adres nabywcy: wiersz do ${PARTY_TEXT_MAX} znaków.`);
  if (inv.buyer.nip.trim() && !isValidNip(inv.buyer.nip)) add("buyer.nip", "NIP nabywcy jest niepoprawny. Zostaw puste dla konsumenta.");
  const c = inv.correction;
  if (inv.lines.length === 0 && !c) add("lines", "Dodaj co najmniej jedną pozycję.");
  checkLines(inv.lines, "", add);
  if (c) {
    if (blank(c.originalNumber) || c.originalNumber.length > 256) add("correction.number", "Podaj numer faktury korygowanej.");
    if (!validDate(c.originalIssueDate)) add("correction.date", "Data faktury korygowanej: RRRR-MM-DD.");
    if (c.ksefNumber && !KSEF_NUMBER_RE.test(c.ksefNumber)) add("correction.ksef", "Numer KSeF faktury korygowanej jest niepoprawny.");
    if (blank(c.reason) || c.reason.length > 256) add("correction.reason", "Podaj przyczynę korekty (do 256 znaków).");
    if (c.type !== 1 && c.type !== 2) add("correction.type", "Nieznany typ korekty.");
    if (c.linesBefore.length === 0) add("correction.lines", "Brak pozycji faktury korygowanej.");
    checkLines(c.linesBefore, "Przed korektą, ", add);
    if (JSON.stringify(inv.lines) === JSON.stringify(c.linesBefore)) add("correction.lines", "Korekta nic nie zmienia: pozycje są takie same jak na fakturze korygowanej.");
  }
  if (hasExempt(inv) && (blank(inv.exemption ?? "") || inv.exemption!.length > EXEMPTION_MAX)) add("exemption", `Wpisz podstawę zwolnienia z VAT (do ${EXEMPTION_MAX} znaków).`);
  if (inv.payment?.dueDate && !validDate(inv.payment.dueDate)) add("payment.dueDate", "Termin płatności: RRRR-MM-DD.");
  if (inv.payment?.form === 6 && inv.payment.account) {
    // Lista dozwolonych znaków i suma kontrolna IBAN (jak w Długach) — literówka w koncie na fakturze kosztuje więcej niż brak konta.
    const { status } = cleanAccount(inv.payment.account);
    if (status === "invalid") add("payment.account", "Numer rachunku: 26 cyfr albo IBAN, tylko litery i cyfry.");
    else if (status === "badChecksum") add("payment.account", "Numer rachunku ma błędną sumę kontrolną — sprawdź cyfry.");
  }
  if (p.length === 0 && computeInvoice(inv).gross > 1e13) add("lines", "Kwota faktury jest zbyt duża.");
  return p;
}

