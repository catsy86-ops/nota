import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { invoiceBalances, invoicedBySite, invoicedJobs, ksefNumberProblem, ksefState, ksefTodo, latestInChain, normalizeKsefNumber, receivedBySite, type OutsideMoney, type Statuses } from "./invoiceState";
import { createYInvoiceStatus } from "./yInvoiceStatus";
import type { InvoiceRecord } from "./yInvoices";

const OK = "5265877635-20250826-0100001AF629-AF";
const NOW = new Date(2027, 0, 20, 9).getTime();

function inv(id: string, zl: number, over: { nip?: string; issueDate?: string; dueDate?: string; siteId?: string; at?: number; corrects?: string } = {}): InvoiceRecord {
  const lines = [{ name: "Praca", unit: "szt.", qtyMilli: 1000, unitPrice: Math.abs(zl) * 100, rate: 23 as const }];
  return {
    id, number: `FV/${id}`, issuedAt: over.at ?? 1, siteId: over.siteId ?? "s", xml: "x", hash: "h",
    invoice: {
      number: `FV/${id}`, issueDate: over.issueDate ?? "2027-01-05", saleDate: "2027-01-05", priceMode: "gross",
      seller: { name: "Ja", nip: "526-587-76-35", address1: "a" }, buyer: { name: "K", nip: over.nip ?? "", address1: "b" },
      // Korekta o `zl` w dół: przed = kwota, po = pusto.
      lines: over.corrects ? [] : lines,
      ...(over.dueDate ? { payment: { form: 6, dueDate: over.dueDate } } : {}),
      ...(over.corrects ? { correction: { originalNumber: over.corrects, originalIssueDate: "2027-01-05", reason: "r", type: 1, linesBefore: lines } } : {}),
    },
  };
}
const store = () => createYInvoiceStatus(new Y.Doc());
const balanceOf = (r: InvoiceRecord, records: InvoiceRecord[], statuses: Statuses, job: ReturnType<OutsideMoney["job"]>, now: number) =>
  invoiceBalances(records, statuses, { job: () => job, sitePaid: () => 0 }, now).get(r.id) ?? null;

describe("numer KSeF", () => {
  it("przykład z dokumentacji MF przechodzi, literówka i cudzy NIP nie", () => {
    expect(ksefNumberProblem(OK, "526-587-76-35")).toBeNull();
    expect(ksefNumberProblem(OK.replace("AF629", "AF628"), "5265877635")).toContain("suma kontrolna");
    expect(ksefNumberProblem(OK, "5260250274")).toContain("innej firmy");
    expect(ksefNumberProblem("123", "")).toContain("To nie jest numer KSeF");
    expect(normalizeKsefNumber(" 5265877635-20250826-\n0100001af629-af ")).toBe(OK);
  });
});

describe("stan KSeF", () => {
  it("konsument, do wgrania, wgrana, z numerem", () => {
    const s = store();
    expect(ksefState(inv("a", 100), undefined)).toBe("consumer");
    expect(ksefState(inv("a", 100, { nip: "5260250274" }), undefined)).toBe("todo");
    s.setSent("a", NOW);
    expect(ksefState(inv("a", 100, { nip: "5260250274" }), s.all().get("a"))).toBe("sent");
    expect(s.setKsefNumber("a", "zły")).toBe(false);
    expect(s.setKsefNumber("a", OK)).toBe(true);
    expect(ksefState(inv("a", 100), s.all().get("a"))).toBe("numbered");
  });

  it("na Dziś tylko z NIP, od 1 stycznia 2027 i niewgrane, od najstarszej", () => {
    const s = store();
    s.setSent("d", NOW);
    const nip = "5260250274";
    const list = [inv("a", 1, { nip, at: 9 }), inv("b", 1, { nip, at: 3 }), inv("c", 1), inv("d", 1, { nip }), inv("e", 1, { nip, issueDate: "2026-12-31" })];
    expect(ksefTodo(list, s.all()).map((r) => r.id)).toEqual(["b", "a"]);
  });
});

