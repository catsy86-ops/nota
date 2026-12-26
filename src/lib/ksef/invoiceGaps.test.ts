import { describe, expect, it } from "vitest";
import { buildFa3Xml } from "./fa3";
import { invoiceGaps, splitPaymentApplies, type Invoice } from "./invoice";
import { cleanSellerPrefs } from "./sellerPrefs";

const full: Omit<Invoice, "number"> = {
  issueDate: "2026-12-26", saleDate: "2026-12-26", priceMode: "gross", lines: [],
  seller: { name: "Hydro", nip: "5265877635", address1: "Lipowa 5", address2: "30-001 Kraków" },
  buyer: { name: "Anna Nowak", nip: "", address1: "Polna 2", address2: "" },
  payment: { form: 6, account: "PL61109010140000071219812874" },
};
const fields = (inv: Omit<Invoice, "number">) => invoiceGaps(inv).map((g) => g.field);

describe("braki przed wystawieniem faktury (2.2)", () => {
  it("pełne dane: nic do sprawdzenia; kod pocztowy może być w pierwszym wierszu", () => {
    expect(fields(full)).toEqual([]);
    expect(fields({ ...full, seller: { ...full.seller, address1: "Lipowa 5, 30-001 Kraków", address2: "" } })).toEqual([]);
  });
  it("adres nabywcy, miejscowość sprzedawcy i konto przy przelewie; gotówka konta nie wymaga", () => {
    const bare = { ...full, seller: { ...full.seller, address2: " " }, buyer: { ...full.buyer, address1: " " }, payment: { form: 6 as const } };
    expect(fields(bare)).toEqual(["buyer.address", "seller.address2", "payment.account"]);
    expect(fields({ ...bare, payment: { form: 1 } })).toEqual(["buyer.address", "seller.address2"]);
  });
});

describe("podzielona płatność (2.8)", () => {
  const big = (gross: number, over: Partial<Invoice> = {}): Invoice => ({
    ...full, number: "FV/A/2026/001", buyer: { ...full.buyer, nip: "5260250274" },
    lines: [{ name: "Instalacja", unit: "usł.", qtyMilli: 1000, unitPrice: gross, rate: 23 }], ...over,
  });
  it("tylko firma, z VAT i powyżej 15 000 zł brutto", () => {
    expect(splitPaymentApplies(big(1_500_000))).toBe(false);
    expect(splitPaymentApplies(big(1_500_001))).toBe(true);
    expect(splitPaymentApplies(big(2_000_000, { buyer: full.buyer }))).toBe(false);
    const zw = big(2_000_000);
    expect(splitPaymentApplies({ ...zw, lines: zw.lines.map((l) => ({ ...l, rate: "zw" as const })) })).toBe(false);
  });
  it("bez dopisku jest na liście przed wystawieniem, z dopiskiem trafia do XML", () => {
    expect(fields(big(2_000_000))).toEqual(["splitPayment"]);
    expect(fields(big(2_000_000, { splitPayment: true }))).toEqual([]);
    expect(buildFa3Xml(big(2_000_000), 1_800_000_000_000)).toContain("<P_18A>2</P_18A>");
    expect(buildFa3Xml(big(2_000_000, { splitPayment: true }), 1_800_000_000_000)).toContain("<P_18A>1</P_18A>");
  });
});

it("status VAT sprzedawcy: tylko znane wartości, starsze dane bez pola zostają bez wyboru (2.1)", () => {
  expect(cleanSellerPrefs({ name: "A", vat: "exempt" }).vat).toBe("exempt");
  expect(cleanSellerPrefs({ name: "A", vat: "inne" })).not.toHaveProperty("vat");
  expect(cleanSellerPrefs({ name: "A" })).not.toHaveProperty("vat");
});
