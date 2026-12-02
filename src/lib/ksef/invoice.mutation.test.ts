import { describe, expect, it } from "vitest";
import { computeInvoice, computeLines, qtyToDecimal, toDecimal, validateInvoice, type Invoice, type InvoiceLine } from "./invoice";

// A4.7 (testy mutacyjne, 2026-12-01): przypadki dopisane po przeglądzie mutantów, które przeżyły w `invoice.ts`
// (Stryker, `stryker.config.json`). Każdy blok mówi, której pomyłki w kodzie nie łapały wcześniejsze testy.

const line = (over: Partial<InvoiceLine> = {}): InvoiceLine => ({ name: "Wymiana baterii", unit: "szt.", qtyMilli: 1000, unitPrice: 10000, rate: 23, ...over });
const invoice = (over: Partial<Invoice> = {}): Invoice => ({
  number: "FV/A/2026/12/001",
  issueDate: "2026-12-01",
  saleDate: "2026-12-01",
  seller: { name: "Jan Kowalski Hydraulik", nip: "5260250274", address1: "ul. Lipowa 5", address2: "30-001 Kraków" },
  buyer: { name: "Anna Nowak", nip: "", address1: "ul. Krótka 3" },
  priceMode: "net",
  lines: [line()],
  ...over,
});
const fields = (inv: Invoice) => validateInvoice(inv).map((p) => p.field);

describe("pozycja: netto ↔ brutto (mutant: dzielenie zamiast mnożenia przez 1 + stawka)", () => {
  it("cena netto: brutto pozycji = netto × 1,23", () => {
    expect(computeLines({ priceMode: "net", lines: [line({ unitPrice: 10000 })] }).lines[0]).toEqual({ net: 10000, gross: 12300 });
  });
  it("cena brutto: netto pozycji = brutto / 1,08", () => {
    expect(computeLines({ priceMode: "gross", lines: [line({ unitPrice: 10800, rate: 8 })] }).lines[0]).toEqual({ net: 10000, gross: 10800 });
  });
});

describe("korekta: sumy to różnica „po − przed” (mutant: dodawanie)", () => {
  it("obniżka ceny daje ujemne netto, VAT i brutto — per stawka i w sumie", () => {
    const totals = computeInvoice({
      priceMode: "net",
      lines: [line({ unitPrice: 8000 })],
      correction: { originalNumber: "FV/1", originalIssueDate: "2026-11-01", reason: "Rabat", type: 2, linesBefore: [line({ unitPrice: 10000 })] },
    });
    expect(totals.byRate).toEqual([{ rate: 23, net: -2000, vat: -460, gross: -2460 }]);
    expect([totals.net, totals.vat, totals.gross]).toEqual([-2000, -460, -2460]);
  });
  it("stawka obecna tylko przed korektą liczy się z minusem, tylko po — z plusem", () => {
    const totals = computeInvoice({
      priceMode: "net",
      lines: [line({ rate: 8, unitPrice: 5000 })],
      correction: { originalNumber: "FV/1", originalIssueDate: "2026-11-01", reason: "Zła stawka", type: 1, linesBefore: [line({ rate: 23, unitPrice: 5000 })] },
    });
    expect(totals.byRate).toEqual([
      { rate: 23, net: -5000, vat: -1150, gross: -6150 },
      { rate: 8, net: 5000, vat: 400, gross: 5400 },
    ]);
  });
});

describe("zapis kwot i ilości", () => {
  it("ujemne grosze i ujemne ilości mają minus (korekta)", () => {
    expect(toDecimal(-2460)).toBe("-24.60");
    expect(qtyToDecimal(-1500)).toBe("-1.5");
    expect(qtyToDecimal(2000)).toBe("2");
  });
});

describe("daty: zakres i format (mutanty: kotwice wyrażenia, granice)", () => {
  it.each([
    ["2025-09-01", true], ["2025-08-31", false], ["2049-12-31", true], ["2050-01-01", false],
    ["x2026-12-01", false], ["2026-12-01x", false], ["2026-02-30", false],
  ])("%s → poprawna: %s", (date, ok) => {
    expect(fields(invoice({ issueDate: date })).includes("issueDate")).toBe(!ok);
  });
});

