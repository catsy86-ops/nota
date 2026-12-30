import { describe, expect, it } from "vitest";
import type { ExtraWork } from "./extraWorks";
import { jobProfit, profitNotes, profitSummary, siteTrips, type ProfitInput } from "./jobProfit";
import type { Job, QuoteItem } from "./jobs";
import type { MileageEntry } from "./mileage";

const item = (kind: QuoteItem["kind"], qty: number, price: number, name = `${kind}-${price}`): QuoteItem => ({ id: name, kind, name, qty, unit: "szt.", price, order: 0 });
// Klient: robocizna 1000 + materiał 500 z marżą 20% = 1600 zł. Materiał w cenach zakupu: 500 zł.
const job = (over: Partial<Job> = {}): Job => ({ status: "done", statusAt: 1, created: 1, margin: 20, items: [item("labor", 1, 1000), item("material", 1, 500)], ...over });
const usage = (cost: number | null, unpriced = 0, names: string[] = []): ProfitInput["usage"] => ({ cost, unpriced, total: names.map((name) => ({ name, qty: 1 })), totalPipes: [] });
const trip = (siteIds: string[], distance: number, rate = 1): MileageEntry => ({ id: `${siteIds}-${distance}`, date: 1, siteIds, distance, rate });
const work = (over: Partial<ExtraWork> = {}): ExtraWork => ({ id: "w", label: "Bruzda", at: 1, amount: 300, accepted: 2, via: "sms", ...over });
const hours = [{ id: "2026-11-10", minutes: 480 }, { id: "2026-11-11", minutes: 120 }];
const calc = (over: Partial<ProfitInput> = {}) => jobProfit({ siteId: "s1", job: job(), works: [], usage: usage(500), trips: [], hours, entryDays: [], ...over })!;

