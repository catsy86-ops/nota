import { describe, expect, it } from "vitest";
import { canvasBounds, CANVAS_IMAGE_MAX_SIDE, colorOf, imageScale, wrapText } from "./canvasImage";
import type { CanvasNode } from "@/lib/canvas/model";

const text = (id: string, x: number, y: number, w = 200, h = 100): CanvasNode => ({ id, type: "text", text: id, x, y, width: w, height: h });
const chars = (s: string) => s.length; // 1 „piksel” na znak

describe("obraz kanwy (K3 planu rozwoju)", () => {
  it("canvasBounds obejmuje karty z marginesem 40; pusta → null", () => {
    expect(canvasBounds([text("a", 0, 0), text("b", 300, 200, 100, 50)])).toEqual({ x: -40, y: -40, w: 480, h: 330 });
    expect(canvasBounds([])).toBeNull();
  });
  it("imageScale: 2×, mniej dla ogromnej kanwy", () => {
    expect(imageScale({ w: 1000, h: 500 })).toBe(2);
    expect(imageScale({ w: 12_000, h: 100 })).toBe(CANVAS_IMAGE_MAX_SIDE / 12_000);
  });
  it("colorOf: presety JSON Canvas, #rrggbb z pliku, reszta bez koloru", () => {
    expect(colorOf("4")).toMatch(/^#[0-9a-f]{6}$/);
    expect(colorOf("#A1B2C3")).toBe("#A1B2C3");
    expect(colorOf("red")).toBeNull();
    expect(colorOf(undefined)).toBeNull();
  });
  it("wrapText: zawija po słowach, zachowuje akapity, przycina z wielokropkiem", () => {
    expect(wrapText("ala ma kota", 6, chars, 5)).toEqual(["ala ma", "kota"]);
    expect(wrapText("raz\ndwa", 10, chars, 5)).toEqual(["raz", "dwa"]);
    const cut = wrapText("jeden dwa trzy cztery pięć", 9, chars, 2);
    expect(cut).toHaveLength(2);
    expect(cut[1].endsWith("…")).toBe(true);
    expect(wrapText("bardzodługiesłowo", 4, chars, 3)).toEqual(["bardzodługiesłowo"]);
  });
});
