import { localDayKey } from "@/lib/dayDone";
import { zlToGrosze } from "@/lib/format/money";
import { computeInvoice, KSEF_NUMBER_RE } from "./invoice";
import type { InvoiceRecord } from "./yInvoices";
import type { InvoiceStatus } from "./yInvoiceStatus";

/** Czysta logika stanu faktury (A4, A5, B3, KW2): numer KSeF, „do wgrania”, saldo i termin. Kwoty w groszach. */

export const DAY_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** Od tego dnia obowiązek KSeF obejmuje także najmniejsze firmy (MF, stan na 2026-12-23) — od niego liczy Dziś. */
const KSEF_DUTY_FROM = "2027-01-01";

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

type KsefState = "consumer" | "todo" | "sent" | "numbered";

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

/** Kolejność wystawienia; przy tej samej chwili po id, żeby była stała. */
export const byIssued = (a: Pick<InvoiceRecord, "issuedAt" | "id">, b: Pick<InvoiceRecord, "issuedAt" | "id">): number => a.issuedAt - b.issuedAt || a.id.localeCompare(b.id);

/** Faktura razem z jej korektami. Korekta, której faktury tu nie ma, jest początkiem własnej sprawy. */
interface InvoiceCase {
  root: InvoiceRecord;
  /** Od najstarszej: faktura, potem korekty. */
  docs: InvoiceRecord[];
  /** Kwota brutto i netto po korektach (gr). */
  gross: number;
  net: number;
}

/**
 * Wszystkie sprawy, od najstarszej faktury. Jedyne miejsce, które wie, jak korekty łączą się z fakturą: po numerze, w obrębie budowy i źródła,
 * a korekta korekty wskazuje numer korekty.
 */
function invoiceCases(records: readonly InvoiceRecord[]): InvoiceCase[] {
  const cases: InvoiceCase[] = [];
  const byNumber = new Map<string, InvoiceCase>();
  const keyOf = (r: InvoiceRecord, number: string) => JSON.stringify([r.siteId, r.source ?? "", number]);
  const sorted = [...records].sort(byIssued);
  // Najpierw same faktury: zegar drugiego telefonu mógł dać korekcie wcześniejszą chwilę.
  for (const r of [...sorted.filter((x) => !x.invoice.correction), ...sorted.filter((x) => x.invoice.correction)]) {
    const { gross, net } = computeInvoice(r.invoice);
    let own = r.invoice.correction && byNumber.get(keyOf(r, r.invoice.correction.originalNumber));
    if (own) { own.docs.push(r); own.gross += gross; own.net += net; }
    else cases.push(own = { root: r, docs: [r], gross, net });
    const key = keyOf(r, r.number);
    if (!byNumber.has(key)) byNumber.set(key, own);
  }
  return cases;
}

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
 * Pieniądze z faktur zlecenia po budowie: wpłaty i kwota z faktur po korektach (brutto i netto). Faktura wyzerowana korektą i niewystawiona
 * na nowo nie zeruje długu: liczy się wtedy dalej wycena. `billed` to kwota zafakturowana przed korektami — wycena ponad nią
 * to robota, której na fakturach jeszcze nie ma (`jobPayable`).
 */
export function invoicedBySite(records: readonly InvoiceRecord[], statuses: Statuses): Map<string, { received?: number; gross?: number; net?: number; billed?: number; billedNet?: number }> {
  const out = new Map<string, { received?: number; gross?: number; net?: number; billed?: number; billedNet?: number }>([...receivedBySite(records, statuses)].map(([id, received]) => [id, { received }]));
  const sites = new Map<string, { gross: number; net: number; live: number; cancelled: number; liveNet: number; cancelledNet: number }>();
  for (const c of invoiceCases(records.filter((r) => r.source !== "site"))) {
    let s = sites.get(c.root.siteId);
    if (!s) sites.set(c.root.siteId, s = { gross: 0, net: 0, live: 0, cancelled: 0, liveNet: 0, cancelledNet: 0 });
    s.gross += c.gross;
    s.net += c.net;
    if (c.root.invoice.correction) continue;
    // Faktura anulowana i wystawiona od nowa to ta sama robota: liczy się większa z nich, nie suma.
    const own = computeInvoice(c.root.invoice);
    if (c.gross > 0) { s.live += own.gross; s.liveNet += own.net; }
    else { s.cancelled = Math.max(s.cancelled, own.gross); s.cancelledNet = Math.max(s.cancelledNet, own.net); }
  }
  for (const [id, s] of sites) {
    if (s.gross > 0) out.set(id, { ...out.get(id), gross: s.gross / 100, net: s.net / 100, billed: Math.max(s.live, s.cancelled, s.gross) / 100, billedNet: Math.max(s.liveNet, s.cancelledNet, s.net) / 100 });
  }
  return out;
}

