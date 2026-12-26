import { useSyncExternalStore } from "react";
import { cleanSellerPrefs, sellerStore } from "@/lib/ksef/sellerPrefs";
import { bankAccountStore, companyNameStore, setBankAccount, setCompanyName } from "./companyPrefs";

/**
 * „Dane firmy” (krok 2.6): jeden zestaw dla wszystkich dokumentów. Nie ma własnego klucza — składa się z tego, co już
 * było: nazwa (`companyPrefs`), NIP, adres i telefon (dane sprzedawcy faktur) oraz konto (tylko na tym urządzeniu).
 */
export interface Company {
  name: string;
  nip: string;
  address1: string;
  address2: string;
  phone: string;
  account: string;
}

export function getCompany(): Company {
  const s = sellerStore.get();
  return { name: companyNameStore.get().trim() || s.name, nip: s.nip, address1: s.address1, address2: s.address2 ?? "", phone: s.phone ?? "", account: bankAccountStore.get() };
}

export function useCompany(): Company {
  companyNameStore.use();
  sellerStore.use();
  bankAccountStore.use();
  return getCompany();
}

export function saveCompany(c: Company): void {
  const prev = getCompany();
  // Nazwa na fakturze bywa pełna („Jan Kowalski Hydraulik”), a na protokołach krótka: zmiana telefonu jej nie nadpisuje.
  const renamed = c.name.trim() !== prev.name;
  if (renamed) setCompanyName(c.name.trim());
  const s = sellerStore.get();
  sellerStore.set(cleanSellerPrefs({ ...s, name: renamed || !s.name ? c.name : s.name, nip: c.nip, address1: c.address1, address2: c.address2, phone: c.phone }));
  if (c.account.trim() !== prev.account) setBankAccount(c.account);
}

/** Nagłówek PDF-u dla `PdfWriter.header`: nazwa, a w drugim wierszu NIP, adres i telefon. Bez nazwy — pusty. */
export function companyHeader(c: Company = getCompany()): string {
  const name = c.name.trim();
  if (!name) return "";
  const rest = [c.nip && `NIP: ${c.nip}`, [c.address1, c.address2].filter(Boolean).join(", "), c.phone && `tel. ${c.phone}`].filter(Boolean).join("   ·   ");
  return rest ? `${name}\n${rest}` : name;
}

// ── pytanie przy pierwszym dokumencie ──────────────────────────────────────────────────────

type Answer = "go" | "cancel";
let pending: ((a: Answer) => void) | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useCompanyQuestion(): boolean {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => pending !== null);
}

/** Odpowiedź z okna: `go` — rób dokument (także bez danych, wtedy nie pytamy drugi raz), `cancel` — nie rób. */
export function answerCompanyQuestion(a: Answer): void {
  const done = pending;
  pending = null;
  if (a === "go") sellerStore.set(cleanSellerPrefs({ ...sellerStore.get(), asked: true }));
  emit();
  done?.(a);
}

/**
 * Nagłówek dla dokumentu, który zaraz powstanie. Gdy nie ma nazwy firmy, raz pyta o dane; `null` = użytkownik zamknął okno
 * i dokument nie ma powstać. Bez okna na ekranie (testy, inny widok) nie czeka na odpowiedź.
 */
export async function ensureCompany(): Promise<string | null> {
  if (getCompany().name || sellerStore.get().asked || listeners.size === 0) return companyHeader();
  pending?.("cancel");
  const answer = await new Promise<Answer>((resolve) => { pending = resolve; emit(); });
  return answer === "go" ? companyHeader() : null;
}
