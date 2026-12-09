import { describe, expect, it } from "vitest";
import { dateDm, dateDmy, dayKeyDmy } from "./dateFormat";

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
});
