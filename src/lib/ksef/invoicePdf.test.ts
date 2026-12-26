import { beforeEach, describe, expect, it, vi } from "vitest";

// Atrapa jsPDF (jak w pdfBuilders.test.ts): zapisuje tekst i obrazy trafiające na stronę.
const rec = vi.hoisted(() => ({ texts: [] as string[], images: 0, pages: 1 }));
vi.mock("jspdf", () => ({
  default: class FakeJsPdf {
    addFont() {}
    setFont() {}
    setFontSize() {}
    getTextWidth() { return 10; }
    splitTextToSize(t: string) { return [t]; }
    text(t: string) { rec.texts.push(String(t)); }
    addPage() { rec.pages += 1; }
    getNumberOfPages() { return rec.pages; }
    setPage() {}
    getImageProperties() { return { width: 100, height: 100 }; }
    addImage() { rec.images += 1; }
    output() { return new Blob(["%PDF-fake"], { type: "application/pdf" }); }
  },
}));
vi.mock("./qr", async (orig) => ({ ...(await orig<typeof import("./qr")>()), qrPngDataUrl: vi.fn(async () => "data:image/png;base64,AAAA") }));

import { buildInvoicePdf, invoicePdfName } from "./invoicePdf";
import { buildFa3Xml } from "./fa3";
import { hexToBase64Url, invoiceQrUrl } from "./qr";
import type { InvoiceRecord } from "./yInvoices";
import { sha256Hex } from "@/lib/sha256";
import type { Invoice } from "./invoice";

beforeEach(() => { rec.texts = []; rec.images = 0; rec.pages = 1; });

async function record(buyerNip = "5265877635"): Promise<InvoiceRecord> {
  const invoice: Invoice = {
    number: "FV/A/2026/001", issueDate: "2026-11-11", saleDate: "2026-11-10",
    seller: { name: "Jan Kowalski Hydraulik", nip: "5260250274", address1: "ul. Lipowa 5", address2: "30-001 Kraków" },
    buyer: { name: "Anna Nowak", nip: buyerNip, address1: "ul. Polna 2" },
    priceMode: "gross",
    lines: [{ name: "Wymiana baterii", unit: "szt.", qtyMilli: 1000, unitPrice: 12300, rate: 8 }],
    payment: { form: 6, dueDate: "2026-11-25", account: "PL61109010140000071219812874" },
  };
  const xml = buildFa3Xml(invoice, 1_800_000_000_000);
  return { id: "i1", number: invoice.number, issuedAt: 1_800_000_000_000, siteId: "lipowa-5", invoice, xml, hash: await sha256Hex(xml) };
}

describe("kod QR faktury", () => {
  it("hex SHA-256 → Base64URL bez dopełnienia (wektor SHA-256(\"abc\"))", () => {
    expect(hexToBase64Url("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")).toBe("ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0");
  });

  it("adres KODU I: NIP, data DD-MM-RRRR z P_1 i skrót XML", async () => {
    const r = await record();
    const url = invoiceQrUrl(r);
    expect(url.startsWith("https://qr.ksef.mf.gov.pl/invoice/5260250274/11-11-2026/")).toBe(true);
    expect(url.endsWith(hexToBase64Url(r.hash))).toBe(true);
    expect(url).not.toMatch(/[+/=]$/);
  });
});

