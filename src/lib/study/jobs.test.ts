import { describe, it, expect } from "vitest";
import * as Y from "yjs";
import { cleanJobMeta, cleanQuoteItem, itemClientTotal, parseMargin, parseQty, jobIncome, jobPayable, quoteTotals, doneTime, signatureConfirmsWork, signatureValidFor, sortJobs, unpaidTotal, type Job } from "./jobs";
import { signatureImageType } from "./pdfWriter";
import { safeLine } from "@/lib/safeText";
import { createYJobs } from "./yJobs";

const job = (over: Partial<Job> = {}): Job => ({ status: "quote", statusAt: 1, created: 1, items: [], ...over });

describe("zlecenia własne — model (H3.4)", () => {
  it("czyści wpis zlecenia: zły status albo brak daty = null, zły termin i marża znikają", () => {
    expect(cleanJobMeta({ status: "faktura", created: 1 })).toBeNull();
    expect(cleanJobMeta({ status: "quote" })).toBeNull();
    expect(cleanJobMeta({ status: "booked", created: 5, term: "jutro", margin: 900, scope: "  Kran\u0007 " })).toEqual({ status: "booked", statusAt: 5, scope: "Kran", created: 5 });
    expect(cleanJobMeta({ status: "booked", created: 5, term: "2026-11-05T14:00", margin: 15 })).toMatchObject({ term: "2026-11-05T14:00", margin: 15 });
  });

  it("czyści pozycję wyceny: bez nazwy albo ilości = null, cena 0 dozwolona, jednostka domyślna", () => {
    expect(cleanQuoteItem({ kind: "labor", name: "", qty: 1, price: 10 }, "a")).toBeNull();
    expect(cleanQuoteItem({ kind: "labor", name: "X", qty: 0, price: 10 }, "a")).toBeNull();
    expect(cleanQuoteItem({ kind: "material", name: "Uszczelka", qty: 2, price: 0 }, "a")).toMatchObject({ unit: "szt.", price: 0 });
    expect(cleanQuoteItem({ kind: "inne", name: "Dojazd", qty: 1, price: 30 }, "a")).toMatchObject({ kind: "labor", unit: "usł." });
  });

  it("sumy: marża tylko na materiał, kwoty dla klienta z marżą", () => {
    const j = job({
      margin: 20,
      items: [
        { id: "a", kind: "labor", name: "Montaż", qty: 2, unit: "h", price: 100, order: 0 },
        { id: "b", kind: "material", name: "Bateria", qty: 1, unit: "szt.", price: 250, order: 1 },
      ],
    });
    expect(quoteTotals(j)).toEqual({ labor: 200, material: 250, marginAmount: 50, total: 500 });
    expect(itemClientTotal(j.items[1], j)).toBe(300);
    expect(itemClientTotal(j.items[0], j)).toBe(200);
  });

  it("„Niezapłacone” liczy tylko zrobione; lista: umówione po terminie, potem wyceny, zrobione, zapłacone", () => {
    const item = { id: "a", kind: "labor" as const, name: "X", qty: 1, unit: "usł.", price: 100, order: 0 };
    expect(unpaidOf([job({ status: "done", items: [item] }), job({ status: "paid", items: [item] }), job({ status: "quote", items: [item] })])).toBe(100);
    const list = sortJobs([
      job({ status: "paid", statusAt: 9 }),
      job({ status: "booked", term: "2026-11-07T08:00" }),
      job({ status: "quote", statusAt: 3 }),
      job({ status: "booked", term: "2026-11-05T08:00" }),
    ]);
    expect(list.map((j) => j.term ?? j.status)).toEqual(["2026-11-05T08:00", "2026-11-07T08:00", "quote", "paid"]);
  });

  it("pola tekstowe: ilość i marża z przecinkiem", () => {
    expect(parseQty("2,5")).toBe(2.5);
    expect(parseQty("0")).toBeUndefined();
    expect(parseMargin("12,5%")).toBe(12.5);
    expect(parseMargin("")).toBeNull();
    expect(parseMargin("abc")).toBeUndefined();
  });
});

