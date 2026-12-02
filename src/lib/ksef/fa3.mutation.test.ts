import { describe, expect, it } from "vitest";
import { buildFa3Xml, invoiceFileName } from "./fa3";
import type { Invoice } from "./invoice";
import { normalizeNip } from "./nip";
import { findGaps } from "./numbering";

// A4.7 (testy mutacyjne, 2026-12-02): przypadki dopisane po przeglądzie mutantów, które przeżyły w `fa3.ts`,
// `numbering.ts` i `nip.ts` (Stryker, `stryker.config.json`). Mutanty równoważne (bez testu): `check !== 10` w `nip.ts`
// (cyfra nigdy nie równa się 10), `p.seq >= max` w `nextInvoiceNumber`.

const invoice = (over: Partial<Invoice> = {}): Invoice => ({
  number: "FV/A/2026/12/001", issueDate: "2026-12-01", saleDate: "2026-12-01",
  seller: { name: "Jan Kowalski Hydraulik", nip: "5260250274", address1: "ul. Lipowa 5", address2: "30-001 Kraków" },
  buyer: { name: "Anna Nowak", nip: "", address1: "ul. Polna 2" },
  priceMode: "net",
  lines: [{ name: "Wymiana baterii", unit: "szt.", qtyMilli: 1000, unitPrice: 10000, rate: 23 }],
  ...over,
});

const parse = (xml: string) => {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
  return doc;
};
const text = (doc: Document, tag: string) => [...doc.getElementsByTagName(tag)].map((n) => n.textContent);

describe("buildFa3Xml: dokument poprawny składniowo i pola na miejscu", () => {
  it("zwykła faktura netto: domknięte <Fa> i <Faktura>, VAT, P_9A/P_11, suma per stawka", () => {
    const doc = parse(buildFa3Xml(invoice(), 0));
    expect(doc.documentElement.localName).toBe("Faktura");
    expect(text(doc, "RodzajFaktury")).toEqual(["VAT"]);
    expect(text(doc, "P_9A")).toEqual(["100.00"]);
    expect(text(doc, "P_11")).toEqual(["100.00"]);
    expect(text(doc, "P_13_1")).toEqual(["100.00"]);
    expect(text(doc, "P_14_1")).toEqual(["23.00"]);
    expect(doc.getElementsByTagName("DaneFaKorygowanej")).toHaveLength(0);
  });

  it("faktura brutto: P_9B i P_11A", () => {
    const doc = parse(buildFa3Xml(invoice({ priceMode: "gross", lines: [{ name: "X", unit: "szt.", qtyMilli: 1000, unitPrice: 12300, rate: 23 }] }), 0));
    expect(text(doc, "P_9B")).toEqual(["123.00"]);
    expect(text(doc, "P_11A")).toEqual(["123.00"]);
  });

  it("stawka 0%: tylko P_13_6_1, bez kwoty podatku", () => {
    const doc = parse(buildFa3Xml(invoice({ lines: [{ name: "X", unit: "szt.", qtyMilli: 1000, unitPrice: 5000, rate: 0 }] }), 0));
    expect(text(doc, "P_13_6_1")).toEqual(["50.00"]);
    expect(doc.getElementsByTagName("Fa")[0].innerHTML).not.toMatch(/P_14/);
  });

  it("nabywca bez adresu — bez elementu adresu", () => {
    const doc = parse(buildFa3Xml(invoice({ buyer: { name: "Anna", nip: "", address1: "  " } }), 0));
    expect(doc.getElementsByTagName("Podmiot2")[0].getElementsByTagName("Adres")).toHaveLength(0);
  });

  it("korekta: KOR i dane faktury korygowanej", () => {
    const doc = parse(buildFa3Xml(invoice({ correction: { originalNumber: "FV/1", originalIssueDate: "2026-11-01", reason: "Rabat", type: 2, linesBefore: invoice().lines } }), 0));
    expect(text(doc, "RodzajFaktury")).toEqual(["KOR"]);
    expect(text(doc, "DataWystFaKorygowanej")).toEqual(["2026-11-01"]);
    expect(text(doc, "NrFaKorygowanej")).toEqual(["FV/1"]);
  });

  it("przelew: numer rachunku bez spacji; pusty albo z samych spacji — bez rachunku", () => {
    const pay = (account?: string) => parse(buildFa3Xml(invoice({ payment: { form: 6, ...(account === undefined ? {} : { account }) } }), 0));
    expect(text(pay("12 3456 7890 12"), "NrRB")).toEqual(["123456789012"]);
    expect(pay("   ").getElementsByTagName("RachunekBankowy")).toHaveLength(0);
    expect(pay().getElementsByTagName("RachunekBankowy")).toHaveLength(0);
  });
});

describe("invoiceFileName (mutanty wyrażeń regularnych)", () => {
  it("encje znikają w całości, ciągi znaków zastąpione jednym myślnikiem, myślniki z brzegów zdjęte", () => {
    expect(invoiceFileName("FV/A/2026/11/001")).toBe("FV-A-2026-11-001.xml");
    expect(invoiceFileName("A & B")).toBe("A-B.xml");
    expect(invoiceFileName("--FV//1--")).toBe("FV-1.xml");
    expect(invoiceFileName("/// ")).toBe("faktura.xml");
    expect(invoiceFileName("x".repeat(100))).toBe(`${"x".repeat(80)}.xml`);
  });
});

describe("findGaps i normalizeNip", () => {
  it("luki tylko w tej samej serii, roku i rodzaju; najwyższy numer nie jest luką", () => {
    const existing = ["FV/A/2026/001", "FV/A/2026/004", "FV/B/2026/002", "FV/A/2025/003", "FK/A/2026/002"];
    expect(findGaps("A", 2026, existing)).toEqual([2, 3]);
  });

  it("prefiks PL zdejmowany tylko z początku", () => {
    expect(normalizeNip("526PL")).toBe("526PL");
  });
});
