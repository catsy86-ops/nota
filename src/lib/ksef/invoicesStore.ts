import { useMemo, useSyncExternalStore } from "react";
import { localDayKey } from "@/lib/dayDone";
import { yjsStore } from "@/lib/yjsStore";
import { buildFa3Xml } from "./fa3";
import { validateInvoice, type Invoice, type InvoiceLine, type InvoiceProblem } from "./invoice";
import { issuedNumbers, noteNumber } from "./issuedNumbers";
import { nextInvoiceNumber } from "./numbering";
import { getDeviceId, seriesStore } from "./sellerPrefs";
import { createYInvoices, type InvoiceRecord, type InvoicesDump } from "./yInvoices";
import { createYInvoiceStatus, type InvoicePaid } from "./yInvoiceStatus";
import { invoicedBySite, latestInChain, type Statuses } from "./invoiceState";
import { sha256Hex } from "@/lib/sha256";

/** Wystawione faktury żyją w dokumencie Yjs notatek (`yInvoices.ts`); widoki dopisują je tylko przez `issueInvoice`. */
const yInvoices = createYInvoices(yjsStore.doc);
const yStatus = createYInvoiceStatus(yjsStore.doc);

export const useInvoices = (): InvoiceRecord[] => useSyncExternalStore(yInvoices.subscribe, yInvoices.all);
export const getInvoices = (): InvoiceRecord[] => yInvoices.all();
/** Ile wystawionych faktur ta wersja nie umie przeczytać (zapisała je nowsza albo rekord jest uszkodzony) — nie ma ich w kopii (D14). */
export const unreadableInvoices = (): number => yInvoices.damaged().length;
/** Faktury razem z ich stanem (KSeF, wpłaty) — jedna sekcja kopii, bo stan bez faktury nic nie znaczy. */
export const invoicesDump = (): InvoicesDump => ({ ...yInvoices.dump(), status: yStatus.dump() });
export function mergeInvoicesDump(raw: unknown): void {
  yInvoices.mergeDump(raw);
  yStatus.mergeDump((raw as Partial<InvoicesDump> | null)?.status);
}

export const useInvoiceStatuses = (): Statuses => useSyncExternalStore(yStatus.subscribe, yStatus.all);
export const getInvoiceStatuses = (): Statuses => yStatus.all();
/** „Wgrana do KSeF”; `null` cofa oznaczenie. */
export const setInvoiceSent = (id: string, at: number | null) => yStatus.setSent(id, at);
export const setInvoiceKsefNumber = (id: string, n: string | null) => yStatus.setKsefNumber(id, n);
export const removeInvoicePayment = (id: string, payId: string) => yStatus.removePayment(id, payId);
export const restoreInvoicePayment = (id: string, p: InvoicePaid) => yStatus.addPayment(id, p);
export function addInvoicePayment(id: string, amount: number, day: string = localDayKey()): InvoicePaid | null {
  const p = { id: newId().slice(4), day, amount };
  return yStatus.addPayment(id, p) ? p : null;
}

/** Wpłaty do faktur i kwoty po korektach, po budowie (zł): z nich liczą się „Niezapłacone” i Należności. */
export function useInvoicedBySite(): ReturnType<typeof invoicedBySite> {
  const records = useInvoices();
  const statuses = useInvoiceStatuses();
  return useMemo(() => invoicedBySite(records, statuses), [records, statuses]);
}

