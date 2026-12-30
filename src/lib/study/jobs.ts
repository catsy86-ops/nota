import type { Currency } from "@/lib/format/money";
import { dateDMon } from "@/lib/dateFormat";
import { cleanAmount, round2, toGr } from "./billing";
import { safeLine } from "@/lib/safeText";
import { extraOf, keepV, tooNew } from "@/lib/extraFields";
import { fnv1a } from "@/lib/fnv1a";
import { applyQuoteDoc, CONTENT_FIELDS, type DocTotals, type QuoteDoc } from "./quoteDoc";

/**
 * Zlecenia własne — fuchy (H3.4, plan 2026-10-29). Fucha to zwykła karta budowy (wpisy, zdjęcia,
 * materiał, godziny) z wpisem w osobnej mapie Yjs `studyJobs` (`yJobs.ts`): status, zakres prac,
 * termin i wycena. Rodzaj karty nie siedzi w `SiteCard`, bo starsza wersja przepisuje kartę przez
 * `cleanSite` i zgubiłaby nieznane pole — fucha stałaby się budową szefa. Pieniądze zostają poza
 * kartą (zasada 4 planu). Decyzja H-3 („faktur nie ma”) została uchylona w ADR-6 (KSeF): faktury to osobny moduł
 * `src/lib/ksef/`, który kopiuje pozycje wyceny w chwili wystawienia; wycena i potwierdzenie wykonania w PDF zostają.
 */

export const JOB_STATUSES = ["quote", "booked", "done", "paid"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const JOB_STATUS_LABEL: Readonly<Record<JobStatus, string>> = { quote: "Wycena", booked: "Umówione", done: "Zrobione", paid: "Zapłacone" };

export const QUOTE_KINDS = ["labor", "material"] as const;
export type QuoteKind = (typeof QUOTE_KINDS)[number];
export const QUOTE_KIND_LABEL: Readonly<Record<QuoteKind, string>> = { labor: "Robocizna", material: "Materiał" };
const DEFAULT_UNIT: Readonly<Record<QuoteKind, string>> = { labor: "usł.", material: "szt." };

export const JOB_SCOPE_MAX = 500;
export const QUOTE_NAME_MAX = 80;
export const QUOTE_UNIT_MAX = 8;
export const QUOTE_ITEMS_MAX = 60;

/** Id pozycji wyceny (i szablonu: prefiks `qt`) — jeden format w całej aplikacji. */
export const newQuoteItemId = (prefix = "q"): string => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const QTY_MAX = 100_000;
const MARGIN_MAX = 300;

export interface JobMeta {
  status: JobStatus;
  /** Kiedy ustawiono obecny status (ms). */
  statusAt: number;
  /** Kiedy robota została oznaczona jako zrobiona (ms); zostaje po „Zapłacone”, znika po cofnięciu do wyceny. Czytaj przez `doneTime`. */
  doneAt?: number;
  /** Co zrobić: „Wymiana baterii w kuchni, przeciek pod zlewem”. */
  scope?: string;
  /** Umówiony termin, czas lokalny „2026-11-05T14:00” (pokazywany w Kalendarzu). */
  term?: string;
  /** Marża na materiał w procentach (0–300); brak = 0. */
  margin?: number;
  created: number;
  /** H3.5: ostatnia zmiana treści dla klienta (zakres, marża, pozycje); brak = od założenia. */
  changedAt?: number;
  /**
   * B2.10 planu końcowego: kwota wpłacona przy rozliczeniu (zł, po zaliczce), gdy klient zapłacił mniej niż „do zapłaty”.
   * Brak = zapłacone w całości. Prosta liczba — starsza wersja ją zachowuje (`extraOf`) i liczy całość jako zapłaconą.
   */
  paidAmount?: number;
  /** Minimalna wersja czytelnika (Z-17.3); większa niż `JOB_ENTRY_V` — zlecenie niewidoczne. */
  v?: number;
  /** Pola z nowszej wersji — przeżywają zapis (`toStored`). */
  extra?: Record<string, unknown>;
}

export const JOB_ENTRY_V = 1;
// `items` i `doc` — `cleanJobMeta` dostaje też całe zlecenie (przywracanie, kopia); to nie są nieznane pola.
const JOB_KNOWN = ["status", "statusAt", "doneAt", "scope", "term", "margin", "created", "changedAt", "paidAmount", "otherCosts", "items", "doc", "sig"] as const;
const QUOTE_ITEM_KNOWN = ["id", "kind", "name", "qty", "unit", "price", "order"] as const;

export interface QuoteItem {
  id: string;
  kind: QuoteKind;
  name: string;
  qty: number;
  unit: string;
  /** Cena jednostkowa (zł). */
  price: number;
  order: number;
  /** Pola z nowszej wersji (Z-17.3). */
  extra?: Record<string, unknown>;
}

export interface Job extends JobMeta {
  /** Pozycje wyceny w kolejności `order`. */
  items: QuoteItem[];
  /** Wycena jako dokument: numer, daty, VAT, rabat, uwagi, stan (`quoteDoc.ts`); brak = nic z tego nie ustawiono. */
  doc?: QuoteDoc;
  /** Inne koszty zlecenia (wynajem, parking) w walucie wyceny; tylko do „Zysku”, nigdy do dokumentów. Klucz `x␁budowa`. */
  otherCosts?: number;
}

const isStatus = (v: unknown): v is JobStatus => typeof v === "string" && (JOB_STATUSES as readonly string[]).includes(v);
const text = (v: unknown, max: number) => (typeof v === "string" ? safeLine(v).slice(0, max) : "");
const time = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);
const TERM_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** Ilość: dodatnia, do dwóch miejsc po przecinku. */
export function cleanQty(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) && v > 0 && v <= QTY_MAX ? Math.round(v * 100) / 100 : undefined;
}

