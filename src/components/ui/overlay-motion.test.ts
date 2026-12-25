import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Tailwind 4 środkuje okno właściwością `translate`, a `tw-animate-css` rusza `transform`. Klasy `slide-*` z wersji
// dla Tailwind 3 dodawały drugie −50% i okno wjeżdżało ukosem z lewego górnego rogu.
describe("okna wyśrodkowane pojawiają się w miejscu", () => {
  it.each(["dialog", "alert-dialog"])("%s bez przesunięcia w bok i z góry", (name) => {
    const source = readFileSync(`src/components/ui/${name}.tsx`, "utf8");
    expect(source.match(/slide-(?:in-from|out-to)-(?:left|top)[\w/[\]%-]*/g) ?? []).toEqual([]);
  });
  it("arkusz na telefonie dalej wysuwa się od dołu", () => {
    expect(readFileSync("src/components/ui/dialog.tsx", "utf8")).toContain("phone:data-[state=open]:slide-in-from-bottom");
  });
});
