import { describe, expect, it } from "vitest";
import { dateDm, dateDmy, dateTimePl, dayKeyDmy, timeHm } from "./dateFormat";

describe("dateFormat", () => {
  const at = new Date(2026, 0, 5, 23, 59).getTime();
  it("dd.mm.rrrr i dd.mm z zerem wiodącym, czas lokalny", () => {
    expect(dateDmy(at)).toBe("05.01.2026");
    expect(dateDm(at)).toBe("05.01");
    expect(dateDmy(new Date(2026, 11, 31))).toBe("31.12.2026");
  });
  it("zgodne z dawnym toLocaleDateString pl-PL (2-digit)", () => {
    expect(dateDmy(at)).toBe(new Date(at).toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit", year: "numeric" }));
    expect(dateDm(at)).toBe(new Date(at).toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" }));
  });
  it("klucz dnia na datę", () => {
    expect(dayKeyDmy("2026-12-09")).toBe("09.12.2026");
  });
  it("godzina i data z godziną po polsku (NN-3)", () => {
    expect(timeHm(at)).toBe("23:59");
    expect(dateTimePl(at)).toBe("5 sty 2026, 23:59");
    expect(dateTimePl(new Date(2026, 9, 1, 7, 5))).toBe("1 paź 2026, 07:05");
  });
});
