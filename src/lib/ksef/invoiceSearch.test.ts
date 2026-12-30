import { describe, expect, it } from "vitest";
import { searchInvoices } from "./invoiceSearch";
import type { InvoiceRecord } from "./yInvoices";

const record = { number: "FV/1/2026", invoice: { buyer: { name: "Zakład Łąka", nip: "526-025-02-74" } } } as unknown as InvoiceRecord;

describe("searchInvoices", () => {
  it.each(["526-025-02-74", "5260250274", "laka", "fv/1"])("znajduje po „%s”", (q) => {
    expect(searchInvoices([record], q)).toEqual([record]);
  });

  it("puste zapytanie niczego nie zwraca", () => {
    expect(searchInvoices([record], "  ")).toEqual([]);
  });
});