/**
 * Budowy, których zlecenie ma ważną fakturę: taką, której korekty nie wyzerowały. Po anulowaniu wszystkich zlecenie wraca
 * do „Do wystawienia”. Faktury z rozliczenia budowy (KW1) zlecenia nie dotyczą.
 */
export const invoicedJobs = (records: readonly InvoiceRecord[]): Set<string> =>
  new Set(invoiceCases(records.filter((r) => r.source !== "site")).filter((c) => !c.root.invoice.correction && c.gross > 0).map((c) => c.root.siteId));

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

/** Pieniądze spoza faktur: zlecenie budowy i wpłaty zapisane w jej rozliczeniu (zł). */
export interface OutsideMoney {
  job: (siteId: string) => JobMoney | undefined;
  sitePaid: (siteId: string) => number;
}

/**
 * Salda zwykłych faktur po id; korekty nie mają własnego, bo zmieniają kwotę faktury, której dotyczą.
 * Faktura zlecenia: zaliczka pomniejsza pierwszą, której korekty nie wyzerowały (audyt P9), a zlecenie „Zapłacone” rozlicza wszystkie
 * (resztę trzyma wtedy samo zlecenie). Faktura z rozliczenia budowy: wpłaty z rozliczenia idą na faktury od najstarszej.
 */
export function invoiceBalances(records: readonly InvoiceRecord[], statuses: Statuses, { job: jobOf, sitePaid }: OutsideMoney, now: number = Date.now()): Map<string, InvoiceBalance> {
  const out = new Map<string, InvoiceBalance>();
  const today = localDayKey(new Date(now));
  /** Ile (gr) zostało z zaliczki albo wpłat budowy na kolejne faktury. */
  const pools = new Map<string, number>();
  for (const { root, docs, gross } of invoiceCases(records)) {
    if (root.invoice.correction) continue;
    const { siteId } = root;
    const ofSite = root.source === "site";
    const job = ofSite ? undefined : jobOf(siteId);
    let paid = docs.reduce((n, r) => n + sum(statuses.get(r.id)?.payments ?? []), 0);
    const key = `${root.source ?? ""}:${siteId}`;
    if (ofSite) {
      const pool = pools.get(key) ?? zlToGrosze(sitePaid(siteId));
      const used = Math.min(Math.max(0, pool), Math.max(0, gross - paid));
      pools.set(key, pool - used);
      paid += used;
    } else if (gross > 0 && !pools.has(key)) {
      pools.set(key, 0);
      paid += zlToGrosze(job?.doc?.depositPaid ?? 0);
    }
    const settledByJob = job?.status === "paid";
    const due = settledByJob ? 0 : Math.max(0, gross - paid);
    const term = root.invoice.payment?.dueDate;
    // Południe obu dni: różnica nie zależy od godziny ani zmiany czasu.
    const overdueDays = due > 0 && term && term < today ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${term}T12:00:00Z`)) / 86_400_000) : 0;
    out.set(root.id, { gross, paid, due, overdueDays, settledByJob });
  }
  return out;
}

/**
 * Ostatni dokument sprawy: faktura albo jej najnowsza korekta. Kolejna korekta zaczyna od stanu po poprzedniej — od
 * pozycji oryginału odjęłaby tę samą różnicę drugi raz. Działa też od środka łańcucha (stuknięta korekta).
 */
export function latestInChain(r: InvoiceRecord, records: readonly InvoiceRecord[]): InvoiceRecord {
  return invoiceCases(records.filter((x) => x.siteId === r.siteId)).find((c) => c.docs.some((x) => x.id === r.id))?.docs.at(-1) ?? r;
}
