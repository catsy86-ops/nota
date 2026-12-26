import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Button, type ButtonProps } from "@/components/ui/button";

// Krok 5.7: na dotyku każdy rozmiar ma co najmniej 44 px. jsdom nie liczy układu, więc tu pilnujemy klas po scaleniu
// z klasami z miejsca użycia; prawdziwe wymiary mierzy `e2e/touch-targets-phone.spec.ts`.

const cls = (props: ButtonProps) => {
  const { unmount } = render(<Button {...props}>OK</Button>);
  const list = screen.getByRole("button").className.split(/\s+/);
  unmount();
  return list;
};

const TEXT_SIZES = ["default", "sm", "pill", "chip", "chip-md"] as const;

describe("Button: cel dotyku", () => {
  it.each(TEXT_SIZES)("rozmiar %s ma na dotyku co najmniej 44 px wysokości", (size) => {
    expect(cls({ size })).toContain("coarse:min-h-11");
  });

  it.each(["sm", "pill", "chip", "chip-md"] as const)("rozmiar %s z samą ikoną ma na dotyku co najmniej 44 px szerokości", (size) => {
    expect(cls({ size })).toContain("coarse:min-w-11");
  });

  it.each(["icon", "icon-sm"] as const)("rozmiar %s rośnie na dotyku do 44×44 px", (size) => {
    expect(cls({ size })).toEqual(expect.arrayContaining(["coarse:h-11", "coarse:w-11"]));
  });

  it.each(["h-7", "h-8", "h-auto p-0", "size-8 p-0", "coarse:h-9"])("własna wysokość „%s” w miejscu użycia nie zdejmuje minimum", (className) => {
    const list = cls({ size: "sm", className });
    expect(list).toEqual(expect.arrayContaining([...className.split(" "), "coarse:min-h-11"]));
  });

  it("na komputerze wysokości zostają: 40 px i 36 px", () => {
    expect(cls({})).toContain("h-10");
    expect(cls({ size: "sm" })).toContain("h-9");
  });
});
