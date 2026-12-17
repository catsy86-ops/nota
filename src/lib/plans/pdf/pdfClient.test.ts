import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PDF_VERSION } from "./pdfClient";

// Plan końcowy P3: PDF.js leży w public/pdf/<wersja>/ (scripts/copy-pdf.mjs), a kod zna ścieżkę po stałej.
describe("PDF.js z własnego adresu", () => {
  it("wersja w kodzie zgadza się z package.json (inaczej ścieżka w public/pdf byłaby martwa)", () => {
    const pkg = JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as { dependencies: Record<string, string> };
    expect(pkg.dependencies["pdfjs-dist"]).toBe(PDF_VERSION);
  });
});
