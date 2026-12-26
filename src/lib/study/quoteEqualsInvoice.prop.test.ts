import { describe, expect, it } from "vitest";
import fc from "fast-check";
import * as Y from "yjs";
import { computeInvoice } from "@/lib/ksef/invoice";
import { itemClientPrice, itemClientTotal, quoteSummary, type Job } from "./jobs";
import { linesFromJob } from "./toInvoice";
import { createYJobs } from "./yJobs";

// Krok 2.4: klient dostaje fakturę na tę samą kwotę, którą widział na wycenie.
const item = fc.record({
  kind: fc.constantFrom("labor" as const, "material" as const),
  qty: fc.integer({ min: 1, max: 200_000 }).map((n) => n / 100),
  price: fc.integer({ min: 0, max: 500_000 }).map((n) => n / 100),
}).map((i, ) => ({ ...i, id: "x", name: "Pozycja", unit: "szt.", order: 0 }));
const rate = fc.constantFrom(23 as const, 8 as const, 5 as const, 0 as const);
const jobArb = (unitPrices: boolean) => fc.record({
  items: fc.array(item, { minLength: 1, maxLength: 12 }),
  margin: fc.option(fc.integer({ min: 1, max: 3000 }).map((n) => n / 10), { nil: undefined }),
  discount: fc.option(fc.integer({ min: 1, max: 10_000 }).map((n) => n / 100), { nil: undefined }),
  vatMode: fc.constantFrom("net" as const, "gross" as const, undefined),
  vatRate: rate,
}).map(({ items, margin, discount, vatMode, vatRate }): Job => ({
  status: "done", statusAt: 1, created: 1, items, margin, doc: { discount, vatMode, vatRate, ...(unitPrices ? { unitPrices: true as const } : {}) },
}));
const gr = (zl: number) => Math.round(zl * 100);

describe("wycena równa fakturze (2.4)", () => {
  it("dla losowych ilości, marż, rabatów i VAT kwoty są równe co do grosza", () => {
    fc.assert(fc.property(jobArb(true), (job) => {
      const s = quoteSummary(job);
      const inv = computeInvoice({ lines: linesFromJob(job, job.doc!.vatRate!), priceMode: job.doc!.vatMode === "net" ? "net" : "gross" });
      expect(inv.gross).toBe(gr(s.payable));
      if (s.net !== undefined) expect([inv.net, inv.vat]).toEqual([gr(s.net), gr(s.vat!)]);
      expect(gr(s.subtotal) - gr(s.discount)).toBe(gr(s.net !== undefined && job.doc!.vatMode === "net" ? s.net : s.payable));
    }), { numRuns: 1000 });
  });

  it("cena razy ilość daje wartość z PDF", () => {
    const job: Job = { status: "quote", statusAt: 1, created: 1, margin: 15, items: [{ id: "a", kind: "material", name: "Rura", qty: 100, unit: "m", price: 3.33, order: 0 }] };
    const now = { ...job, doc: { unitPrices: true as const } };
    expect(itemClientPrice(job.items[0], 15)).toBe(3.83);
    expect(itemClientTotal(job.items[0], now)).toBe(383);
    // Starsza, niezmieniona wycena zostaje przy kwocie, którą klient widział.
    expect(itemClientTotal(job.items[0], job)).toBe(382.95);
  });
});

describe("sposób liczenia wyceny w dokumencie", () => {
  const old = { status: "quote", statusAt: 1, created: 1, margin: 15 };
  const q = { kind: "material", name: "Rura", qty: 100, unit: "m", price: 3.33, order: 0 };
  const start = () => {
    const doc = new Y.Doc();
    const map = doc.getMap<unknown>("studyJobs");
    map.set("j\u0001s", old);
    map.set("i\u0001s\u0001a", q);
    return createYJobs(doc);
  };

  it("stara wycena nie zmienia kwoty od statusu, wysłania ani kopii; zmiana treści przełącza ją na nowe liczenie", () => {
    const y = start();
    y.setMeta("s", { status: "booked" });
    y.setDoc("s", { sentAt: 5, number: "W/A/2026/001" });
    y.mergeDump({ jobs: { s: { ...old, items: [{ ...q, id: "a" }], doc: { unitPrices: true } } } });
    expect(quoteSummary(y.get("s")!).payable).toBe(382.95);
    y.setMeta("s", { margin: 15.1 });
    y.setMeta("s", { margin: 15 });
    expect(quoteSummary(y.get("s")!).payable).toBe(383);
  });

  it("nowe zlecenie liczy się po nowemu, także po wczytaniu kopii na czystym telefonie", () => {
    const a = createYJobs(new Y.Doc());
    a.setMeta("n", {});
    expect(a.get("n")!.doc).toEqual({ unitPrices: true });
    const b = createYJobs(new Y.Doc());
    b.mergeDump(a.dump());
    expect(b.get("n")!.doc).toEqual({ unitPrices: true });
  });
});
