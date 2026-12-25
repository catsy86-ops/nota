import { dniPl } from "@/lib/plural";
import { money } from "./billing";
import { normalizePhone } from "./boss";

/**
 * B4.2: Przypomnienie o należności. Na Dziś: „Lipowa: 2 400 zł czeka 14 dni".
 * Wysyłanie SMS/WhatsApp z kwotą i numerem konta.
 */

export interface PaymentReminder {
  siteId: string;        // ID budowy (np. "Lipowa")
  amount: number;        // kwota w zł
  dueDate: number;       // timestamp
  sent?: number;         // timestamp wysłania przypomnienia (undefined = nie wysłano)
}

export interface BankAccount {
  number: string;        // nr konta (IBAN)
  owner: string;         // nazwa właściciela
}

export function daysWaiting(dueDate: number, now = Date.now()): number {
  // Różnica zegarowa, nie 24 h * n: między terminem a dziś może być zmiana czasu (doba 23/25 h), D9 audytu.
  const shiftMin = new Date(dueDate).getTimezoneOffset() - new Date(now).getTimezoneOffset();
  const days = Math.floor((now - dueDate + shiftMin * 60_000) / (24 * 60 * 60 * 1000));
  return Math.max(0, days);
}

export function formatPaymentMessage(siteName: string, amount: number, days: number, account?: BankAccount): string {
  const message = `${siteName}: ${money(amount)} czeka ${dniPl(days)}`;
  if (account) {
    return `${message}\nKonto: ${account.number}`;
  }
  return message;
}

/*
 * Numer w linkach czyści `normalizePhone`: same cyfry z kierunkowym (polski dostaje 48), więc nic nie dopisze parametrów linku.
 * Zły numer = link bez odbiorcy; wybiera się go w SMS-ach albo WhatsAppie.
 */
export function generateSMSLink(message: string, phone: string): string {
  const n = normalizePhone(phone);
  return `sms:${n ? `+${n}` : ""}?body=${encodeURIComponent(message)}`;
}

export function generateWhatsAppLink(message: string, phone: string): string {
  return `https://wa.me/${normalizePhone(phone) ?? ""}?text=${encodeURIComponent(message)}`;
}
