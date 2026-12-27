import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { yjsStore } from "@/lib/yjsStore";
import { resetStudyForTests, yStudy } from "./data";
import { saveQuoteItem, setJobMeta } from "./jobsStore";
import { addInvoicePayment, issueInvoice } from "@/lib/ksef/invoicesStore";
import { useReceivables } from "./receivablesStore";
import { saveSiteCard, setDayHours, setSiteRate } from "./store";

const T0 = new Date(2026, 11, 2, 10).getTime();
const item = (id: string, name: string, price: number, order: number) => ({ id, kind: "labor" as const, name, qty: 1, unit: "kpl.", price, order });

beforeEach(async () => {
  localStorage.clear();
  await yjsStore.resetForTests();
  resetStudyForTests();
  saveSiteCard("f", { name: "Fucha", address: "", investor: "" });
  setJobMeta("f", { status: "quote" });
  saveQuoteItem("f", item("a", "Łazienka", 1000, 0));
  yStudy.addEntry({ id: "x", at: T0, kind: "note", topic: null, text: "Dodatkowy zawór", site: "Fucha", siteId: "f", checked: [], images: [], extraWork: true, workAmount: 500, workAccepted: T0, workAcceptVia: "sms" });
});

describe("Należności zlecenia własnego z robotą dodatkową (audyt P1)", () => {
  it("robota przeniesiona do wyceny liczy się raz", () => {
    saveQuoteItem("f", item("b", "Roboty dodatkowe: Dodatkowy zawór", 500, 1));
    setJobMeta("f", { status: "done" });
    const { result } = renderHook(() => useReceivables());
    expect(result.current.due).toBe(1500);
    expect(result.current.rows.map((r) => r.kind)).toEqual(["job"]);
  });

  it("robota spoza wyceny zostaje osobnym wierszem, a po „Zapłacone” znika", () => {
    setJobMeta("f", { status: "done" });
    const { result, rerender } = renderHook(() => useReceivables());
    expect(result.current.rows.map((r) => [r.kind, r.due]).sort()).toEqual([["job", 1000], ["site", 500]]);
    setJobMeta("f", { status: "paid" });
    rerender();
    expect(result.current.due).toBe(0);
  });

  it("zapłacona faktura z dawnego rozliczenia budowy nie pokrywa robót dodatkowych zlecenia", async () => {
    const made = await issueInvoice("f", {
      issueDate: "2026-11-02", saleDate: "2026-11-02", priceMode: "gross",
      seller: { name: "Ja", nip: "5265877635", address1: "ul. Lipowa 5", address2: "30-001 Kraków" }, buyer: { name: "Szef", nip: "", address1: "ul. Polna 1", address2: "30-001 Kraków" },
      lines: [{ name: "Praca", unit: "usł.", qtyMilli: 1000, unitPrice: 300_000, rate: 23 }],
    }, T0, "site");
    if (!("record" in made)) throw new Error(JSON.stringify(made));
    expect(addInvoicePayment(made.record.id, 300_000, "2026-11-20")).not.toBeNull();
    setJobMeta("f", { status: "done" });
    const { result } = renderHook(() => useReceivables());
    expect(result.current.rows.map((r) => [r.kind, r.due]).sort()).toEqual([["job", 1000], ["site", 500]]);
  });
});

describe("Należności z godzin kilku budów (2.8)", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("każda budowa ma swoje godziny; zapis i północ przeliczają kwoty", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 2, 23, 59) });
    for (const [id, rate] of [["a", 100], ["b", 50]] as const) {
      saveSiteCard(id, { name: `Budowa ${id}`, address: "", investor: "" });
      setSiteRate(id, rate);
    }
    setDayHours("2026-12-01", { a: 120, b: 60 });
    // Jutrzejsze godziny liczą się dopiero po północy.
    setDayHours("2026-12-03", { b: 120 });
    const { result } = renderHook(() => useReceivables());
    const due = () => Object.fromEntries(result.current.rows.flatMap((r) => (r.kind === "site" ? [[r.siteId, r.due]] : [])));
    expect(due()).toMatchObject({ a: 200, b: 50 });
    act(() => { setDayHours("2026-12-02", { a: 60 }); });
    expect(due()).toMatchObject({ a: 300, b: 50 });
    act(() => { vi.advanceTimersByTime(2 * 60_000); });
    expect(due()).toMatchObject({ a: 300, b: 150 });
  });
});
