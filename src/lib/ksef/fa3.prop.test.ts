import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { buildFa3Xml, invoiceFileName } from "./fa3";
import { computeInvoice, INVOICE_RATES, qtyToDecimal, toDecimal, validateInvoice, type Invoice, type InvoiceLine, type VatRate } from "./invoice";
import { escapeXml, stripInvalidXml } from "./xml";

/**
 * 4.7 planu dopracowania: własności XML FA(3) i sum faktury (przykłady: `ksef.test.ts`, `fa3.mutation.test.ts`). Kwoty sprawdza
 * niezależny rachunek na `BigInt` — „pół grosza w górę” liczone dokładnie, bez `float`.
 */
const NIP = "1234563218";
/** Tekst użytkownika: zwykły, ze znakami XML, z próbą wstrzyknięcia i ze znakami, których XML 1.0 nie dopuszcza. */
const text = fc.oneof(
  fc.string({ minLength: 1, maxLength: 40, unit: "binary" }),
  fc.string({ minLength: 1, maxLength: 40 }),
  fc.constantFrom("</P_7><P_7>x", "]]>", "<!-- -->", "&amp;", "&#0;", "a\u0000b", "\ud800x", "Zażółć „gęślą” 5 < 6 & 7", "<?xml?>"),
);
/** Tekst, z którego po oczyszczeniu coś zostaje — takie pola są na fakturze wymagane. */
const required = text.filter((s) => stripInvalidXml(s).trim().length > 0);
const line = fc.record({
  name: required, unit: fc.constantFrom("szt.", "godz.", "m<2>"), qtyMilli: fc.integer({ min: 1, max: 5_000_000 }),
  unitPrice: fc.integer({ min: 0, max: 5_000_000 }), rate: fc.constantFrom(...INVOICE_RATES),
}) as fc.Arbitrary<InvoiceLine>;
const lines = fc.array(line, { minLength: 1, maxLength: 6 });
const party = (nip: fc.Arbitrary<string>) => fc.record({ name: required, nip, address1: required, address2: fc.option(text, { nil: undefined }) });
const plain: fc.Arbitrary<Invoice> = fc.record({
  number: required, issueDate: fc.constant("2026-11-02"), saleDate: fc.constant("2026-11-01"), seller: party(fc.constant(NIP)),
  buyer: party(fc.constantFrom("", NIP)), priceMode: fc.constantFrom("net" as const, "gross" as const), lines, exemption: required,
  payment: fc.option(fc.record({ dueDate: fc.constantFrom(undefined, "2026-11-16"), form: fc.constantFrom(1 as const, 2 as const, 6 as const, 7 as const) }), { nil: undefined }),
});
const corrected: fc.Arbitrary<Invoice> = fc.tuple(plain, lines, required, fc.constantFrom(1 as const, 2 as const)).map(([inv, before, reason, type]) => ({
  ...inv, correction: { originalNumber: "FV/A/2026/10/001", originalIssueDate: "2026-10-02", reason, type, linesBefore: before },
}));
const invoice = fc.oneof(plain, corrected);

const parse = (xml: string) => new DOMParser().parseFromString(xml, "application/xml");
const all = (doc: Document, name: string) => [...doc.getElementsByTagName(name)].map((e) => e.textContent ?? "");
/** Parser XML zamienia CR i CRLF na LF (XML 1.0 §2.11). */
const read = (s: string) => stripInvalidXml(s).replace(/\r\n?/g, "\n");
const grosze = (s: string) => {
  const m = /^(-?)(\d+)\.(\d{2})$/.exec(s);
  if (!m) throw new Error(`zła kwota: ${s}`);
  return Number(`${m[1]}${m[2]}${m[3]}`);
};
/** `n / d` zaokrąglone do całości, połówki od zera (dla n ≥ 0). */
const half = (n: bigint, d: bigint) => (2n * n + d) / (2n * d);
/** Wzorcowe sumy jednej stawki z definicji w `computeLines`, dokładnie. */
function exact(list: InvoiceLine[], mode: Invoice["priceMode"], rate: VatRate) {
  const pct = BigInt(rate === "zw" ? 0 : rate);
  const value = list.filter((l) => l.rate === rate).reduce((s, l) => s + half(BigInt(l.qtyMilli) * BigInt(l.unitPrice), 1000n), 0n);
  if (mode === "net") { const vat = half(value * pct, 100n); return { net: value, vat, gross: value + vat }; }
  const net = half(value * 100n, 100n + pct);
  return { net, vat: value - net, gross: value };
}

