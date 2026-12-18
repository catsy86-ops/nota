import { describe, expect, it } from "vitest";
import { computeInvoice, qtyToDecimal, roundHalfUp, validateInvoice, type Invoice, type InvoiceLine } from "./invoice";

// P-3 planu ostatecznego (2026-12-10): mutanty, które przeżyły w walidacji `invoice.ts` — puste komunikaty
// (nikt nie sprawdzał treści) i granice długości (dokładnie limit vs limit + 1).
// Mutanty równoważne (bez testu): kotwice `DATE_RE` (napis z doklejonym znakiem i tak odpada na porównaniu z zakresem
// dat albo na `new Date`), `/./` zamiast `/^./` w numerze pozycji (bez flagi `g` oba zamieniają pierwszy znak),
// `qtyMilli >= 0` w kontroli przepełnienia (zero i tak jest błędem ilości, a 0 × cena nie przepełnia).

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
const correction = (over: Partial<NonNullable<Invoice["correction"]>> = {}): NonNullable<Invoice["correction"]> => ({
  originalNumber: "FV/1", originalIssueDate: "2026-11-01", reason: "Rabat", type: 2, linesBefore: [line({ unitPrice: 20000 })], ...over,
});
const x = (n: number) => "x".repeat(n);

describe("każdy błąd ma komunikat (mutanty: pusty napis)", () => {
  it("faktura ze wszystkim źle: każdy problem ma treść, a pola się nie powtarzają poza pozycjami", () => {
    const bad = invoice({
      number: " ", issueDate: "2026-13-01", saleDate: "", seller: { name: "", nip: "1", address1: "" },
      buyer: { name: "", nip: "123", address1: x(513) },
      lines: [line({ name: "", unit: " ", qtyMilli: 0, unitPrice: -1, rate: 7 as InvoiceLine["rate"] }), line({ qtyMilli: 1_000_000, unitPrice: 1e13 })],
      correction: correction({ originalNumber: "", originalIssueDate: "x", ksefNumber: "zly", reason: "", type: 3 as 1, linesBefore: [] }),
      payment: { form: 6, dueDate: "jutro", account: "PL12" } as Invoice["payment"],
    });
    const problems = validateInvoice(bad);
    expect(problems.map((p) => p.field)).toEqual(expect.arrayContaining([
      "number", "issueDate", "saleDate", "seller.name", "seller.nip", "seller.address", "buyer.name", "buyer.address", "buyer.nip",
      "lines.0.name", "lines.0.unit", "lines.0.qty", "lines.0.price", "lines.0.rate", "lines.1.price",
      "correction.number", "correction.date", "correction.ksef", "correction.reason", "correction.type", "correction.lines",
      "payment.dueDate", "payment.account",
    ]));
    for (const p of problems) expect(p.message.trim().length, p.field).toBeGreaterThan(5);
  });

  it("pusta faktura, za dużo pozycji, korekta bez zmian i zbyt duża kwota — też z treścią", () => {
    const msgs = [
      ...validateInvoice(invoice({ lines: [] })),
      ...validateInvoice(invoice({ lines: Array.from({ length: 201 }, () => line()) })),
      ...validateInvoice(invoice({ correction: correction({ linesBefore: [line()] }) })),
      ...validateInvoice(invoice({ lines: Array.from({ length: 2 }, () => line({ qtyMilli: 900, unitPrice: 1e13 })) })),
    ];
    expect(msgs.map((p) => p.message)).toEqual([
      "Dodaj co najmniej jedną pozycję.",
      "Najwyżej 200 pozycji.",
      "Korekta nic nie zmienia: pozycje są takie same jak na fakturze korygowanej.",
      "Kwota faktury jest zbyt duża.",
    ]);
  });

  it("numer pozycji w komunikacie: wielka litera na początku, także „Przed korektą”", () => {
    const p = validateInvoice(invoice({ lines: [line(), line({ unit: "" })], correction: correction({ linesBefore: [line({ unit: "" })] }) }));
    expect(p.map((q) => q.message)).toEqual(expect.arrayContaining(["Pozycja 2: jednostka.", "Przed korektą, pozycja 1: jednostka."]));
  });
});

