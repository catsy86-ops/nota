import { describe, expect, it } from "vitest";
import { daysToDue, faultStatus, openFaults } from "./faults";
import { cleanEntry, type JournalEntry } from "./yStudy";

const e = (id: string, extra: Partial<JournalEntry> = {}): JournalEntry =>
  ({ id, at: Number(id.replace(/\D/g, "")) || 1, kind: "problem", topic: null, text: "usterka", site: "Lipowa 5", siteId: "lipowa", checked: [], images: [], ...extra }) as JournalEntry;

describe("usterki (P2.3)", () => {
  it("otwarte: tylko nierozwiązane problemy tej budowy, od najstarszej", () => {
    const journal = [
      e("p2", { at: 20 }),
      e("p1", { at: 10 }),
      e("done", { at: 5, resolved: 99 }),
      e("other", { at: 1, siteId: "inna", site: "Inna" }),
      { ...e("ok", { at: 3 }), kind: "ok" } as JournalEntry,
    ];
    expect(openFaults(journal, "lipowa").map((x) => x.id)).toEqual(["p1", "p2"]);
  });

  it("status: bez terminu, w terminie, po terminie", () => {
    expect(faultStatus({}, "2026-10-28")).toBe("no-date");
    expect(faultStatus({ due: "2026-10-30" }, "2026-10-28")).toBe("open");
    expect(faultStatus({ due: "2026-10-28" }, "2026-10-28")).toBe("open");
    expect(faultStatus({ due: "2026-10-27" }, "2026-10-28")).toBe("overdue");
  });

  it("dni do terminu, także przez zmianę miesiąca", () => {
    expect(daysToDue("2026-11-02", "2026-10-28")).toBe(5);
    expect(daysToDue("2026-10-25", "2026-10-28")).toBe(-3);
    expect(daysToDue(undefined, "2026-10-28")).toBeNull();
  });
});

describe("zapis pól usterki (P2.3)", () => {
  it("cleanEntry zachowuje odpowiedzialnego, termin i zdjęcia po naprawie tylko dla problemu", () => {
    const raw = { id: "p1", at: 1, kind: "problem", topic: null, text: "x", site: "s", images: ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"], owner: "  Marek  ", due: "2026-11-02", after: ["bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"] };
    const clean = cleanEntry(raw)!;
    expect(clean.owner).toBe("Marek");
    expect(clean.due).toBe("2026-11-02");
    expect(clean.after).toEqual(["bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"]);
    const ok = cleanEntry({ ...raw, id: "o1", kind: "ok", owner: "Marek", due: "2026-11-02" })!;
    expect(ok.owner).toBeUndefined();
    expect(ok.due).toBeUndefined();
  });

  it("zły termin i pusty odpowiedzialny są odrzucane", () => {
    const clean = cleanEntry({ id: "p2", at: 1, kind: "problem", topic: null, text: "x", site: "s", images: [], owner: "   ", due: "jutro" })!;
    expect(clean.owner).toBeUndefined();
    expect(clean.due).toBeUndefined();
  });
});

describe("naprawione usterki (B1)", () => {
  it("tylko zamknięte tej budowy, ostatnio naprawiona pierwsza", async () => {
    const { fixedFaults } = await import("./faults");
    const p = (id: string, resolved: number | undefined, siteId = "s") => ({ id, at: 1, kind: "problem", topic: null, text: id, site: "S", siteId, checked: [], images: [], ...(resolved ? { resolved } : {}) }) as never;
    expect(fixedFaults([p("a", 10), p("b", 20), p("c", undefined), p("d", 30, "inna")], "s").map((f) => f.id)).toEqual(["b", "a"]);
  });
});

describe("stany i lista PDF (PR2, PR3)", () => {
  it("stan z datą przeżywa czyszczenie, zły odpada; tylko przy problemie", async () => {
    const { faultStageText } = await import("./faults");
    const at = new Date(2026, 11, 23, 9).getTime();
    const base = { id: "a", at, topic: null, text: "x", site: "S", checked: [], images: [] };
    const ok = cleanEntry({ ...base, kind: "problem", faultStage: "fixing", faultStageAt: at })!;
    expect(ok).toMatchObject({ faultStage: "fixing", faultStageAt: at });
    expect(faultStageText(ok)).toBe("w naprawie od 23.12.2026");
    expect(faultStageText({})).toBe("do naprawy");
    expect(cleanEntry({ ...base, kind: "problem", faultStage: "inny", faultStageAt: at })).not.toHaveProperty("faultStage");
    expect(cleanEntry({ ...base, kind: "note", faultStage: "check" })).not.toHaveProperty("faultStage");
  });

  it("wiersze: otwarte, potem naprawione, wspólna numeracja, limit zdjęć", async () => {
    const { faultRows } = await import("./faultsPdf");
    const at = new Date(2026, 11, 1, 9).getTime();
    const p = (id: string, over: object) => ({ id, at, kind: "problem", topic: null, text: id, site: "S", siteId: "s", checked: [], images: [], ...over }) as unknown as JournalEntry;
    const rows = faultRows([
      p("Przeciek\npod zlewem", { owner: "Marek", due: "2026-12-10", images: ["1", "2", "3", "4", "5"] }),
      p("Syfon", { resolved: new Date(2026, 11, 5, 9).getTime(), solution: "uszczelka", after: ["9"] }),
    ], "s", "2026-12-23");
    expect(rows.open).toEqual([{ no: 1, title: "Przeciek · pod zlewem", meta: "zgłoszona 01.12.2026 · do naprawy · odpowiedzialny: Marek · termin: 10.12.2026 (po terminie)", before: ["1", "2", "3", "4"], after: [] }]);
    expect(rows.fixed).toEqual([{ no: 2, title: "Syfon", meta: "zgłoszona 01.12.2026 · naprawiona 05.12.2026 · jak: uszczelka", before: [], after: ["9"] }]);
    expect(rows.skipped).toBe(1);
  });
});

it("stan pinezki: naprawiona, po terminie przed stanem naprawy, zwykły wpis pominięty (PL1)", async () => {
  const { pinFaultStates } = await import("./faults");
  const e = (id: string, over: object) => ({ id, at: 1, kind: "problem", topic: null, text: id, site: "S", checked: [], images: [], ...over }) as unknown as JournalEntry;
  const got = pinFaultStates([e("a", {}), e("b", { faultStage: "check" }), e("c", { faultStage: "fixing", due: "2026-12-01" }), e("d", { resolved: 5, due: "2026-12-01" }), e("n", { kind: "note" })], "2026-12-23");
  expect(Object.fromEntries(got)).toEqual({ a: "open", b: "check", c: "overdue", d: "fixed" });
});
