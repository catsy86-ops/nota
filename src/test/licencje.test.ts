import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { collectLicenses, HEADER, licensesText } from "../../scripts/licencje.mjs";

describe("spis licencji (6.3)", () => {
  const list = collectLicenses();

  it("obejmuje biblioteki z paczki, kroje i pakiety kopiowane do public/, bez narzędzi", () => {
    const names = new Set(list.map((p) => p.name));
    for (const n of ["react", "yjs", "mermaid", "elkjs", "pdfjs-dist", "tesseract.js-core", "@fontsource/barlow-condensed", "@tesseract.js-data/pol", "@capgo/capacitor-health"]) expect(names).toContain(n);
    expect(names).not.toContain("vitest");
    expect(list.filter((p) => !p.text || p.license === "zob. treść").map((p) => p.name)).toEqual([]);
  });

  it("podaje źródło elkjs (wymaga tego EPL-2.0), a okno rozpoznaje początek pliku", () => {
    expect(licensesText(list)).toContain("https://github.com/kieler/elkjs");
    const inApp = /const HEADER = "([^"]+)"/.exec(readFileSync("src/components/about/Licenses.tsx", "utf8"))?.[1];
    expect(inApp).toBeTruthy();
    expect(HEADER.startsWith(inApp!)).toBe(true);
  });
});
