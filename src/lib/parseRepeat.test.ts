import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { parseRepeat } from "./parseRepeat";
import { parseNaturalDate } from "./parseNaturalDate";

const NOW = new Date(2026, 8, 24, 10, 0, 0, 0); // czwartek 2026-09-24 10:00

describe("parseRepeat (Fala 2.8)", () => {
  it.each([
    ["codziennie", { kind: "daily" }],
    ["Co tydzień", { kind: "weekly" }],
    ["co miesiąc", { kind: "monthly" }],
    ["co rok", { kind: "yearly" }],
    ["co 2 tygodnie", { kind: "biweekly" }],
    ["co 3 tygodnie", { kind: "every", every: 21 }],
    ["co 3 dni", { kind: "every", every: 3 }],
    ["co 1 dzień", { kind: "daily" }],
    ["w dni robocze", { kind: "workdays" }],
    ["codziennie w dni robocze", { kind: "workdays" }],
  ])("%s → reguła", (text, rule) => {
    expect(parseRepeat(text, NOW)).toEqual({ rule, date: null });
  });

  it.each([
    ["w każdy poniedziałek", 1], ["w każdą środę", 3], ["w każdą sobotę", 6], ["co pt", 5], ["w każdy pon.", 1], ["każdego wtorku", 2], ["co niedzielę", 0],
  ])("%s → jeden dzień tygodnia i pierwszy termin o 9:00", (text, wd) => {
    const r = parseRepeat(text, NOW);
    expect(r?.rule).toEqual({ kind: "weekdays", days: [wd] });
    expect(r?.date?.getDay()).toBe(wd);
    expect(r?.date?.getHours()).toBe(9);
    expect(r!.date!.getTime()).toBeGreaterThan(NOW.getTime());
  });

  it("dziś ten sam dzień tygodnia po 9:00 → za tydzień, przed 9:00 → dziś", () => {
    expect(parseRepeat("co czwartek", NOW)?.date?.getDate()).toBe(1); // 1 października
    expect(parseRepeat("co czwartek", new Date(2026, 8, 24, 7, 0))?.date?.getDate()).toBe(24);
  });

  it.each(["", "jutro", "co 0 dni", "co 400 dni", "co 60 tygodni", "w każdy fiołek", "codziennie zadzwonić"])("odrzuca %j", (text) => {
    expect(parseRepeat(text, NOW)).toBeNull();
  });

  it("nigdy nie rzuca i zwraca poprawną regułę (property)", () => {
    fc.assert(fc.property(fc.string({ maxLength: 40 }), (s) => {
      const r = parseRepeat(s, NOW);
      if (r?.rule.kind === "every") expect(r.rule.every).toBeGreaterThanOrEqual(1);
      if (r?.rule.kind === "every") expect(r.rule.every).toBeLessThanOrEqual(365);
    }));
  });
});

describe("parseNaturalDate — nowe wyrażenia (Fala 2.8)", () => {
  it("„za 2 tygodnie” = +14 dni", () => {
    const d = parseNaturalDate("za 2 tygodnie", NOW)!;
    expect(d.getMonth()).toBe(9);
    expect(d.getDate()).toBe(8);
  });
  it("„w weekend” = najbliższa sobota 9:00", () => {
    const d = parseNaturalDate("w weekend", NOW)!;
    expect([d.getDay(), d.getDate(), d.getHours()]).toEqual([6, 26, 9]);
  });
  it("„w weekend” w sobotę po 9:00 → za tydzień", () => {
    const d = parseNaturalDate("w weekend", new Date(2026, 8, 26, 12, 0))!;
    expect(d.getDate()).toBe(3);
  });
  it("„koniec miesiąca” = 30 września 9:00, a po tym terminie następny miesiąc", () => {
    expect(parseNaturalDate("koniec miesiąca", NOW)?.getDate()).toBe(30);
    const later = parseNaturalDate("koniec miesiąca", new Date(2026, 8, 30, 12, 0))!;
    expect([later.getMonth(), later.getDate()]).toEqual([9, 31]);
  });
  it("„za miesiąc” z krótszym miesiącem trzyma się jego ostatniego dnia", () => {
    const d = parseNaturalDate("za miesiąc", new Date(2026, 0, 31, 10, 0))!;
    expect([d.getMonth(), d.getDate()]).toEqual([1, 28]);
  });
  it("skróty „pon”, „sob” nie są datą (tytuł nie zniknie), ale działają w powtarzaniu", () => {
    expect(parseNaturalDate("pon", NOW)).toBeNull();
    expect(parseNaturalDate("sob 10:00", NOW)).toBeNull();
    expect(parseRepeat("co pon.", NOW)?.rule).toEqual({ kind: "weekdays", days: [1] });
  });
  it("słowa jak „constructor” nie są frazą powtarzania", () => {
    for (const w of ["constructor", "valueOf", "toString", "co constructor", "w każdy hasOwnProperty"]) expect(parseRepeat(w, NOW)).toBeNull();
  });
  it("„co 7 dni” i „co 1 tydzień” to weekly", () => {
    expect(parseRepeat("co 7 dni", NOW)?.rule).toEqual({ kind: "weekly" });
    expect(parseRepeat("co 1 tydzien", NOW)?.rule).toEqual({ kind: "weekly" });
  });
});