describe("granice długości: dokładnie limit przechodzi, o jeden znak więcej nie (mutanty: >= zamiast >)", () => {
  it("strony: nazwa i wiersze adresu do 512 znaków", () => {
    const at = (n: number) => fields(invoice({
      seller: { name: x(n), nip: "5260250274", address1: x(n), address2: x(n) },
      buyer: { name: x(n), nip: "", address1: x(n), address2: x(n) },
    }));
    expect(at(512)).toEqual([]);
    expect(at(513)).toEqual(["seller.name", "seller.address", "buyer.name", "buyer.address"]);
    expect(fields(invoice({ seller: { name: "S", nip: "5260250274", address1: "A", address2: x(513) } }))).toEqual(["seller.address"]);
    expect(fields(invoice({ buyer: { name: "B", nip: "", address1: "A", address2: x(513) } }))).toEqual(["buyer.address"]);
  });

  it("korekta: numer i przyczyna do 256 znaków", () => {
    expect(fields(invoice({ correction: correction({ originalNumber: x(256), reason: x(256) }) }))).toEqual([]);
    expect(fields(invoice({ correction: correction({ originalNumber: x(257), reason: x(257) }) }))).toEqual(["correction.number", "correction.reason"]);
  });

  it("rachunek: IBAN albo 26 cyfr z poprawną sumą kontrolną (Fala 1, 1.5)", () => {
    const acc = (account: string) => fields(invoice({ payment: { form: 6, account } as Invoice["payment"] }));
    expect(acc("PL61 1090 1014 0000 0712 1981 2874")).toEqual([]);
    expect(acc("61109010140000071219812874")).toEqual([]);
    expect(acc("DE89 3704 0044 0532 0130 00")).toEqual([]);
    expect(acc("PL61 1090 1014 0000 0712 1981 2875")).toEqual(["payment.account"]);
    expect(acc("1234567890")).toEqual(["payment.account"]);
    expect(acc("61109010140000071219812874<x>")).toEqual(["payment.account"]);
  });
  it("cena do 1e13 groszy włącznie", () => {
    expect(fields(invoice({ lines: [line({ qtyMilli: 1, unitPrice: 1e13 })] }))).toEqual([]);
    expect(fields(invoice({ lines: [line({ qtyMilli: 1, unitPrice: 1e13 + 1 })] }))).toEqual(["lines.0.price"]);
  });
});

describe("przepełnienie wartości pozycji (mutanty warunku `else if`)", () => {
  it("niecałkowita ilość: tylko błąd ilości, bez drugiego błędu ceny", () => {
    expect(fields(invoice({ lines: [line({ qtyMilli: 1_000_000.5, unitPrice: 1e13 })] }))).toEqual(["lines.0.qty"]);
  });
  it("iloczyn tuż poniżej i powyżej MAX_SAFE_INTEGER", () => {
    expect(fields(invoice({ lines: [line({ qtyMilli: 1, unitPrice: 9e12 })] }))).toEqual([]);
    expect(fields(invoice({ lines: [line({ qtyMilli: 1001, unitPrice: 9e12 })] }))).toContain("lines.0.price");
  });
});

describe("zaokrąglenia i zapis ilości (mutanty: - EPSILON, /0+/, <= 0)", () => {
  it("roundHalfUp: połówki od zera", () => {
    expect(roundHalfUp(0.5)).toBe(1);
    expect(roundHalfUp(-0.5)).toBe(-1);
    expect(roundHalfUp(2.5)).toBe(3);
  });
  it("qtyToDecimal: zero w środku części ułamkowej zostaje, zero bez minusa", () => {
    expect(qtyToDecimal(1050)).toBe("1.05");
    expect(qtyToDecimal(1500)).toBe("1.5");
    expect(qtyToDecimal(1000)).toBe("1");
    expect(qtyToDecimal(0)).toBe("0");
    expect(qtyToDecimal(-1500)).toBe("-1.5");
  });
});

describe("pola z samych spacji (mutanty: brak trim)", () => {
  it("nazwa nabywcy ze spacji to brak nazwy; NIP nabywcy ze spacji to konsument, nie błąd", () => {
    expect(fields(invoice({ buyer: { name: "   ", nip: "", address1: "A" } }))).toEqual(["buyer.name"]);
    expect(fields(invoice({ buyer: { name: "B", nip: "   ", address1: "A" } }))).toEqual([]);
  });
});

