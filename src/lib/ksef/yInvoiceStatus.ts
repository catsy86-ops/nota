import * as Y from "yjs";
import { KSEF_NUMBER_RE } from "./invoice";
import { DAY_KEY_RE } from "./invoiceState";

/**
 * Stan faktury po wystawieniu (A4 i KW2 planu Pracy 2026-12-23): kiedy wgrano ją do KSeF, jaki dostała numer i co
 * wpłacił klient. Osobna mapa `studyInvoiceStatus`, bo rekord w `studyInvoices` jest niezmienny (ADR-6). Każde pole i każda
 * wpłata ma własny klucz (`id␁pole`, `id␁pay␁idWpłaty`), więc zmiany z dwóch telefonów się nie nadpisują, a pole
 * z nowszej wersji (Etap 2: stan wysyłki, UPO) przeżywa samo.
 */
export interface InvoicePaid {
  id: string;
  /** Dzień wpłaty „RRRR-MM-DD”. */
  day: string;
  /** Kwota w groszach. */
  amount: number;
}

export interface InvoiceStatus {
  /** Chwila oznaczenia „wgrana do KSeF” (ms). */
  sentAt?: number;
  ksefNumber?: string;
  /** Wpłaty od najstarszej. */
  payments: InvoicePaid[];
}

export type InvoiceStatusDump = Record<string, InvoiceStatus>;

const ORIGIN = "invoice-status";
const SEP = "\u0001";
const PAYMENT_MAX_GR = 1_000_000_000;
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64 && !v.includes(SEP);
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const isKsef = (v: unknown): v is string => typeof v === "string" && KSEF_NUMBER_RE.test(v);

function cleanPaid(id: string, v: unknown): InvoicePaid | null {
  if (!isId(id) || !v || typeof v !== "object") return null;
  const { day, amount } = v as Partial<InvoicePaid>;
  if (typeof day !== "string" || !DAY_KEY_RE.test(day) || !Number.isSafeInteger(amount) || amount! <= 0 || amount! > PAYMENT_MAX_GR) return null;
  return { id, day, amount: amount! };
}

export function createYInvoiceStatus(doc: Y.Doc) {
  const map = doc.getMap<unknown>("studyInvoiceStatus");
  let snapshot: ReadonlyMap<string, InvoiceStatus> | null = null;
  const listeners = new Set<() => void>();
  map.observe(() => { snapshot = null; listeners.forEach((l) => l()); });

  /** Stan po id faktury; ten sam obiekt do następnej zmiany. Złe wartości są pomijane, nie kasowane. */
  function all(): ReadonlyMap<string, InvoiceStatus> {
    if (snapshot) return snapshot;
    const out = new Map<string, InvoiceStatus>();
    const of = (id: string) => { let s = out.get(id); if (!s) out.set(id, (s = { payments: [] })); return s; };
    for (const [key, v] of map.entries()) {
      const [id, field, payId] = key.split(SEP);
      if (field === "sentAt" && isTime(v)) of(id).sentAt = v;
      else if (field === "ksef" && isKsef(v)) of(id).ksefNumber = v;
      else if (field === "pay" && payId) { const p = cleanPaid(payId, v); if (p) of(id).payments.push(p); }
    }
    for (const s of out.values()) s.payments.sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id));
    return (snapshot = out);
  }

  const put = (key: string, value: unknown) => doc.transact(() => { if (value === null) map.delete(key); else map.set(key, value); }, ORIGIN);

  return {
    all,
    subscribe(cb: () => void): () => void { listeners.add(cb); return () => listeners.delete(cb); },
    setSent: (id: string, at: number | null) => put(`${id}${SEP}sentAt`, at),
    /** Zły numer — `false`, nic się nie zapisuje. */
    setKsefNumber(id: string, n: string | null): boolean {
      if (n !== null && !isKsef(n)) return false;
      put(`${id}${SEP}ksef`, n);
      return true;
    },
    addPayment(id: string, p: InvoicePaid): boolean {
      const clean = cleanPaid(p.id, p);
      if (!clean) return false;
      put(`${id}${SEP}pay${SEP}${clean.id}`, { day: clean.day, amount: clean.amount });
      return true;
    },
    removePayment: (id: string, payId: string) => put(`${id}${SEP}pay${SEP}${payId}`, null),
    dump: (): InvoiceStatusDump => Object.fromEntries(all()),
    /** Scala kopię: dopisuje tylko to, czego tu nie ma. */
    mergeDump(raw: unknown): void {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
      doc.transact(() => {
        const add = (key: string, v: unknown) => { if (!map.has(key)) map.set(key, v); };
        for (const [id, v] of Object.entries(raw as Record<string, Partial<InvoiceStatus> | null>)) {
          if (!isId(id) || !v || typeof v !== "object") continue;
          if (isTime(v.sentAt)) add(`${id}${SEP}sentAt`, v.sentAt);
          if (isKsef(v.ksefNumber)) add(`${id}${SEP}ksef`, v.ksefNumber);
          for (const p of Array.isArray(v.payments) ? v.payments.slice(0, 200) : []) {
            const clean = cleanPaid(p?.id, p);
            if (clean) add(`${id}${SEP}pay${SEP}${clean.id}`, { day: clean.day, amount: clean.amount });
          }
        }
      }, ORIGIN);
    },
  };
}
