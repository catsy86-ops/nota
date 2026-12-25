import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Nagłówki bezpieczeństwa hostingu (Plan-nowy 1.11). Źródłem jest vercel.json: z niego czyta je też
 * `vite preview` (e2e pod egzekwowanym CSP). netlify.toml musi mieć te same wartości.
 */
const root = resolve(__dirname, "../..");

function vercelHeaders(): Record<string, string> {
  const vercel = JSON.parse(readFileSync(resolve(root, "vercel.json"), "utf8")) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
  const rule = vercel.headers.find((h) => h.source === "/(.*)");
  return Object.fromEntries((rule?.headers ?? []).map((h) => [h.key, h.value]));
}

function netlifyHeaders(): Record<string, string> {
  const toml = readFileSync(resolve(root, "netlify.toml"), "utf8");
  const block = toml.split("[[headers]]").find((b) => /for = "\/\*"/.test(b))?.split("[headers.values]")[1] ?? "";
  return Object.fromEntries(Array.from(block.matchAll(/^\s+([\w-]+) = "(.*)"$/gm), (m) => [m[1], m[2]]));
}

describe("brakujące pliki to 404, nie strona aplikacji", () => {
  // Kawałek kodu ze starej wersji: index.html pod nazwą .js trafiłby na 60 dni do pamięci service workera.
  it.each(["assets", "ocr", "pdf"])("/%s/ poza regułą dla całej aplikacji, w obu plikach hostingu", (dir) => {
    const { rewrites } = JSON.parse(readFileSync(resolve(root, "vercel.json"), "utf8")) as { rewrites: { source: string; destination: string }[] };
    // Vercel po regule na nieistniejący plik sprawdza dalsze, więc osobne „/assets-missing” i tak kończyło na index.html.
    const app = new RegExp(`^${rewrites.find((r) => r.destination === "/index.html")!.source}$`);
    expect(app.test(`/${dir}/nie-ma.js`)).toBe(false);
    expect(app.test("/praca")).toBe(true);
    expect(app.test("/")).toBe(true);

    const blocks = readFileSync(resolve(root, "netlify.toml"), "utf8").split("[[redirects]]").slice(1);
    const net = blocks.findIndex((b) => b.includes(`from = "/${dir}/*"`));
    expect(net).toBeGreaterThanOrEqual(0);
    expect(blocks[net]).toContain("status = 404");
    expect(net).toBeLessThan(blocks.findIndex((b) => b.includes('from = "/*"')));
  });
});

describe("nagłówki bezpieczeństwa", () => {
  it("vercel.json i netlify.toml mają te same nagłówki dla wszystkich stron", () => {
    expect(netlifyHeaders()).toEqual(vercelHeaders());
  });

  it("CSP jest egzekwowane i bez skryptów inline", () => {
    const h = vercelHeaders();
    expect(h["Content-Security-Policy-Report-Only"]).toBeUndefined();
    const csp = h["Content-Security-Policy"];
    expect(csp).toMatch(/script-src 'self' 'wasm-unsafe-eval';/);
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    // Podgląd PDF w czytniku (5.6): ramka tylko z własnym adresem i `blob:`.
    expect(csp).toContain("frame-src 'self' blob:");
  });

  it("Trusted Types egzekwowane, jedyna polityka to default (S1.1)", () => {
    const csp = vercelHeaders()["Content-Security-Policy"];
    expect(csp).toContain("require-trusted-types-for 'script'");
    // Poza `default` tylko polityka DOMPurify (sanitizer w Mermaidzie tworzy własną „dompurify”).
    expect(csp).toMatch(/trusted-types default dompurify(;|$)/);
  });

  it("HSTS na rok, bez includeSubDomains (S17)", () => {
    const hsts = vercelHeaders()["Strict-Transport-Security"];
    expect(hsts).toBe("max-age=31536000");
    expect(hsts).not.toContain("includeSubDomains");
  });

  it("Permissions-Policy zostawia stronie funkcje, których używa aplikacja (S1.3)", () => {
    const pp = vercelHeaders()["Permissions-Policy"];
    // Kamera: kod QR, zdjęcia, skaner kodów; mikrofon: dyktowanie; lokalizacja: „Tu jestem”; czujniki: poziomica;
    // wake lock, schowek, udostępnianie i passkey: odpowiednio Grafik/skupienie, kopiowanie, systemowe „Udostępnij”, Skarbiec.
    for (const f of ["camera", "microphone", "geolocation", "accelerometer", "gyroscope", "magnetometer", "screen-wake-lock", "clipboard-read", "clipboard-write", "web-share", "publickey-credentials-get", "publickey-credentials-create"]) {
      expect(pp, f).toContain(`${f}=(self)`);
    }
  });

  it("Permissions-Policy wyłącza to, czego aplikacja nie używa (S1.3)", () => {
    const pp = vercelHeaders()["Permissions-Policy"];
    for (const f of ["payment", "usb", "serial", "hid", "bluetooth", "midi", "display-capture", "xr-spatial-tracking", "idle-detection", "browsing-topics"]) {
      expect(pp, f).toContain(`${f}=()`);
    }
  });

  it("COOP i CORP: same-origin (S1.3)", () => {
    const h = vercelHeaders();
    expect(h["Cross-Origin-Opener-Policy"]).toBe("same-origin");
    expect(h["Cross-Origin-Resource-Policy"]).toBe("same-origin");
  });
});
