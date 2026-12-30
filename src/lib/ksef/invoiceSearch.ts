import { fold } from "@/lib/fold";
import type { InvoiceRecord } from "./yInvoices";

/** Faktury po numerze, nabywcy i jego NIP-ie, bez ogonków i wielkości liter; każde słowo musi paść. Puste zapytanie — nic. */
export function searchInvoices(records: readonly InvoiceRecord[], query: string): InvoiceRecord[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return records.filter((r) => {
    const hay = fold(`${r.number} ${r.invoice.buyer.name} ${r.invoice.buyer.nip} ${r.invoice.buyer.nip.replace(/\D/g, "")}`);
    return words.every((w) => hay.includes(w));
  });
}