describe("walidacja: każde pole zgłasza własny błąd (mutanty: warunek zawsze fałszywy)", () => {
  it("poprawna faktura nie ma problemów", () => expect(validateInvoice(invoice())).toEqual([]));
  it.each<[string, Partial<Invoice>]>([
    ["number", { number: " " }],
    ["number", { number: "x".repeat(257) }],
    ["saleDate", { saleDate: "2026-13-01" }],
    ["seller.name", { seller: { name: " ", nip: "5260250274", address1: "a" } }],
    ["seller.name", { seller: { name: "x".repeat(513), nip: "5260250274", address1: "a" } }],
    ["seller.address", { seller: { name: "Jan", nip: "5260250274", address1: " " } }],
    ["seller.address", { seller: { name: "Jan", nip: "5260250274", address1: "a", address2: "x".repeat(513) } }],
    ["buyer.name", { buyer: { name: "x".repeat(513), nip: "", address1: "" } }],
    ["buyer.address", { buyer: { name: "Anna", nip: "", address1: "x".repeat(513) } }],
    ["buyer.address", { buyer: { name: "Anna", nip: "", address1: "", address2: "x".repeat(513) } }],
    ["lines", { lines: [] }],
    ["lines", { lines: Array.from({ length: 201 }, () => line()) }],
    ["lines.0.name", { lines: [line({ name: "x".repeat(257) })] }],
    ["lines.0.unit", { lines: [line({ unit: " " })] }],
    ["lines.0.qty", { lines: [line({ qtyMilli: 0 })] }],
    ["lines.0.qty", { lines: [line({ qtyMilli: 1e12 + 1 })] }],
    ["lines.0.price", { lines: [line({ unitPrice: -1 })] }],
    ["lines.0.price", { lines: [line({ unitPrice: 1e13 + 1 })] }],
    ["lines.0.price", { lines: [line({ qtyMilli: 1e9, unitPrice: 1e10 })] }],
    ["payment.dueDate", { payment: { form: 6, dueDate: "jutro" } }],
    ["payment.account", { payment: { form: 6, account: "12 3456 78" } }],
    ["payment.account", { payment: { form: 6, account: "1".repeat(35) } }],
  ])("%s", (field, over) => {
    expect(fields(invoice(over))).toContain(field);
  });

  it("granice, które jeszcze przechodzą", () => {
    expect(fields(invoice({ number: "x".repeat(256) }))).not.toContain("number");
    expect(fields(invoice({ lines: [line({ name: "x".repeat(256), qtyMilli: 1e12, unitPrice: 0 })] }))).toEqual([]);
    expect(fields(invoice({ lines: Array.from({ length: 200 }, () => line()) }))).toEqual([]);
    expect(fields(invoice({ payment: { form: 6, account: "12 1020 1026 0000 0402 0123 4567" } }))).toEqual([]);
    // Rachunek sprawdzany tylko przy przelewie.
    expect(fields(invoice({ payment: { form: 1, account: "1" } }))).toEqual([]);
  });

  it("komunikat pozycji ma numer od 1 i wielką literę (także „Przed korektą”)", () => {
    const msg = validateInvoice(invoice({ lines: [line(), line({ unit: " " })] })).find((p) => p.field === "lines.1.unit")!.message;
    expect(msg).toBe("Pozycja 2: jednostka.");
  });
});

describe("walidacja korekty", () => {
  const base = { originalNumber: "FV/1", originalIssueDate: "2026-11-01", reason: "Rabat", type: 2 as const, linesBefore: [line({ unitPrice: 12000 })] };
  const corr = (over: Partial<Invoice["correction"] & object>) => invoice({ correction: { ...base, ...over } });

  it("poprawna korekta nie ma problemów; pusta lista pozycji po korekcie jest dozwolona", () => {
    expect(validateInvoice(corr({}))).toEqual([]);
    expect(fields(invoice({ lines: [], correction: base }))).toEqual([]);
  });
  it.each<[string, Partial<Invoice["correction"] & object>]>([
    ["correction.number", { originalNumber: " " }],
    ["correction.number", { originalNumber: "x".repeat(257) }],
    ["correction.date", { originalIssueDate: "2026-11-31" }],
    ["correction.ksef", { ksefNumber: "zły" }],
    ["correction.reason", { reason: " " }],
    ["correction.reason", { reason: "x".repeat(257) }],
    ["correction.type", { type: 3 as unknown as 1 }],
    ["correction.lines", { linesBefore: [] }],
    ["lines.0.unit", { linesBefore: [line({ unit: "" })] }],
    ["correction.lines", { linesBefore: [line()] }],
  ])("%s", (field, over) => {
    expect(fields(corr(over))).toContain(field);
  });
  it("numer KSeF: poprawny przechodzi, a doklejony znak z przodu lub z tyłu nie", () => {
    const ok = "5260250274-20261101-0123456789AB-CD";
    expect(fields(corr({ ksefNumber: ok }))).not.toContain("correction.ksef");
    expect(fields(corr({ ksefNumber: `x${ok}` }))).toContain("correction.ksef");
    expect(fields(corr({ ksefNumber: `${ok}x` }))).toContain("correction.ksef");
  });
  it("komunikat pozycji sprzed korekty zaczyna się od „Przed korektą”", () => {
    const p = validateInvoice(corr({ linesBefore: [line({ unit: "" })] })).find((x) => x.message.startsWith("Przed"));
    expect(p?.message).toBe("Przed korektą, pozycja 1: jednostka.");
  });
});
