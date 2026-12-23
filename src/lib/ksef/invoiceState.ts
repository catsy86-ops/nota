import { localDayKey } from "@/lib/dayDone";
import { computeInvoice, KSEF_NUMBER_RE } from "./invoice";
import type { InvoiceRecord } from "./yInvoices";
import type { InvoiceStatus } from "./yInvoiceStatus";

/** Czysta logika stanu faktury (A4, A5, B3, KW2): numer KSeF, „do wgrania”, saldo i termin. Kwoty w groszach. */

export const DAY_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** Od tego dnia obowiązek KSeF obejmuje także najmniejsze firmy (MF, stan na 2026-12-23) — od niego liczy Dziś. */
export const KSEF_DUTY_FROM = "2027-01-01";

export type Statuses = ReadonlyMap<string, InvoiceStatus>;

/** Numer KSeF z wklejonego tekstu: bez spacji, wielkie litery. */
export const normalizeKsefNumber = (raw: string): string => raw.replace(/\s+/g, "").toUpperCase();

/** CRC-8 (wielomian 0x07, start 0x00) z 32 znaków numeru — dwie ostatnie cyfry numeru KSeF. */
function crc8(text: string): string {
  let crc = 0;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i);
    for (let b = 0; b < 8; b++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
  }
  return crc.toString(16).toUpperCase().padStart(2, "0");
}

/** Dlaczego numer nie pasuje do faktury; `null` = dobry. */
export function ksefNumberProblem(n: string, sellerNip: string): string | null {
  if (!KSEF_NUMBER_RE.test(n)) return "To nie jest numer KSeF. Wygląda tak: 5265877635-20270115-0100001AF629-AF.";
  if (n.length === 35 && crc8(n.slice(0, 32)) !== n.slice(-2)) return "Numer ma literówkę: nie zgadza się suma kontrolna.";
  const nip = sellerNip.replace(/\D/g, "");
  if (nip && !n.startsWith(`${nip}-`)) return "To numer innej firmy: zaczyna się od innego NIP-u niż sprzedawca na fakturze.";
  return null;
}

export type KsefState = "consumer" | "todo" | "sent" | "numbered";

/** Faktura bez NIP nabywcy (konsument) nie musi iść do KSeF, ale może: oznaczona pokazuje się jak każda inna. */
export function ksefState(r: InvoiceRecord, s: InvoiceStatus | undefined): KsefState {
  if (s?.ksefNumber) return "numbered";
  if (s?.sentAt) return "sent";
  return r.invoice.buyer.nip.trim() ? "todo" : "consumer";
}

/** A5: faktury z NIP nabywcy, objęte obowiązkiem i jeszcze niewgrane; od najstarszej. */
export function ksefTodo(records: readonly InvoiceRecord[], statuses: Statuses): InvoiceRecord[] {
  return records
    .filter((r) => r.invoice.issueDate >= KSEF_DUTY_FROM && ksefState(r, statuses.get(r.id)) === "todo")
    .sort((a, b) => a.issuedAt - b.issuedAt);
}

const sum = (list: readonly { amount: number }[]) => list.reduce((n, p) => n + p.amount, 0);

/** Suma wpłat do faktur zlecenia każdej budowy (zł). Wpłaty do faktur z rozliczenia liczy samo rozliczenie (KW1). */
export function receivedBySite(records: readonly InvoiceRecord[], statuses: Statuses): Map<string, number> {
  const gr = new Map<string, number>();
  for (const r of records) {
    if (r.source === "site") continue;
    const paid = sum(statuses.get(r.id)?.payments ?? []);
    if (paid > 0) gr.set(r.siteId, (gr.get(r.siteId) ?? 0) + paid);
  }
  return new Map([...gr].map(([id, v]) => [id, v / 100]));
}

/**
 * Pieniądze z faktur zlecenia po budowie: wpłaty, a gdy była korekta — kwota po korektach. Faktura wyzerowana korektą i niewystawiona
 * na nowo nie zeruje długu: liczy się wtedy dalej wycena. `billed` to kwota zafakturowana przed korektami — wycena ponad nią
 * to robota, której na fakturach jeszcze nie ma (`jobPayable`).
 */
export function invoicedBySite(records: readonly InvoiceRecord[], statuses: Statuses): Map<string, { received?: number; corrected?: number; billed?: number }> {
  const out = new Map<string, { received?: number; corrected?: number; billed?: number }>([...receivedBySite(records, statuses)].map(([id, received]) => [id, { received }]));
  const corrected = new Set(records.filter((r) => r.source !== "site" && r.invoice.correction).map((r) => r.siteId));
  for (const id of corrected) {
    const site = records.filter((r) => r.siteId === id && r.source !== "site").sort((a, b) => a.issuedAt - b.issuedAt || a.id.localeCompare(b.id));
    const gr = site.reduce((n, r) => n + computeInvoice(r.invoice).gross, 0);
    if (gr <= 0) continue;
    // Faktura anulowana i wystawiona od nowa to ta sama robota: liczy się większa z nich, nie suma.
    let live = 0, cancelled = 0;
    for (const r of site) {
      if (r.invoice.correction) continue;
      const own = computeInvoice(r.invoice).gross;
      if (chainGross(r, site) > 0) live += own;
      else cancelled = Math.max(cancelled, own);
    }
    out.set(id, { ...out.get(id), corrected: gr / 100, billed: Math.max(live, cancelled, gr) / 100 });
  }
  return out;
}

