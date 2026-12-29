import path from "node:path";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contentType, fileFor, isExternal, isOwn, mayUse, ORIGIN, securityHeaders, visibleBounds } from "../../desktop/lib.mjs";
import { DESKTOP_FILE } from "@/lib/native/apkRelease";

// Aplikacja na komputer (`desktop/`): czysta część powłoki Electrona.
const ROOT = path.resolve("dist");

describe("powłoka na komputer", () => {
  it("podaje pliki tylko z katalogu aplikacji", () => {
    expect(fileFor(ROOT, "/")).toBe(path.join(ROOT, "index.html"));
    expect(fileFor(ROOT, "/assets/a%20b.js")).toBe(path.join(ROOT, "assets", "a b.js"));
    for (const bad of ["/../package.json", "/%2e%2e/package.json", "/..%5C..%5Cx", "/%00", "/%E0%A4%A"]) {
      const f = fileFor(ROOT, bad);
      expect(f === null || !path.relative(ROOT, f).startsWith(".."), bad).toBe(true);
    }
    expect(fileFor(ROOT, "/%2e%2e%2fpackage.json")).toBeNull();
  });

  it("moduły i WASM mają typ, bez którego przeglądarka ich nie uruchomi", () => {
    expect(contentType("a.mjs")).toMatch(/^text\/javascript/);
    expect(contentType("a.wasm")).toBe("application/wasm");
  });

  it("strona dostaje politykę CSP z vercel.json, bez HSTS", () => {
    const h = securityHeaders(JSON.parse(readFileSync("vercel.json", "utf8")));
    expect(h["Content-Security-Policy"]).toContain("script-src 'self'");
    expect(Object.keys(h)).not.toContain("Strict-Transport-Security");
    expect(() => securityHeaders({ headers: [] })).toThrow();
  });

  it("systemowi oddaje tylko bezpieczne adresy", () => {
    for (const ok of ["https://wa.me/48", "tel:+48123", "mailto:a@b.pl"]) expect(isExternal(ok)).toBe(true);
    for (const bad of ["file:///C:/Windows/calc.exe", "ms-settings:", "javascript:alert(1)", "zwykły tekst"]) expect(isExternal(bad)).toBe(false);
  });

  it("zgody i nawigacja tylko dla własnej strony", () => {
    expect(isOwn(`${ORIGIN}/praca`)).toBe(true);
    expect(isOwn(`blob:${ORIGIN}/1`)).toBe(true);
    expect(isOwn("app://notki.obcy/")).toBe(false);
    expect(mayUse("notifications", `${ORIGIN}/`)).toBe(true);
    expect(mayUse("notifications", "https://obca.pl/")).toBe(false);
    expect(mayUse("usb", `${ORIGIN}/`)).toBe(false);
  });

  it("okno nie otwiera się na odłączonym monitorze", () => {
    const screen = [{ x: 0, y: 0, width: 1920, height: 1040 }];
    const b = { x: 100, y: 50, width: 1200, height: 800 };
    expect(visibleBounds(b, screen)).toEqual(b);
    expect(visibleBounds({ ...b, x: 2500 }, screen)).toBeNull();
    expect(visibleBounds({ ...b, width: NaN }, screen)).toBeNull();
    expect(visibleBounds(null, screen)).toBeNull();
  });

  it("nazwa instalatora zgadza się z linkiem „Pobierz”", () => {
    expect(readFileSync("desktop/build.mjs", "utf8")).toContain(`artifactName: "${DESKTOP_FILE}"`);
  });
});