/** Marża w procentach; 0 i brak to to samo (`undefined`). */
export function cleanMargin(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) && v > 0 && v <= MARGIN_MAX ? Math.round(v * 10) / 10 : undefined;
}

/** Wpis zlecenia z dokumentu (także obcy, z kopii) → czysty albo `null`. */
export function cleanJobMeta(raw: unknown): JobMeta | null {
  const j = raw as Partial<JobMeta> | null;
  if (!j || typeof j !== "object" || tooNew(j, JOB_ENTRY_V) || !isStatus(j.status)) return null;
  const created = time(j.created);
  if (created === undefined) return null;
  const scope = text(j.scope, JOB_SCOPE_MAX);
  const term = typeof j.term === "string" && TERM_RE.test(j.term) ? j.term : undefined;
  const margin = cleanMargin(j.margin);
  const changedAt = time(j.changedAt);
  const doneAt = time(j.doneAt);
  const paidAmount = typeof j.paidAmount === "number" && Number.isFinite(j.paidAmount) && j.paidAmount >= 0 && j.paidAmount <= 1e9 ? round2(j.paidAmount) : undefined;
  const extra = extraOf(j, JOB_KNOWN);
  return {
    status: j.status,
    statusAt: time(j.statusAt) ?? created,
    ...(doneAt !== undefined ? { doneAt } : {}),
    ...(scope ? { scope } : {}),
    ...(term ? { term } : {}),
    ...(margin !== undefined ? { margin } : {}),
    created,
    ...(changedAt !== undefined ? { changedAt } : {}),
    ...(paidAmount !== undefined ? { paidAmount } : {}),
    ...keepV(j),
    ...(extra ? { extra } : {}),
  };
}

/**
 * Odcisk pól, które mają też własne klucze (`yJobs.ts`). Starsza wersja przepisuje wpis z tym samym odciskiem, ale z innymi
 * polami, więc niezgodność znaczy: ostatnia zmiana jest we wpisie, a nie w kluczach.
 */
export const jobSig = (j: JobMeta): string =>
  fnv1a(JSON.stringify([j.status, j.statusAt, j.doneAt, j.scope, j.term, j.margin, j.paidAmount].map((v) => v ?? null)));

/** Pozycja wyceny → czysta albo `null` (bez nazwy, ilości albo ceny). Cena 0 zł jest dozwolona („gratis”). */
export function cleanQuoteItem(raw: unknown, id: string): QuoteItem | null {
  const q = raw as Partial<QuoteItem> | null;
  if (!q || typeof q !== "object") return null;
  const kind: QuoteKind = q.kind === "material" ? "material" : "labor";
  const name = text(q.name, QUOTE_NAME_MAX);
  const qty = cleanQty(q.qty);
  const price = q.price === 0 ? 0 : cleanAmount(q.price);
  if (!name || qty === undefined || price === undefined) return null;
  const order = typeof q.order === "number" && Number.isFinite(q.order) ? q.order : 0;
  const extra = extraOf(q, QUOTE_ITEM_KNOWN);
  return { id, kind, name, qty, unit: text(q.unit, QUOTE_UNIT_MAX) || DEFAULT_UNIT[kind], price, order, ...(extra ? { extra } : {}) };
}


