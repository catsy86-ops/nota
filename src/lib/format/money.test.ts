import { describe, expect, it } from "vitest";
import { csvFixed2, formatGrosze, formatZlAuto, groszeToZl, zlToGrosze } from "./money";

const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");

describe("money", () => {
  it("grosze ↔ złote, zaokrąglenie bez błędu zmiennoprzecinkowego", () => {
    expect(groszeToZl(1999)).toBe(19.99);
    expect(zlToGrosze(19.99)).toBe(1999);
    expect(zlToGrosze(0.1 + 0.2)).toBe(30);
  });

  it("formatGrosze: dwa miejsca, separator tysięcy, „zł”", () => {
    expect(plain(formatGrosze(1234550))).toBe("12 345,50 zł");
    expect(plain(formatGrosze(5))).toBe("0,05 zł");
  });

  it("formatZlAuto: bez ułamka dla całych", () => {
    expect(plain(formatZlAuto(18000))).toBe("18 000 zł");
    expect(plain(formatZlAuto(12250.5))).toBe("12 250,50 zł");
  });

  it("csvFixed2: przecinek, bez separatora tysięcy", () => {
    expect(csvFixed2(1234.5)).toBe("1234,50");
    expect(csvFixed2(0)).toBe("0,00");
  });
});