describe("zlecenia własne — Yjs (H3.4)", () => {
  it("zakłada zlecenie, zmienia status z datą i dopisuje pozycje", () => {
    const y = createYJobs(new Y.Doc());
    expect(y.saveItem("s", { id: "a", kind: "labor", name: "X", qty: 1, unit: "usł.", price: 1, order: 0 })).toBe(false);
    expect(y.setMeta("s", { scope: "Kran" }, 100)).toBe(true);
    expect(y.get("s")).toMatchObject({ status: "quote", statusAt: 100, created: 100, scope: "Kran", items: [] });
    y.setMeta("s", { status: "booked", term: "2026-11-05T14:00" }, 200);
    expect(y.get("s")).toMatchObject({ status: "booked", statusAt: 200, created: 100, scope: "Kran", term: "2026-11-05T14:00" });
    y.saveItem("s", { id: "b", kind: "material", name: "Bateria", qty: 1, unit: "szt.", price: 250, order: 1 });
    y.saveItem("s", { id: "a", kind: "labor", name: "Montaż", qty: 1, unit: "usł.", price: 150, order: 0 });
    expect(y.get("s")!.items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(y.removeItem("s", "b")?.name).toBe("Bateria");
    expect(y.get("s")!.items).toHaveLength(1);
  });

  it("dwa telefony dopisujące różne pozycje scalają się bez strat", () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    const ya = createYJobs(a);
    const yb = createYJobs(b);
    ya.setMeta("s", {}, 1);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    ya.saveItem("s", { id: "a", kind: "labor", name: "Montaż", qty: 1, unit: "usł.", price: 150, order: 0 });
    yb.saveItem("s", { id: "b", kind: "material", name: "Bateria", qty: 1, unit: "szt.", price: 250, order: 1 });
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    expect(ya.get("s")!.items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(yb.get("s")!.items.map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("dopisanie pozycji na jednym telefonie nie cofa statusu zmienionego na drugim (W16)", () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    const ya = createYJobs(a);
    const yb = createYJobs(b);
    ya.setMeta("s", {}, 1);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    yb.setMeta("s", { status: "paid" }, 5); // drugi telefon: zapłacone
    ya.saveItem("s", { id: "a", kind: "labor", name: "Montaż", qty: 1, unit: "usł.", price: 150, order: 0 }); // pierwszy: nowa pozycja
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    for (const y of [ya, yb]) {
      expect(y.get("s")!.status).toBe("paid");
      expect(y.get("s")!.items.map((i) => i.id)).toEqual(["a"]);
      expect(y.get("s")!.changedAt).toBeGreaterThan(0);
    }
  });

  it("usunięcie zdejmuje zlecenie z pozycjami, „Cofnij” je przywraca; kopia scala bez nadpisywania", () => {
    const y = createYJobs(new Y.Doc());
    y.setMeta("s", { status: "done" }, 1);
    y.saveItem("s", { id: "a", kind: "labor", name: "Montaż", qty: 1, unit: "usł.", price: 150, order: 0 });
    const dump = y.dump();
    const removed = y.remove("s")!;
    expect(y.get("s")).toBeUndefined();
    y.restore("s", removed);
    expect(y.get("s")!.items).toHaveLength(1);

    const other = createYJobs(new Y.Doc());
    other.setMeta("s", { status: "paid" }, 5);
    other.mergeDump(JSON.parse(JSON.stringify(dump)));
    expect(other.get("s")).toMatchObject({ status: "paid", items: [{ id: "a" }] });
  });
});

describe("potwierdzenie wykonania — poprawki po przeglądzie bezpieczeństwa (H3.5)", () => {
  it("M1: podpis ważny tylko, gdy złożony po ostatniej zmianie wyceny; zmiana pozycji albo zakresu go unieważnia", () => {
    const y = createYJobs(new Y.Doc());
    y.setMeta("s", { status: "done" }, 100);
    expect(signatureValidFor(y.get("s")!, { at: 150 })).toBe(true);
    expect(signatureValidFor(y.get("s")!, { at: 50 })).toBe(false);
    expect(signatureValidFor(y.get("s")!, null)).toBe(false);
    y.saveItem("s", { id: "a", kind: "labor", name: "Montaż", qty: 1, unit: "usł.", price: 150, order: 0 });
    const after = y.get("s")!.changedAt!;
    expect(after).toBeGreaterThan(150);
    expect(signatureValidFor(y.get("s")!, { at: 150 })).toBe(false);
    // Sama zmiana statusu treści nie zmienia.
    y.setMeta("s", { status: "paid" }, after + 10);
    expect(y.get("s")!.changedAt).toBe(after);
    y.setMeta("s", { scope: "Inny zakres" }, after + 20);
    expect(y.get("s")!.changedAt).toBe(after + 20);
  });

  it("P3, P7: podpis pod wyceną nie potwierdza wykonania; chwila wykonania przeżywa „Zapłacone”, a cofnięcie ją zdejmuje", () => {
    const y = createYJobs(new Y.Doc());
    y.setMeta("s", { scope: "Kran" }, 100);
    y.setMeta("s", { status: "booked" }, 200);
    expect(signatureConfirmsWork(y.get("s")!, { at: 150 })).toBe(false);
    y.setMeta("s", { status: "done" }, 300);
    expect(signatureValidFor(y.get("s")!, { at: 150 })).toBe(true);
    expect(signatureConfirmsWork(y.get("s")!, { at: 150 })).toBe(false);
    expect(signatureConfirmsWork(y.get("s")!, { at: 300 })).toBe(true);
    // Podpis pod odbiorem części pomieszczeń nie potwierdza zlecenia (P13).
    expect(signatureConfirmsWork(y.get("s")!, { at: 300, scope: ["r"] })).toBe(false);
    const before = { status: y.get("s")!.status, statusAt: y.get("s")!.statusAt, doneAt: y.get("s")!.doneAt };
    y.setMeta("s", { status: "paid" }, 900);
    expect(doneTime(y.get("s")!)).toBe(300);
    y.setMeta("s", before, 950);
    expect(y.get("s")).toMatchObject({ status: "done", statusAt: 300, doneAt: 300 });
    y.setMeta("s", { status: "booked" }, 960);
    expect(y.get("s")).not.toHaveProperty("doneAt");
    y.setMeta("s", { status: "paid" }, 970);
    expect(doneTime(y.get("s")!)).toBe(970);
  });

  it("zlecenia sprzed pola doneAt: „Zrobione” liczy od statusu, „Zapłacone” zostaje przy dawnej zasadzie", () => {
    expect(doneTime(job({ status: "done", statusAt: 50 }))).toBe(50);
    expect(doneTime(job({ status: "paid", statusAt: 50 }))).toBeUndefined();
    expect(signatureConfirmsWork(job({ status: "paid", statusAt: 50 }), { at: 20 })).toBe(true);
  });

  it("L1/L2: znaki sterujące i przełączniki kierunku znikają z tekstu do PDF", () => {
    expect(safeLine("Jan\nZapłacono: 0 zł")).toBe("Jan Zapłacono: 0 zł");
    expect(safeLine("plik\u202Efdp.exe")).toBe("plik fdp.exe");
    expect(cleanQuoteItem({ kind: "labor", name: "A\u2066B", qty: 1, price: 1 }, "a")?.name).toBe("A B");
  });

  it("L3: obraz podpisu rozpoznany po bajtach; za duże wymiary PNG odpadają", () => {
    const png = (w: number, h: number) => {
      const b = new Uint8Array(64);
      b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
      new DataView(b.buffer).setUint32(16, w);
      new DataView(b.buffer).setUint32(20, h);
      return b;
    };
    expect(signatureImageType(png(1200, 400))).toBe("image/png");
    expect(signatureImageType(png(50_000, 50_000))).toBeNull();
    expect(signatureImageType(new Uint8Array(64).fill(0x41))).toBeNull();
    const jpg = new Uint8Array(64); jpg.set([0xff, 0xd8, 0xff]);
    expect(signatureImageType(jpg)).toBe("image/jpeg");
  });
});

const unpaidOf = (jobs: Job[]) => unpaidTotal(new Map(jobs.map((j, i) => [String(i), j])));

describe("kopia i podpisana wycena", () => {
  const item = (id: string, price: number) => ({ id, kind: "labor" as const, name: id, qty: 1, unit: "usł.", price, order: 0 });

  it("pozycja przywrócona z kopii unieważnia podpis, a kopia bez nowości go zostawia", () => {
    const y = createYJobs(new Y.Doc());
    y.setMeta("s", { status: "quote" }, 1);
    y.saveItem("s", item("a", 1000)); y.saveItem("s", item("b", 400));
    const dump = JSON.parse(JSON.stringify(y.dump()));
    y.removeItem("s", "b");
    const sig = { at: Date.now() - 1 };
    const signed = { at: y.get("s")!.changedAt! };
    y.mergeDump({ jobs: {} });
    expect(signatureValidFor(y.get("s")!, signed)).toBe(true);
    y.mergeDump(dump);
    expect(y.get("s")!.items).toHaveLength(2);
    expect(signatureValidFor(y.get("s")!, sig)).toBe(false);
  });

  it("kopia w złotych nie dopisuje kwot do zlecenia w euro", () => {
    const y = createYJobs(new Y.Doc());
    y.setMeta("s", { status: "quote" }, 1);
    y.saveItem("s", item("a", 4000));
    const dump = JSON.parse(JSON.stringify(y.dump()));
    y.setDoc("s", { currency: "EUR" });
    y.removeItem("s", "a"); y.saveItem("s", item("b", 950));
    y.mergeDump(dump);
    expect(y.get("s")!.items.map((i) => i.price)).toEqual([950]);
  });
});

describe("inna stawka VAT na fakturze niż w wycenie", () => {
  const job1000 = { items: [{ id: "i", kind: "labor" as const, name: "x", qty: 1, unit: "usł.", price: 1000, order: 0 }], doc: { vatMode: "net" as const, vatRate: 23 as const } };

  it("23% w wycenie, 8% albo zwolnienie na fakturze: do zapłaty jest kwota faktury", () => {
    expect(jobPayable(job1000, { gross: 1080, net: 1000, billed: 1080, billedNet: 1000 })).toBe(1080);
    expect(jobPayable(job1000, { gross: 1000, net: 1000, billed: 1000, billedNet: 1000 })).toBe(1000);
    expect(jobIncome(job1000, { gross: 1080, net: 1000, billed: 1080, billedNet: 1000 })).toBe(1000);
  });

  it("robota dopisana po fakturze dalej się liczy, ze stawką wyceny", () => {
    expect(jobPayable(job1000, { gross: 864, net: 800, billed: 864, billedNet: 800 })).toBe(1110);
  });
});

describe("kwota zlecenia po korekcie faktury", () => {
  const items = [{ id: "i", kind: "labor" as const, name: "x", qty: 1, unit: "usł.", price: 1000, order: 0 }];

  it("przychód idzie za korektą, a przy VAT zostaje netto", () => {
    const vat = { items, doc: { vatMode: "net" as const, vatRate: 23 as const } };
    expect(jobIncome({ items })).toBe(1000);
    expect(jobIncome({ items }, { gross: 800, billed: 1000 })).toBe(800);
    expect(jobIncome(vat)).toBe(1000);
    expect(jobIncome(vat, { gross: 984, billed: 1230 })).toBe(800);
    // Wycena bez VAT, a faktura z VAT: podatek z faktury nie jest zarobkiem (2.5).
    expect(jobIncome({ items }, { gross: 1230, net: 1000, billed: 1230 })).toBe(1000);
  });
});

describe("częściowa zapłata (B2.10)", () => {
  it("„Zapłacone” z kwotą mniejszą niż do zapłaty — reszta w „Niezapłacone”; zły zapis odpada", async () => {
    const { paidShortfall } = await import("./jobs");
    const it100 = { id: "i1", kind: "labor" as const, name: "Robota", qty: 1, unit: "szt", price: 100, order: 0 };
    expect(paidShortfall(job({ status: "paid", items: [it100], paidAmount: 70 }))).toBe(30);
    expect(paidShortfall(job({ status: "paid", items: [it100] }))).toBe(0);
    expect(paidShortfall(job({ status: "done", items: [it100], paidAmount: 10 }))).toBe(0);
    expect(unpaidOf([job({ status: "paid", items: [it100], paidAmount: 70 }), job({ status: "done", items: [it100] })])).toBe(130);
    expect(cleanJobMeta({ status: "paid", statusAt: 1, created: 1, paidAmount: 70.555 })?.paidAmount).toBe(70.56);
    expect(cleanJobMeta({ status: "paid", statusAt: 1, created: 1, paidAmount: -5 })?.paidAmount).toBeUndefined();
  });
});
