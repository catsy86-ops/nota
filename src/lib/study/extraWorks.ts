import { formatIn } from "@/lib/format/money";
import type { JournalEntry } from "./journalEntry";
import { entrySiteId } from "./siteKey";

/**
 * P2.1 Roboty dodatkowe budowy: wpisy-notatki z `extraWork`, od najstarszego. Rozliczenie (`billingStatement`) liczy
 * tylko zaakceptowane z kwotą; reszta to ostrzeżenia („czeka na akceptację”, „wg stawki bez kwoty”).
 */
export interface ExtraWork {
  id: string;
  /** Pierwsza linia opisu (do pozycji rozliczenia i wyceny). */
  label: string;
  at: number;
  amount?: number;
  /** Waluta kwoty; brak = złote. */
  currency?: "EUR";
  accepted?: number;
  via?: "sign" | "sms";
}

const firstLine = (t: string) => (t.trim().split("\n")[0] || "Roboty dodatkowe").slice(0, 80);

export function siteExtraWorks(journal: readonly JournalEntry[], siteId: string): ExtraWork[] {
  return journal
    .filter((e) => e.extraWork && entrySiteId(e) === siteId)
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
    .map((e) => ({
      id: e.id, label: firstLine(e.text), at: e.at,
      ...(e.workAmount !== undefined ? { amount: e.workAmount } : {}),
      ...(e.workCurrency ? { currency: e.workCurrency } : {}),
      ...(e.workAccepted !== undefined ? { accepted: e.workAccepted, via: e.workAcceptVia } : {}),
    }));
}

/** Treść SMS-a z prośbą o zgodę: co, ile i jak odpowiedzieć (PB-3: szkic, wysyła użytkownik). */
export const extraWorkSms = (site: string, w: Pick<ExtraWork, "label" | "amount" | "currency">) =>
  `Dzień dobry, na budowie ${site} proponuję roboty dodatkowe: ${w.label}${w.amount !== undefined ? `, kwota ${formatIn(w.currency, w.amount)}` : ", rozliczenie wg stawki"}. Proszę o odpowiedź TAK, jeśli się Pan/Pani zgadza.`;
