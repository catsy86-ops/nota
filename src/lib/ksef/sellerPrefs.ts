import { createPersistedStore } from "@/lib/persistedStore";
import { safeLine } from "@/lib/safeText";
import { normalizeNip } from "./nip";
import { cleanSeries } from "./numbering";
import type { Party } from "./invoice";
import { PRACA } from "@/lib/storage/names";

/**
 * Dane sprzedawcy na fakturze (nazwa firmy, NIP, adres) — dane firmy wykonawcy, na urządzeniu jak `companyName`
 * i wchodzą do kopii zapasowej. Seria numeracji jest osobno i NIE wchodzi do kopii: to cecha tego telefonu.
 */
const SELLER_KEY = PRACA.seller;
const SERIES_KEY = PRACA.ksefSeries;

/** Czynny podatnik VAT albo zwolniony; brak = jeszcze nie zaznaczono (dane sprzed tego pytania). */
export type VatStatus = "active" | "exempt";
/** Dane sprzedawcy z oknem faktury. `vat` nie należy do faktury (`Party`), więc przed wystawieniem jest odcinane. */
export interface SellerPrefs extends Party {
  vat?: VatStatus;
  /** Podstawa zwolnienia z VAT wpisana przez użytkownika; brak = `DEFAULT_EXEMPTION`. */
  exemption?: string;
  /** Telefon firmy na dokumentach (`study/company.ts`); na fakturze go nie ma. */
  phone?: string;
  /** Pytanie o dane firmy przy pierwszym dokumencie już było. */
  asked?: true;
}

const EMPTY_SELLER: SellerPrefs = { name: "", nip: "", address1: "", address2: "" };

const line = (v: unknown, max: number) => (typeof v === "string" ? safeLine(v).slice(0, max) : "");

export function cleanSellerPrefs(raw: unknown): SellerPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<SellerPrefs>;
  return { name: line(r.name, 200), nip: normalizeNip(line(r.nip, 20)), address1: line(r.address1, 200), address2: line(r.address2, 200), ...(r.vat === "active" || r.vat === "exempt" ? { vat: r.vat } : {}), ...(line(r.exemption, 256) ? { exemption: line(r.exemption, 256) } : {}), ...(line(r.phone, 30) ? { phone: line(r.phone, 30) } : {}), ...(r.asked === true ? { asked: true as const } : {}) };
}

export const sellerStore = createPersistedStore<SellerPrefs>(SELLER_KEY, EMPTY_SELLER, {
  merge: (def, stored) => cleanSellerPrefs(stored) ?? def,
});
export const setSeller = (p: SellerPrefs) => sellerStore.set(cleanSellerPrefs(p));

export const seriesStore = createPersistedStore<string>(SERIES_KEY, "A", {
  merge: (def, stored) => (typeof stored === "string" ? cleanSeries(stored) : def),
});
export const useSeries = () => seriesStore.use();
export const setSeries = (s: string) => seriesStore.set(cleanSeries(s));

const DEVICE_ID_KEY = PRACA.ksefDeviceId;

/** Losowy identyfikator tego urządzenia (nie wchodzi do kopii); służy do wykrycia, że dwie osoby użyły tej samej serii. */
export function getDeviceId(): string {
  try {
    const stored = localStorage.getItem(DEVICE_ID_KEY);
    if (stored && /^[a-z0-9]{6,32}$/.test(stored)) return stored;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 12);
    localStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return "anon";
  }
}