describe("PDF faktury", () => {
  it("zwolniony z VAT: tytuł „Faktura”, „zw” przy pozycji, jedna suma i podstawa zwolnienia", async () => {
    const r = await record();
    r.invoice = { ...r.invoice, priceMode: "net", exemption: "art. 113 ust. 1 ustawy o VAT", lines: r.invoice.lines.map((l) => ({ ...l, rate: "zw" as const })) };
    await buildInvoicePdf(r);
    expect(rec.texts[0]).toBe("Faktura");
    expect(rec.texts).toContain("Pozycje");
    const all = rec.texts.join("\n");
    expect(all).toContain("(zw)");
    expect(all).toMatch(/Zwolnione z VAT \(zw\): 123/);
    expect(all).toContain("Podstawa zwolnienia z VAT: art. 113 ust. 1 ustawy o VAT");
    expect(all).not.toMatch(/netto|brutto/);
  });

  it("zawiera numer, strony, pozycję, podsumowanie, płatność, kod QR i skrót", async () => {
    const r = await record();
    const blob = await buildInvoicePdf(r);
    expect(blob.size).toBeGreaterThan(0);
    const has = (re: RegExp) => rec.texts.some((t) => re.test(t));
    expect(has(/^Nr FV\/A\/2026\/001$/)).toBe(true);
    expect(has(/Data wystawienia: 11\.11\.2026/)).toBe(true);
    expect(has(/Jan Kowalski Hydraulik/)).toBe(true);
    expect(has(/NIP: 5260250274/)).toBe(true);
    expect(has(/1\. Wymiana baterii — 1 szt\. × 123/)).toBe(true);
    expect(has(/Razem do zapłaty: 123/)).toBe(true);
    expect(has(/Forma: przelew.*Termin: 25\.11\.2026/)).toBe(true);
    expect(has(/Rachunek: PL61109010140000071219812874/)).toBe(true);
    expect(has(/^Niewysłana do KSeF$/)).toBe(true);
    expect(has(/^OFFLINE$/)).toBe(true);
    expect(has(new RegExp(r.hash))).toBe(true);
    expect(rec.images).toBe(1);
  });

  it("z numerem KSeF: numer pod kodem zamiast „OFFLINE”", async () => {
    await buildInvoicePdf(await record(), "5260250274-20261112-0100001AF629-AF");
    expect(rec.texts).toContain("5260250274-20261112-0100001AF629-AF");
    expect(rec.texts).not.toContain("OFFLINE");
    expect(rec.texts).not.toContain("Niewysłana do KSeF");
  });

  it("wgrana, ale bez wpisanego numeru: nie twierdzi, że jest niewysłana", async () => {
    await buildInvoicePdf(await record(), undefined, null, true);
    expect(rec.texts).toContain("Wgrana do KSeF, numer KSeF w potwierdzeniu");
    expect(rec.texts).not.toContain("Niewysłana do KSeF");
  });

  it("konsument: bez kodu QR, skrótu i zdań o KSeF, dopóki faktura tam nie trafi", async () => {
    await buildInvoicePdf(await record(""));
    expect(rec.texts.join("\n")).not.toMatch(/KSeF|XML|OFFLINE/);
    expect(rec.images).toBe(0);
    expect(rec.texts.some((t) => /Rachunek: PL/.test(t))).toBe(true);
    await buildInvoicePdf(await record(""), "5260250274-20261112-0100001AF629-AF");
    expect(rec.images).toBe(1);
  });

  const totals = () => rec.texts.filter((t) => /^(Razem|Wpłacono|Pozostało)/.test(t)).map((t) => t.replace(/\s/g, " "));
  const balance = { gross: 12300, paid: 0, due: 12300, overdueDays: 0, settledByJob: false };

  it("z wpłatą: brutto, wpłacono i pozostało zamiast „Razem do zapłaty”", async () => {
    await buildInvoicePdf(await record(), undefined, { ...balance, paid: 2300, due: 10000 });
    expect(totals()).toEqual(["Razem brutto: 123 zł", "Wpłacono: 23 zł", "Pozostało do zapłaty: 100 zł"]);
  });

  it("wpłata i korekta: jest też kwota po korektach", async () => {
    await buildInvoicePdf(await record(), undefined, { ...balance, gross: 10000, paid: 2300, due: 7700 });
    expect(totals()).toEqual(["Razem brutto: 123 zł", "Razem brutto po korektach: 100 zł", "Wpłacono: 23 zł", "Pozostało do zapłaty: 77 zł"]);
  });

  it("bez wpłat i przy zleceniu „Zapłacone” bez pełnych wpłat podsumowanie zostaje bez zmian", async () => {
    for (const b of [null, balance, { ...balance, paid: 2300, due: 0, settledByJob: true }]) {
      rec.texts = [];
      await buildInvoicePdf(await record(), undefined, b);
      expect(totals()).toEqual(["Razem do zapłaty: 123 zł"]);
    }
  });

  it("nazwa pliku", () => {
    expect(invoicePdfName("FV/A/2026/001")).toBe("Faktura - FV A 2026 001.pdf");
  });
});