describe("numer KSeF faktury korygowanej (mutanty klas znaków w KSEF_NUMBER_RE)", () => {
  const ksef = (ksefNumber: string) => fields(invoice({ correction: correction({ ksefNumber }) })).includes("correction.ksef");
  it("poprawne: NIP (obie odmiany 2. i 3. cyfry), M i 9 cyfr, trzy litery i 7 cyfr; myślnik w środku opcjonalny", () => {
    for (const ok of [
      "5265877635-20250826-0100001AF629-AF",
      "5265877635-20250826-010000-1AF629-AF",
      "1300000000-21000101-ABCDEF-123456-0A",
      "M123456789-30001231-ABCDEF123456-FF",
      "ABC1234567-20261115-000000000000-00",
    ]) expect(ksef(ok), ok).toBe(false);
  });
  it("niepoprawne: zera na 2. i 3. pozycji, za krótkie M, dwie litery, małe litery, zły miesiąc, dzień i rok, małe hex", () => {
    for (const bad of [
      "1000000000-20250826-0100001AF629-AF",
      "M12345678-20250826-0100001AF629-AF",
      "AB12345678-20250826-0100001AF629-AF",
      "abc1234567-20250826-0100001AF629-AF",
      "5265877635-20251326-0100001AF629-AF",
      "5265877635-20250832-0100001AF629-AF",
      "5265877635-20250826-0100001af629-AF",
      "5265877635-20190826-0100001AF629-AF",
    ]) expect(ksef(bad), bad).toBe(true);
  });
});

describe("granice kwot (mutanty: >= zamiast >)", () => {
  it("iloczyn ilości i ceny równy dokładnie MAX_SAFE_INTEGER jeszcze przechodzi", () => {
    // 2⁵³ − 1 = 6361 × 69431 × 20394401 — obie liczby mieszczą się w limitach ilości i ceny.
    expect(441_650_591 * 20_394_401).toBe(Number.MAX_SAFE_INTEGER);
    expect(fields(invoice({ lines: [line({ qtyMilli: 441_650_591, unitPrice: 20_394_401, rate: 0 })] }))).toEqual([]);
  });
  it("kwota faktury dokładnie 1e13 groszy jeszcze przechodzi (stawka 0%: brutto = netto, dwie pozycje po 5e12)", () => {
    expect(fields(invoice({ lines: [line({ qtyMilli: 500, unitPrice: 1e13, rate: 0 }), line({ qtyMilli: 500, unitPrice: 1e13, rate: 0 })] }))).toEqual([]);
    expect(fields(invoice({ lines: [line({ qtyMilli: 500, unitPrice: 1e13, rate: 0 }), line({ qtyMilli: 501, unitPrice: 1e13, rate: 0 })] }))).toEqual(["lines"]);
  });
});

describe("druga runda P-3 (mutanty po pierwszym pomiarze)", () => {
  it("cena brutto: sumy liczą się od brutto, nie od sumy netto pozycji", () => {
    // Dwie pozycje po 1,00 zł brutto, 23%: brutto 2,00 zł, netto round(200 / 1,23) = 163 gr, VAT 37 gr.
    // Liczone od netto pozycji (81 + 81) dałoby 162 + 37 = 199 gr brutto.
    const t = computeInvoice({ priceMode: "gross", lines: [line({ unitPrice: 100 }), line({ unitPrice: 100 })] });
    expect([t.net, t.vat, t.gross]).toEqual([163, 37, 200]);
  });
  it("NIP w numerze KSeF z zerem na 2. pozycji (tylko pierwsza odmiana wzorca)", () => {
    expect(fields(invoice({ correction: correction({ ksefNumber: "5065877635-20250826-0100001AF629-AF" }) }))).toEqual([]);
  });
  it("za długi tylko pierwszy wiersz adresu sprzedawcy", () => {
    expect(fields(invoice({ seller: { name: "S", nip: "5260250274", address1: x(513), address2: "B" } }))).toEqual(["seller.address"]);
  });
});