const newId = () => `inv-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

type IssueResult = { ok: true; record: InvoiceRecord } | { ok: false; problems: InvoiceProblem[] };

/**
 * Wystawia fakturę: nadaje numer z serii tego urządzenia, waliduje, składa XML FA(3), liczy SHA-256 i zapisuje
 * niezmienny rekord. Numer jest ostatni w kolejce (wyliczany tuż przed zapisem), więc szkic nie rezerwuje numeru.
 */
export function issueInvoice(siteId: string, draft: Omit<Invoice, "number">, now: number = Date.now(), source?: InvoiceRecord["source"]): Promise<IssueResult> {
  return inCriticalSection(() => issueLocked(siteId, draft, now, source));
}

/** Wystawianie jedno po drugim: `navigator.locks` między kartami, a w module kolejka obietnic (też gdy `locks` nie ma). */
let queue: Promise<unknown> = Promise.resolve();
function inCriticalSection<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(() => (typeof navigator !== "undefined" && navigator.locks ? navigator.locks.request("notatnik-faktura", fn) : fn()));
  queue = run.catch(() => undefined);
  return run;
}

async function issueLocked(siteId: string, draft: Omit<Invoice, "number">, now: number, source: InvoiceRecord["source"]): Promise<IssueResult> {
  const kind = draft.correction ? "FK" : "FV";
  const series = seriesStore.get();
  // Rok numeru to rok daty wystawienia na fakturze (nie zegara urządzenia).
  const y = Number(draft.issueDate.slice(0, 4));
  const year = Number.isInteger(y) && y >= 2000 ? y : new Date(now).getFullYear();
  const build = (number: string) => {
    const invoice: Invoice = { ...draft, number };
    return { invoice, xml: buildFa3Xml(invoice, now) };
  };
  const next = () => nextInvoiceNumber(series, year, [...yInvoices.numbers(), ...issuedNumbers()], kind);
  const number = next();
  const first = build(number);
  const problems = validateInvoice(first.invoice);
  if (problems.length > 0) return { ok: false, problems };
  // Data z przyszłości: KSeF odrzuca fakturę z `P_1` późniejszym niż dzień przyjęcia, a numer byłby spalony. Po walidacji,
  // żeby zła data („2026/12/01”) dostała komunikat o formacie, a nie „z przyszłości” (przegląd 2026-11-30).
  if (draft.issueDate > localDayKey(new Date(now))) return { ok: false, problems: [{ field: "issueDate", message: "Data wystawienia nie może być z przyszłości." }] };
  let { invoice, xml } = first;
  let hash = await sha256Hex(xml);
  // Po `await` numer mógł zająć inny wpis (np. z synchronizacji) — liczymy ponownie.
  if (yInvoices.numbers().includes(invoice.number)) {
    ({ invoice, xml } = build(next()));
    hash = await sha256Hex(xml);
  }
  const record: InvoiceRecord = { id: newId(), number: invoice.number, issuedAt: now, siteId, invoice, xml, hash, device: series, deviceId: getDeviceId(), ...(source ? { source } : {}) };
  if (!yInvoices.add(record)) return { ok: false, problems: [{ field: "store", message: "Nie udało się zapisać faktury (limit, zajęty numer albo uszkodzone dane)." }] };
  noteNumber(record.number);
  return { ok: true, record };
}

interface CorrectionInput {
  /** Stan pozycji po korekcie (może być pusty = anulowanie całości). */
  lines: InvoiceLine[];
  reason: string;
  type: 1 | 2;
  /** Numer KSeF faktury korygowanej, jeśli ją wgrano. */
  ksefNumber?: string;
  issueDate: string;
}

/**
 * Wystawia fakturę korygującą do zapisanej faktury: stan „przed” to pozycje po ostatniej korekcie tej faktury
 * (`latestInChain`; bez korekt — pozycje oryginału), strony i tryb cen zostają, numer ma przedrostek FK z osobnym licznikiem. Oryginał pozostaje bez zmian.
 */
export function issueCorrection(original: InvoiceRecord, input: CorrectionInput, now: number = Date.now()): Promise<IssueResult> {
  const o = original.invoice;
  const { number: _n, ...base } = o;
  void _n;
  return issueInvoice(original.siteId, {
    ...base,
    issueDate: input.issueDate,
    lines: input.lines,
    correction: {
      originalNumber: original.number,
      originalIssueDate: o.issueDate,
      ...(input.ksefNumber?.trim() ? { ksefNumber: input.ksefNumber.trim() } : {}),
      reason: input.reason.trim(),
      type: input.type,
      linesBefore: latestInChain(original, yInvoices.all()).invoice.lines,
    },
  }, now, original.source);
}

/** Czy w serii tego telefonu są faktury z innego urządzenia (ryzyko duplikatów numerów po synchronizacji). */
export function seriesUsedElsewhere(records: readonly InvoiceRecord[], series: string, deviceId: string): boolean {
  return records.some((r) => r.device === series && r.deviceId !== undefined && r.deviceId !== deviceId);
}