export interface InvoiceBalance {
  /** Do zapłaty z faktury razem z jej korektami. */
  gross: number;
  paid: number;
  /** Zostało (nigdy poniżej zera); faktura rozliczona zleceniem „Zapłacone” ma zero. */
  due: number;
  /** Dni po terminie; 0 = przed terminem, bez terminu albo zapłacona. */
  overdueDays: number;
  settledByJob: boolean;
}

interface JobMoney { status: string; doc?: { depositPaid?: number } }

/** Saldo faktury z rozliczenia: wpłaty zapisane w rozliczeniu (`sitePaid`, zł) idą na faktury od najstarszej. */
function siteInvoiceBalance(r: InvoiceRecord, records: readonly InvoiceRecord[], statuses: Statuses, sitePaid: number, now: number): InvoiceBalance | null {
  let pool = Math.round(sitePaid * 100);
  const older = records.filter((x) => x.siteId === r.siteId && x.source === "site" && !x.invoice.correction).sort((a, b) => a.issuedAt - b.issuedAt || a.id.localeCompare(b.id));
  for (const x of older) {
    const own = chainBalance(x, records, statuses, now);
    const used = Math.min(Math.max(0, pool), own.due);
    if (x.id === r.id) {
      const due = own.due - used;
      return { ...own, paid: own.paid + used, due, overdueDays: due > 0 ? own.overdueDays : 0 };
    }
    pool -= used;
  }
  return null;
}

/**
 * Saldo zwykłej faktury; dla korekty `null`, bo korekta zmienia kwotę faktury, której dotyczy. Zaliczka ze zlecenia
 * pomniejsza pierwszą fakturę budowy, a zlecenie „Zapłacone” rozlicza wszystkie (resztę trzyma wtedy samo zlecenie).
 */
export function invoiceBalance(r: InvoiceRecord, records: readonly InvoiceRecord[], statuses: Statuses, job: JobMoney | undefined, now: number = Date.now(), sitePaid = 0): InvoiceBalance | null {
  if (r.invoice.correction) return null;
  return r.source === "site" ? siteInvoiceBalance(r, records, statuses, sitePaid, now) : chainBalance(r, records, statuses, now, job);
}

/**
 * Ostatni dokument sprawy: faktura albo jej najnowsza korekta. Kolejna korekta zaczyna od stanu po poprzedniej — od
 * pozycji oryginału odjęłaby tę samą różnicę drugi raz. Działa też od środka łańcucha (stuknięta korekta).
 */
export function latestInChain(r: InvoiceRecord, records: readonly InvoiceRecord[]): InvoiceRecord {
  const own = records.filter((x) => x.siteId === r.siteId && x.source === r.source);
  let root = r;
  for (const seen = new Set([r.id]); root.invoice.correction;) {
    const up = own.find((x) => x.number === root.invoice.correction!.originalNumber);
    if (!up || seen.has(up.id)) break;
    seen.add(up.id);
    root = up;
  }
  const numbers = new Set([root.number]);
  let last = root;
  for (const x of own.sort((a, b) => a.issuedAt - b.issuedAt || a.id.localeCompare(b.id))) {
    if (!x.invoice.correction || !numbers.has(x.invoice.correction.originalNumber)) continue;
    numbers.add(x.number);
    last = x;
  }
  return last;
}

/** Kwota faktury razem z jej korektami (gr); `site` od najstarszej. */
function chainGross(r: InvoiceRecord, site: readonly InvoiceRecord[]): number {
  const chain = new Set([r.number]);
  let gross = computeInvoice(r.invoice).gross;
  for (const x of site) {
    if (!x.invoice.correction || !chain.has(x.invoice.correction.originalNumber)) continue;
    chain.add(x.number);
    gross += computeInvoice(x.invoice).gross;
  }
  return gross;
}

function chainBalance(r: InvoiceRecord, records: readonly InvoiceRecord[], statuses: Statuses, now: number, job?: JobMoney): InvoiceBalance {
  const chain = new Set([r.number]);
  let gross = computeInvoice(r.invoice).gross;
  let paid = sum(statuses.get(r.id)?.payments ?? []);
  // Korekta korekty wskazuje numer korekty, więc łańcuch zbiera się od najstarszej.
  const site = records.filter((x) => x.siteId === r.siteId && x.source === r.source).sort((a, b) => a.issuedAt - b.issuedAt || a.id.localeCompare(b.id));
  for (const x of site) {
    const c = x.invoice.correction;
    if (!c || !chain.has(c.originalNumber)) continue;
    chain.add(x.number);
    gross += computeInvoice(x.invoice).gross;
    paid += sum(statuses.get(x.id)?.payments ?? []);
  }
  // Zaliczka idzie na pierwszą fakturę, której korekty nie wyzerowały — po anulowaniu przechodzi na następną (audyt P9).
  const first = site.find((x) => !x.invoice.correction && chainGross(x, site) > 0);
  if (first?.id === r.id) paid += Math.round((job?.doc?.depositPaid ?? 0) * 100);
  const settledByJob = job?.status === "paid";
  const due = settledByJob ? 0 : Math.max(0, gross - paid);
  const term = r.invoice.payment?.dueDate;
  const today = localDayKey(new Date(now));
  // Południe obu dni: różnica nie zależy od godziny ani zmiany czasu.
  const overdueDays = due > 0 && term && term < today ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${term}T12:00:00Z`)) / 86_400_000) : 0;
  return { gross, paid, due, overdueDays, settledByJob };
}