/** Waluta zlecenia: z dokumentu wyceny, domyślnie złote. */
export const jobCurrency = (job: Pick<Job, "doc">): Currency => job.doc?.currency ?? "PLN";

interface QuoteTotals {
  labor: number;
  /** Materiał w cenach zakupu. */
  material: number;
  /** Marża doliczona do materiału (zł). */
  marginAmount: number;
  total: number;
}

/** Sumy wyceny; marża tylko na materiał. `total` to suma kwot pozycji dla klienta — ta sama co w PDF. */
export function quoteTotals(job: Pick<Job, "items" | "margin" | "doc">): QuoteTotals {
  let labor = 0;
  let material = 0;
  let client = 0;
  for (const i of job.items) {
    if (i.kind === "labor") labor += i.qty * i.price;
    else material += i.qty * i.price;
    client += itemClientTotal(i, job);
  }
  labor = round2(labor);
  material = round2(material);
  const total = round2(client);
  return { labor, material, marginAmount: round2(total - labor - material), total };
}

interface QuoteSummary extends DocTotals {
  /** Suma pozycji dla klienta przed rabatem i VAT (`quoteTotals(...).total`). */
  subtotal: number;
  /** Zaliczka, która już wpłynęła (zł), nie więcej niż kwota do zapłaty. */
  paid: number;
  /** Pozostało do zapłaty po wpłaconej zaliczce (`payable − paid`). */
  due: number;
}

/**
 * Sumy dla klienta z dokumentem wyceny: pozycje (z marżą) → rabat → VAT. `payable` to kwota do zapłaty i ta sama liczba
 * trafia do panelu, PDF-u, listy zleceń i „Niezapłacone”; bez dokumentu równa się `quoteTotals(job).total`.
 */
export function quoteSummary(job: Pick<Job, "items" | "margin" | "doc">): QuoteSummary {
  const subtotal = quoteTotals(job).total;
  const discounted = job.doc?.unitPrices && job.doc.discount
    ? round2(job.items.reduce((s, i) => s + lineValue(i.qty, itemInvoicePrice(i, job)), 0))
    : undefined;
  const totals = applyQuoteDoc(subtotal, job.doc, discounted);
  const paid = round2(Math.min(job.doc?.depositPaid ?? 0, totals.payable));
  return { subtotal, ...totals, paid, due: round2(totals.payable - paid) };
}

/** Kwota pozycji dla klienta (z marżą przy materiale) — w PDF klient nie widzi marży osobno. */
export function itemClientTotal(item: QuoteItem, job: Pick<Job, "margin" | "doc">): number {
  if (job.doc?.unitPrices) return lineValue(item.qty, toGr(itemClientPrice(item, job.margin)));
  const base = item.qty * item.price;
  return round2(item.kind === "material" ? base * (1 + (job.margin ?? 0) / 100) : base);
}

/** Ilość w tysięcznych — jednostka faktury (`InvoiceLine.qtyMilli`). */
export const qtyMilli = (qty: number): number => Math.round(Number((qty * 1000).toPrecision(15)));

/** Wartość pozycji (zł) z ceny w groszach — to samo działanie co `computeLines` na fakturze. */
const lineValue = (qty: number, priceGr: number): number => Math.round((qtyMilli(qty) * priceGr) / 1000) / 100;

/** Cena jednostkowa na fakturę (gr): z marżą i rabatem z wyceny, zaokrąglona do grosza. */
export const itemInvoicePrice = (item: QuoteItem, job: Pick<Job, "margin" | "doc">): number =>
  toGr(itemClientPrice(item, job.margin) * (1 - (job.doc?.discount ?? 0) / 100));

/** Cena jednostkowa dla klienta (z marżą przy materiale). */
export function itemClientPrice(item: QuoteItem, margin: number | undefined): number {
  return round2(item.kind === "material" ? item.price * (1 + (margin ?? 0) / 100) : item.price);
}

/** Chwila wykonania: zapisana, a przy zleceniu „Zrobione” sprzed tego pola — chwila statusu. Przed końcem roboty brak. */
export const doneTime = (job: Pick<JobMeta, "status" | "statusAt" | "doneAt">): number | undefined =>
  job.status === "done" ? job.doneAt ?? job.statusAt : job.status === "paid" ? job.doneAt : undefined;

