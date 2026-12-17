import { describe, expect, it } from "vitest";
import { isOldWebView } from "./pdfImport";

describe("stary Android WebView (PDF.js legacy wymaga Chrome 125+)", () => {
  const wv = (v: number) => `Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${v}.0.0.0 Mobile Safari/537.36`;
  it("stary WebView — tak; nowy WebView i zwykły Chrome — nie", () => {
    expect(isOldWebView(wv(99))).toBe(true);
    expect(isOldWebView(wv(124))).toBe(true);
    expect(isOldWebView(wv(125))).toBe(false);
    expect(isOldWebView("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/99.0 Mobile Safari/537.36")).toBe(false);
    expect(isOldWebView("")).toBe(false);
  });
});
