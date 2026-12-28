import { describe, expect, it } from "vitest";
import { FEATURE_GROUPS, NEWS } from "./about";
import { CHANGELOG } from "./changelog";

describe("treść „O aplikacji”", () => {
  it.each([["Co nowego", NEWS.groups], ["Wszystkie funkcje", FEATURE_GROUPS]] as const)("%s: działy i punkty bez powtórzeń i pustych", (_name, groups) => {
    const titles = groups.map((g) => g.title);
    const items = groups.flatMap((g) => g.items);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(items).size).toBe(items.length);
    expect(groups.filter((g) => g.items.length === 0)).toEqual([]);
  });

  it("punkty są bez kropki na końcu i bez numerów zadań", () => {
    const items = [...NEWS.groups, ...FEATURE_GROUPS].flatMap((g) => g.items);
    expect(items.filter((i) => i.endsWith(".") || /\b(Fala|Faza|Etap) \d|\b[A-Z]{1,2}\d+(\.\d+)?\b(?!M)/.test(i))).toEqual([]);
  });

  it("„Co nowego” należy do bieżącego wydania albo zaczyna się od niego", () => {
    if (NEWS.since === undefined) return;
    const [year, , day] = CHANGELOG[0].version.split(".");
    expect(NEWS.since).toMatch(new RegExp(`^${Number(day)} \\S+ ${year}$`));
  });
});