/** Pieniądze z faktur zlecenia (zł): wpłaty, kwota z faktur po korektach (brutto, netto) i zafakturowana przed nimi (audyt P8, P10; krok 2.5). */
export interface JobInvoiced { received?: number; gross?: number; net?: number; billed?: number; billedNet?: number }

/** Różnica do złotówki między wyceną a fakturą to zaokrąglenia VAT i pozycji, nie nowa robota. */
const ROUNDING = 1;

/** Ile klient ma zapłacić za całość: z wyceny, a gdy jest faktura — z niej i z tego, co doszło do wyceny ponad zafakturowaną kwotę. */
export function jobPayable(job: Pick<Job, "items" | "margin" | "doc">, { gross, billed, billedNet }: JobInvoiced = {}): number {
  const { payable, net } = quoteSummary(job);
  if (gross === undefined) return payable;
  // Wycena z VAT: dopisaną robotę poznajemy po netto. Inna stawka na fakturze (23% → 8%, zwolnienie) zmienia samo brutto.
  const added = net !== undefined && net > 0 && billedNet !== undefined ? round2((Math.max(0, net - billedNet) * payable) / net)
    : billed === undefined ? 0 : payable - billed;
  return round2(gross + (added >= ROUNDING ? added : 0));
}

/** Przychód ze zlecenia: `jobPayable`, a przy włączonym VAT jego część netto — w proporcji z faktury, a bez niej z wyceny. */
export function jobIncome(job: Pick<Job, "items" | "margin" | "doc">, inv?: JobInvoiced): number {
  const { net, payable } = quoteSummary(job);
  const all = jobPayable(job, inv);
  if (inv?.net !== undefined && inv.gross) return round2((inv.net * all) / inv.gross);
  return net === undefined || payable === 0 ? all : round2((net * all) / payable);
}

/** To samo co `jobPayable`, po odjęciu zaliczki. */
export const jobPayableLeft = (job: Pick<Job, "items" | "margin" | "doc">, inv?: JobInvoiced): number =>
  round2(Math.max(0, jobPayable(job, inv) - quoteSummary(job).paid));

/**
 * B2.10: ile brakuje po rozliczeniu „Zapłacone” z kwotą częściową (0 — zapłacone w całości albo inny status). Wpłaty
 * dopisane potem do faktury też się liczą: bierzemy większą z dwóch kwot, bo ta wpisana przy rozliczeniu bywa ich sumą.
 */
export function paidShortfall(job: Pick<Job, "status" | "paidAmount" | "items" | "margin" | "doc">, inv: JobInvoiced = {}): number {
  if (job.status !== "paid" || job.paidAmount === undefined) return 0;
  return round2(Math.max(0, jobPayableLeft(job, inv) - Math.max(job.paidAmount, inv.received ?? 0)));
}

/**
 * Ile klient jest jeszcze winien za zlecenie: „Zrobione” — do zapłaty minus zaliczka i wpłaty do faktur; „Zapłacone” —
 * brakująca reszta (`paidShortfall`); inny status — 0. Gdy jest faktura, liczy się kwota z `jobPayable`, nie sama wycena.
 */
export function jobDue(job: Pick<Job, "status" | "paidAmount" | "items" | "margin" | "doc">, inv: JobInvoiced = {}): number {
  return job.status === "done" ? round2(Math.max(0, jobPayableLeft(job, inv) - (inv.received ?? 0))) : paidShortfall(job, inv);
}

/**
 * „Niezapłacone”: suma wycen zleceń zrobionych, a jeszcze niezapłaconych (po odjęciu wpłaconej zaliczki), plus brakująca
 * reszta zleceń „Zapłacone” z kwotą częściową (B2.10). `invoiced` to pieniądze z faktur po budowie (`invoicedBySite`).
 * Każda waluta osobno: `currency` wybiera, które zlecenia się liczą.
 */
export function unpaidTotal(jobs: ReadonlyMap<string, Job>, invoiced?: ReadonlyMap<string, JobInvoiced>, currency: Currency = "PLN"): number {
  let sum = 0;
  for (const [id, j] of jobs) if (jobCurrency(j) === currency) sum += jobDue(j, invoiced?.get(id));
  return round2(sum);
}