describe("wpłaty i saldo", () => {
  it("wpłata, korekta w łańcuchu, zaliczka zlecenia i dni po terminie", () => {
    const s = store();
    const a = inv("a", 1000, { dueDate: "2027-01-15", at: 1 });
    const fix = inv("k", 200, { corrects: "FV/a", at: 2 });
    const fix2 = inv("k2", 100, { corrects: "FV/k", at: 3 });
    const b = inv("b", 500, { at: 4 });
    const all = [b, fix2, fix, a];
    expect(s.addPayment("a", { id: "p1", day: "2027-01-10", amount: 30_000 })).toBe(true);
    const job = { status: "done", doc: { depositPaid: 100 } };
    expect(balanceOf(a, all, s.all(), job, NOW)).toEqual({ gross: 70_000, paid: 40_000, due: 30_000, overdueDays: 5, settledByJob: false });
    expect(balanceOf(b, all, s.all(), job, NOW)).toMatchObject({ paid: 0, due: 50_000, overdueDays: 0 });
    expect(balanceOf(fix, all, s.all(), job, NOW)).toBeNull();
    expect(balanceOf(a, all, s.all(), { status: "paid" }, NOW)).toMatchObject({ due: 0, overdueDays: 0, settledByJob: true });
    expect(receivedBySite(all, s.all())).toEqual(new Map([["s", 300]]));
  });

  it("zaliczka przechodzi z faktury wyzerowanej korektą na nową, a kwota po korektach idzie do zlecenia (P8, P9)", () => {
    const s = store();
    const a = inv("a", 1000, { at: 1 });
    const zero = inv("k", 1000, { corrects: "FV/a", at: 2 });
    const b = inv("b", 800, { at: 3 });
    const job = { status: "done", doc: { depositPaid: 100 } };
    expect(balanceOf(a, [a, zero, b], s.all(), job, NOW)).toMatchObject({ gross: 0, paid: 0, due: 0 });
    expect(balanceOf(b, [a, zero, b], s.all(), job, NOW)).toMatchObject({ paid: 10_000, due: 70_000 });
    expect(invoicedBySite([a, zero, b], s.all()).get("s")).toMatchObject({ gross: 800, billed: 1000 });
    // Sama anulowana faktura nie zeruje długu ze zlecenia; ważna daje swoją kwotę (2.5).
    expect(invoicedBySite([a, zero], s.all()).size).toBe(0);
    expect(invoicedBySite([a], s.all()).get("s")).toMatchObject({ gross: 1000, billed: 1000 });
    expect(invoicedBySite([{ ...a, source: "site" }], s.all()).size).toBe(0);
  });

  it("zlecenie ma fakturę, dopóki korekty jej nie wyzerują; nowa faktura po anulowaniu znów się liczy", () => {
    const a = inv("a", 1000, { at: 1 }), part = inv("k", 200, { corrects: "FV/a", at: 2 }), rest = inv("k2", 800, { corrects: "FV/k", at: 3 });
    expect([...invoicedJobs([a, part])]).toEqual(["s"]);
    expect(invoicedJobs([a, part, rest]).size).toBe(0);
    expect([...invoicedJobs([a, part, rest, inv("b", 800, { at: 4 })])]).toEqual(["s"]);
    expect(invoicedJobs([part]).size).toBe(0);
    expect(invoicedJobs([{ ...a, source: "site" }]).size).toBe(0);
  });

  it("zafakturowane przed korektami: dwie faktury razem, korekta w górę podnosi", () => {
    const s = store();
    const a = inv("a", 500, { at: 1 }), b = inv("b", 500, { at: 2 }), fix = inv("k", 100, { corrects: "FV/b", at: 3 });
    expect(invoicedBySite([fix, b, a], s.all()).get("s")).toMatchObject({ gross: 900, billed: 1000 });
  });

  it("korekta zostaje przy swojej fakturze: ten sam numer na innej budowie i wcześniejszy zegar drugiego telefonu", () => {
    const a = inv("a", 1000, { at: 5 }), early = inv("k", 200, { corrects: "FV/a", at: 1 });
    const other = { ...inv("a", 300, { siteId: "t", at: 2 }), id: "a-t" };
    const none = store().all();
    expect(balanceOf(a, [other, early, a], none, undefined, NOW)).toMatchObject({ gross: 80_000 });
    expect(balanceOf(other, [other, early, a], none, undefined, NOW)).toMatchObject({ gross: 30_000 });
    expect(latestInChain(a, [other, early, a]).id).toBe("k");
    expect(latestInChain(other, [other, early, a]).id).toBe("a-t");
  });

  it("złe wpłaty odpadają; termin dziś to jeszcze nie po terminie", () => {
    const s = store();
    for (const bad of [{ id: "x", day: "2027-13-01", amount: 5 }, { id: "x", day: "2027-01-01", amount: 0 }, { id: "x", day: "2027-01-01", amount: 1.5 }]) expect(s.addPayment("a", bad)).toBe(false);
    expect(balanceOf(inv("a", 10), [inv("a", 10, { dueDate: "2027-01-20" })], s.all(), undefined, NOW)).toMatchObject({ due: 1000, overdueDays: 0 });
  });
});

describe("magazyn", () => {
  it("dwa telefony naraz: wpłaty z obu zostają, numer i stan się nie gryzą", () => {
    const d1 = new Y.Doc(), d2 = new Y.Doc();
    const s1 = createYInvoiceStatus(d1), s2 = createYInvoiceStatus(d2);
    s1.addPayment("a", { id: "p1", day: "2027-01-10", amount: 100 });
    s1.setSent("a", NOW);
    s2.addPayment("a", { id: "p2", day: "2027-01-09", amount: 200 });
    s2.setKsefNumber("a", OK);
    Y.applyUpdate(d1, Y.encodeStateAsUpdate(d2));
    expect(s1.all().get("a")).toEqual({ sentAt: NOW, ksefNumber: OK, payments: [{ id: "p2", day: "2027-01-09", amount: 200 }, { id: "p1", day: "2027-01-10", amount: 100 }] });
  });

  it("kopia dopisuje brakujące, nie nadpisuje i odrzuca śmieci; nieznane pole zostaje", () => {
    const doc = new Y.Doc();
    const s = createYInvoiceStatus(doc);
    s.setSent("a", 5);
    doc.getMap("studyInvoiceStatus").set("a\u0001upo", "z nowszej wersji");
    s.mergeDump({ a: { sentAt: 9, ksefNumber: OK, payments: [{ id: "p", day: "2027-01-01", amount: 7 }, null] }, b: { sentAt: "x", payments: "y" }, c: null });
    expect(s.dump()).toEqual({ a: { sentAt: 5, ksefNumber: OK, payments: [{ id: "p", day: "2027-01-01", amount: 7 }] } });
    expect(doc.getMap("studyInvoiceStatus").get("a\u0001upo")).toBe("z nowszej wersji");
    for (const bad of [null, [], "x", 3]) expect(() => s.mergeDump(bad)).not.toThrow();
    s.removePayment("a", "p");
    s.setKsefNumber("a", null);
    s.setSent("a", null);
    expect(s.all().size).toBe(0);
  });
});