describe("własności XML FA(3) (4.7)", () => {
  it("dowolny tekst daje poprawny XML, a pola czytają się z powrotem co do znaku", () => {
    fc.assert(fc.property(invoice, (inv) => {
      const doc = parse(buildFa3Xml(inv, 1_760_000_000_000));
      expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
      const rows = [...(inv.correction?.linesBefore ?? []), ...inv.lines];
      expect(all(doc, "P_7")).toEqual(rows.map((l) => read(l.name)));
      expect(all(doc, "P_8A")).toEqual(rows.map((l) => l.unit));
      expect(all(doc, "P_2")).toEqual([read(inv.number)]);
      expect(all(doc, "Nazwa")).toEqual([read(inv.seller.name), read(inv.buyer.name)]);
      expect(all(doc, "PrzyczynaKorekty")).toEqual(inv.correction ? [read(inv.correction.reason)] : []);
    }), { numRuns: 200, seed: 47 });
  });

  it("tekst nie zmienia struktury: te same elementy w tej samej kolejności co przy zwykłych nazwach", () => {
    const names = (inv: Invoice) => [...parse(buildFa3Xml(inv, 0)).getElementsByTagName("*")].map((e) => e.nodeName);
    const tame = (l: InvoiceLine): InvoiceLine => ({ ...l, name: "x", unit: "szt." });
    fc.assert(fc.property(invoice, (inv) => {
      const c = inv.correction;
      expect(names(inv)).toEqual(names({
        ...inv, number: "1", lines: inv.lines.map(tame), ...(c ? { correction: { ...c, reason: "x", linesBefore: c.linesBefore.map(tame) } } : {}),
        seller: { ...inv.seller, name: "x", address1: "x", address2: inv.seller.address2?.trim() ? "x" : "" },
        buyer: { ...inv.buyer, name: "x", address1: "x", address2: inv.buyer.address2?.trim() ? "x" : "" },
      }));
    }), { numRuns: 150, seed: 47 });
  });

  it("kwoty w XML: P_13 + P_14 = P_15, wiersze ponumerowane od 1, stan przed korektą oznaczony", () => {
    fc.assert(fc.property(invoice, (inv) => {
      const doc = parse(buildFa3Xml(inv, 0));
      const sums = ["P_13_1", "P_14_1", "P_13_2", "P_14_2", "P_13_3", "P_14_3", "P_13_6_1", "P_13_7"].flatMap((n) => all(doc, n)).map(grosze);
      expect(sums.reduce((a, b) => a + b, 0)).toBe(grosze(all(doc, "P_15")[0]));
      const before = inv.correction?.linesBefore.length ?? 0;
      expect(all(doc, "NrWierszaFa")).toEqual(Array.from({ length: before + inv.lines.length }, (_, i) => String(i + 1)));
      const rows = [...doc.getElementsByTagName("FaWiersz")];
      expect(rows.map((r) => r.getElementsByTagName("StanPrzed").length)).toEqual(rows.map((_, i) => (i < before ? 1 : 0)));
    }), { numRuns: 150, seed: 47 });
  });

  it("sumy per stawka zgadzają się z dokładnym rachunkiem co do grosza", () => {
    fc.assert(fc.property(lines, fc.constantFrom("net" as const, "gross" as const), (list, priceMode) => {
      const got = computeInvoice({ lines: list, priceMode });
      expect(got.byRate.map((r) => r.rate)).toEqual(INVOICE_RATES.filter((r) => list.some((l) => l.rate === r)));
      for (const r of got.byRate) {
        const want = exact(list, priceMode, r.rate);
        expect(r, `stawka ${r.rate}, ceny ${priceMode}`).toEqual({ rate: r.rate, net: Number(want.net), vat: Number(want.vat), gross: Number(want.gross) });
      }
      expect(got.net + got.vat).toBe(got.gross);
    }), { numRuns: 2000, seed: 47 });
  });

  it("korekta = po − przed w każdej stawce, a korekta odwrotna daje te same kwoty z minusem", () => {
    fc.assert(fc.property(lines, lines, fc.constantFrom("net" as const, "gross" as const), (before, after, priceMode) => {
      const c = { originalNumber: "1", originalIssueDate: "2026-10-01", reason: "x", type: 1 as const };
      const there = computeInvoice({ lines: after, priceMode, correction: { ...c, linesBefore: before } });
      const back = computeInvoice({ lines: before, priceMode, correction: { ...c, linesBefore: after } });
      expect(back.byRate.map((r) => [r.rate, r.net + 0, r.vat + 0, r.gross + 0])).toEqual(there.byRate.map((r) => [r.rate, 0 - r.net, 0 - r.vat, 0 - r.gross]));
      for (const r of there.byRate) {
        const a = exact(after, priceMode, r.rate);
        const b = exact(before, priceMode, r.rate);
        expect([r.net, r.vat, r.gross]).toEqual([Number(a.net - b.net), Number(a.vat - b.vat), Number(a.gross - b.gross)]);
      }
    }), { numRuns: 300, seed: 47 });
  });

  it("zapis dziesiętny kwoty i ilości wraca do tej samej liczby", () => {
    fc.assert(fc.property(fc.integer({ min: -1e13, max: 1e13 }), (n) => {
      expect(grosze(toDecimal(n)) + 0).toBe(n + 0);
      const q = qtyToDecimal(n);
      expect(q).toMatch(/^-?\d+(\.\d{0,2}[1-9])?$/);
      const [whole, frac = ""] = q.replace("-", "").split(".");
      expect(Number(whole + frac.padEnd(3, "0")) * (n < 0 ? -1 : 1) + 0).toBe(n + 0);
    }), { numRuns: 500, seed: 47 });
  });

  it("nazwa pliku: niepusta, bez ukośników i znaków specjalnych, w limicie", () => {
    fc.assert(fc.property(fc.oneof(text, fc.string({ maxLength: 200, unit: "binary" })), (n) => {
      expect(invoiceFileName(n)).toMatch(/^[\p{L}\p{N}._-]{1,80}\.xml$/u);
    }), { numRuns: 500, seed: 47 });
  });

  it("escapeXml: w wyniku nie ma gołych znaków XML, a czysty tekst zostaje bez zmian", () => {
    fc.assert(fc.property(text, (s) => {
      const out = escapeXml(s);
      expect(out).not.toMatch(/[<>"']|&(?!(amp|lt|gt|quot|apos);)/);
      expect(stripInvalidXml(stripInvalidXml(s))).toBe(stripInvalidXml(s));
    }), { numRuns: 500, seed: 47 });
  });

  // Znaleziony błąd (4.7): `validateInvoice` sprawdza `name.trim()`, a `tag()` usuwa dopiero później znaki niedozwolone
  // w XML, więc nazwa z samych takich znaków przechodzi i zostawia puste P_7. Naprawione 2026-12-24.
  it("nazwa pozycji z samych znaków niedozwolonych w XML nie przechodzi walidacji", () => {
    const party = { name: "Firma Przykładowa", nip: NIP, address1: "Przykładowa 1" };
    const inv: Invoice = {
      number: "1", issueDate: "2026-11-02", saleDate: "2026-11-01", seller: party, buyer: { ...party, nip: "" }, priceMode: "net",
      lines: [{ name: "\u0001", unit: "szt.", qtyMilli: 1000, unitPrice: 100, rate: 23 }],
    };
    expect(validateInvoice(inv).map((p) => p.field)).toContain("lines.0.name");
  });
});
