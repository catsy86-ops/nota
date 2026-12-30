import { beforeEach, describe, expect, it, vi } from "vitest";
import { SETTINGS_KEYS } from "@/lib/backup/build";
import { PRACA } from "@/lib/storage/names";
import { cleanLogo, getCompanyLogo, LOGO_MAX_CHARS, setCompanyLogo } from "./companyLogo";

const LOGO = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

beforeEach(() => { localStorage.clear(); setCompanyLogo(""); });

describe("logo firmy", () => {
  it("zapisuje i usuwa logo", () => {
    expect(setCompanyLogo(LOGO)).toBe(true);
    expect(getCompanyLogo()).toBe(LOGO);
    expect(JSON.parse(localStorage.getItem(PRACA.companyLogo)!)).toBe(LOGO);
    expect(setCompanyLogo("")).toBe(true);
    expect(getCompanyLogo()).toBe("");
  });

  it("odrzuca wszystko poza małym JPEG-iem", () => {
    for (const bad of [null, 5, "https://example.com/logo.jpg", "data:image/svg+xml;base64,PHN2Zz4=", "data:image/png;base64,iVBORw0KGgo=", "data:image/jpeg;base64,iVBORw0KGgo=", `${LOGO}" onerror="x`, `data:image/jpeg;base64,/9j/${"A".repeat(LOGO_MAX_CHARS)}`]) {
      expect(cleanLogo(bad)).toBe("");
    }
  });

  it("zły obraz nie zastępuje dobrego", () => {
    setCompanyLogo(LOGO);
    expect(setCompanyLogo("data:image/png;base64,AAAA")).toBe(false);
    expect(getCompanyLogo()).toBe(LOGO);
  });

  it("pełna pamięć: mówi o tym i zostawia poprzednie logo", () => {
    setCompanyLogo(LOGO);
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    try { expect(setCompanyLogo("data:image/jpeg;base64,/9j/BBBB")).toBe(false); } finally { spy.mockRestore(); }
    expect(getCompanyLogo()).toBe(LOGO);
  });

  it("wchodzi do kopii zapasowej", () => {
    expect(SETTINGS_KEYS).toContain(PRACA.companyLogo);
  });
});