describe("jobProfit", () => {
  it("kwota dla klienta minus materiał, dojazdy i inne koszty; wynik na godzinę", () => {
    const p = calc({ job: job({ otherCosts: 50 }), trips: [trip(["s1"], 50), trip(["s2"], 900)] });
    expect(p).toMatchObject({ income: 1600, profit: 1000, minutes: 600, hourly: 100, gaps: [], atMost: false, hourlyAtMost: false });
    expect(profitSummary(p)).toBe("1000 zł · 100 zł/h");
  });

  it("budowa szefa i zlecenie bez kwoty nie mają zysku", () => {
    expect(jobProfit({ siteId: "s1", job: undefined, works: [work()], usage: usage(500), trips: [], entryDays: [] })).toBeNull();
    expect(calc({ job: job({ items: [] }) })).toBeNull();
  });

  it("VAT nie jest zyskiem: ceny netto i ceny z VAT", () => {
    expect(calc({ job: job({ doc: { vatMode: "net", vatRate: 23 } }) })).toMatchObject({ income: 1600, profit: 1100, vat: true });
    const gross = calc({ job: job({ doc: { vatMode: "gross", vatRate: 23 } }), works: [work({ amount: 123 })] });
    expect(gross).toMatchObject({ income: 1300.81, extra: 100, profit: 900.81 });
    expect(profitNotes(gross).join()).toContain("bez VAT");
  });

  it("faktura po korekcie zmienia przychód", () => {
    expect(calc({ invoiced: { gross: 984, net: 800, billed: 1600, billedNet: 1300 } }).income).toBe(800);
  });

  it("rabat zmniejsza zysk, a zaliczka i wpłaty go nie ruszają", () => {
    expect(calc({ job: job({ doc: { discount: 10 } }) }).profit).toBe(940);
    expect(calc({ job: job({ status: "paid", paidAmount: 200, doc: { deposit: 400, depositPaid: 400 } }) }).profit).toBe(1100);
  });

  it("zaokrągla do grosza", () => {
    const p = calc({ job: job({ margin: undefined, items: [item("labor", 3, 33.33)] }), usage: usage(0.1), trips: [trip(["s1"], 0.3, 0.65)], hours: [{ id: "2026-11-10", minutes: 95 }] });
    expect(p).toMatchObject({ income: 99.99, profit: 99.69, hourly: 62.96 });
  });

  it("materiał bez ceny: „najwyżej” i liczba pozycji, nie zawyżony zysk", () => {
    const p = calc({ usage: usage(600, 3) });
    expect(p.gaps).toEqual([{ kind: "unpriced", count: 3 }]);
    expect(profitSummary(p)).toBe("najwyżej 1000 zł · 100 zł/h");
    expect(profitNotes(p)[0]).toContain("bez 3 pozycji bez ceny");
  });

  it("wpisy bez kosztu: liczy się materiał z wyceny, a nie zero", () => {
    expect(calc({ usage: usage(null) })).toMatchObject({ material: { amount: 500, source: "quote" }, profit: 1100, atMost: false });
    expect(calc({ usage: usage(null, 2) })).toMatchObject({ material: { amount: 500, source: "quote" }, atMost: true });
    expect(calc({ usage: usage(null), job: job({ items: [item("labor", 1, 1000), item("material", 1, 0)] }) }).gaps).toEqual([{ kind: "unpriced", count: 1 }]);
  });

  it("mniej materiału niż w wycenie i dostarczone braki bez ceny są powiedziane wprost", () => {
    const p = calc({ usage: usage(40, 0, ["Kolano 16"]), shortages: [{ text: "Kolano 16", status: "delivered" }, { text: "Bojler", status: "delivered" }, { text: "Zawór", status: "missing" }] });
    expect(p.gaps).toEqual([{ kind: "belowQuote", quoted: 500 }, { kind: "delivered", count: 1 }]);
    expect(p.atMost).toBe(true);
  });

  it("trasa przez kilka budów dzieli się po równo, a powtórzona budowa liczy się raz", () => {
    expect(siteTrips([trip(["s1", "s2", "s1"], 100), trip(["s1"], 10)], "s1")).toEqual({ amount: 60, count: 2, shared: true });
    expect(siteTrips([trip(["s2"], 100)], "s1")).toEqual({ amount: 0, count: 0, shared: false });
  });

  it("roboty dodatkowe: zaakceptowane z kwotą, bez tych, które są już w wycenie", () => {
    expect(calc({ works: [work()] })).toMatchObject({ extra: 300, profit: 1400, uncounted: 0 });
    expect(calc({ works: [work()], job: job({ items: [item("labor", 1, 1000), item("labor", 1, 300, "Roboty dodatkowe: Bruzda")] }) })).toMatchObject({ income: 1300, extra: 0 });
    const p = calc({ works: [work({ accepted: undefined }), work({ amount: undefined }), work({ currency: "EUR" })] });
    expect(p).toMatchObject({ extra: 0, uncounted: 3 });
  });

  it("bez godzin nie ma wyniku na godzinę; dni bez wpisanych godzin zawyżają go", () => {
    const none = calc({ hours: undefined, entryDays: ["2026-11-10"] });
    expect(none).toMatchObject({ hourly: null, atMost: false });
    expect(profitSummary(none)).toBe("1100 zł");
    expect(profitNotes(none).join()).toContain("Wpisz godziny");
    const some = calc({ entryDays: ["2026-11-10", "2026-11-12", "2026-11-12"] });
    expect(some).toMatchObject({ daysWithoutHours: 1, hourlyAtMost: true });
    expect(profitSummary(some)).toBe("1100 zł · do 110 zł/h");
  });

  it("godziny kilku osób i robota w toku dają górną granicę", () => {
    expect(calc({ hours: [{ id: "2026-11-10", minutes: 60 }, { id: "2026-11-10@marek", minutes: 60, by: "Marek" }] }).gaps).toEqual([{ kind: "crew", persons: 2 }]);
    expect(calc({ job: job({ status: "booked" }) }).gaps).toEqual([{ kind: "open" }]);
  });

  it("strata", () => {
    const p = calc({ usage: usage(1800) });
    expect(p).toMatchObject({ profit: -200, hourly: null });
    expect(profitSummary(p)).toBe("strata 200 zł");
    expect(profitSummary(calc({ usage: usage(1800, 1) }))).toBe("strata co najmniej 200 zł");
  });

  it("wycena w euro: kosztów w złotych nie odejmuje, tylko je wymienia", () => {
    const eur = job({ doc: { currency: "EUR" }, otherCosts: 100 });
    const p = calc({ job: eur, usage: usage(700), trips: [trip(["s1"], 80)], works: [work({ currency: "EUR" }), work({ id: "z" })] });
    expect(p).toMatchObject({ currency: "EUR", income: 1600, extra: 300, material: { amount: 500, source: "quote" }, profit: 1300, uncounted: 1 });
    expect(p.gaps).toEqual([{ kind: "pln", amount: 80 }]);
    expect(profitSummary(p)).toBe("najwyżej 1300 € · 130 €/h");
    expect(calc({ job: job({ doc: { currency: "EUR" }, items: [item("labor", 1, 1000)] }), usage: usage(700) }).gaps).toEqual([{ kind: "pln", amount: 700 }]);
  });
});

describe("jobProfit — faktura większa niż wycena", () => {
  it("robota dodatkowa z faktury nie liczy się drugi raz", () => {
    const p = calc({ invoiced: { gross: 1900, net: 1900, billed: 1900, billedNet: 1900 }, works: [work()] });
    expect(p.income + p.extra).toBe(1900);
  });
});