/** Kolejność listy „Zlecenia”: najpierw do zrobienia (umówione po terminie), potem wyceny, zrobione, zapłacone. */
const STATUS_RANK: Readonly<Record<JobStatus, number>> = { booked: 0, quote: 1, done: 2, paid: 3 };
export function sortJobs<T extends Pick<Job, "status" | "term" | "statusAt">>(list: T[]): T[] {
  return [...list].sort((a, b) =>
    STATUS_RANK[a.status] - STATUS_RANK[b.status]
    || (a.status === "booked" ? (a.term ?? "9").localeCompare(b.term ?? "9") : b.statusAt - a.statusAt));
}

/**
 * H3.5 (przegląd bezpieczeństwa M1): podpis z karty ważny na potwierdzeniu fuchy tylko, gdy złożono go po
 * ostatniej zmianie zakresu, marży albo pozycji — inaczej klient „potwierdzałby” treść, której nie widział.
 * Podpis jest jeden na kartę (ten sam co na protokole odbioru); złożony pod odbiorem części pomieszczeń nie dotyczy zlecenia.
 */
export const signatureValidFor = (job: QuoteContent & Pick<JobMeta, "created" | "changedAt">, sig: QuoteSignature | null | undefined) =>
  !!sig && !sig.scope && sig.at >= (job.changedAt ?? job.created) && (sig.quote === undefined || sig.quote === quotePrint(job));

type QuoteContent = Pick<Job, "scope" | "margin" | "items" | "doc">;
type QuoteSignature = { at: number; scope?: readonly string[]; quote?: string };

/**
 * Odcisk treści, którą klient widzi na wycenie (P2 przeglądu 2026-12-29). Sama chwila podpisu nie wystarcza: telefon bez
 * zasięgu mógł zmienić cenę przed podpisem na drugim, a po scaleniu podpis stałby pod treścią, której klient nie widział.
 * Bez pól, które zmieniają się po podpisie same (numer, daty wysłania, wpłata zaliczki).
 */
export const quotePrint = (job: QuoteContent): string => fnv1a(JSON.stringify([
  job.scope ?? "", job.margin ?? 0,
  job.items.map((i) => [i.kind, i.name, i.qty, i.unit, i.price]),
  CONTENT_FIELDS.map((f) => job.doc?.[f] ?? null),
]));

/**
 * Podpis ważny jako potwierdzenie wykonania: dodatkowo złożony po oznaczeniu „Zrobione” — podpis pod samą wyceną nie może
 * stać się odbiorem robót (audyt P3). Zlecenie zapłacone przed tą zmianą nie ma chwili wykonania i zostaje przy dawnej zasadzie.
 */
export function signatureConfirmsWork(job: QuoteContent & Pick<JobMeta, "status" | "statusAt" | "doneAt" | "created" | "changedAt">, sig: QuoteSignature | null | undefined): boolean {
  if (!sig || !signatureValidFor(job, sig)) return false;
  const done = doneTime(job);
  return done === undefined ? job.status === "paid" : sig.at >= done;
}

/** Ilość w polu: „2,5” → 2.5; pusty albo zły tekst → `undefined`. */
export function parseQty(raw: string): number | undefined {
  const t = raw.replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d{0,2})?$/.test(t) ? cleanQty(Number(t)) : undefined;
}

/** Marża w polu: „15” albo „12,5”; pusty tekst → `null` (bez marży), zły → `undefined`. */
export function parseMargin(raw: string): number | null | undefined {
  const t = raw.replace(/\s/g, "").replace(/%$/, "").replace(",", ".");
  if (t === "" || t === "0") return null;
  return /^\d+(\.\d)?$/.test(t) ? cleanMargin(Number(t)) : undefined;
}

/** Umówione zlecenia z terminem w dniu `day` („RRRR-MM-DD”), po godzinie; bez karty budowy albo w archiwum — pomijane. */
export function bookedJobsOn(
  day: string,
  sites: Readonly<Record<string, { name: string; archived?: number }>>,
  jobs: ReadonlyMap<string, Pick<Job, "status" | "term">>,
): { siteId: string; name: string; time: string }[] {
  return [...jobs].flatMap(([siteId, j]) => {
    const card = sites[siteId];
    return j.status === "booked" && j.term?.startsWith(day) && card && card.archived === undefined ? [{ siteId, name: card.name, time: j.term.slice(11, 16) }] : [];
  }).sort((a, b) => a.time.localeCompare(b.time));
}

/** „5 lis, 14:00” — termin do pokazania. */
export function termLabel(term: string): string {
  const d = new Date(term);
  if (Number.isNaN(d.getTime())) return term;
  return `${dateDMon(d)}, ${term.slice(11)}`;
}
