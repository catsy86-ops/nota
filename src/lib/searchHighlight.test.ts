import { describe, it, expect } from "vitest";
import { firstSnippet, matchParts, matchSnippets } from "./searchHighlight";

const hits = (text: string, tokens: string[]) => matchParts(text, tokens).filter((p) => p.hit).map((p) => p.text);

describe("matchParts", () => {
  it("bez tokenów i bez trafień zwraca cały tekst jako zwykły", () => {
    expect(matchParts("Zakup", [])).toEqual([{ text: "Zakup", hit: false }]);
    expect(matchParts("Zakup", ["kot"])).toEqual([{ text: "Zakup", hit: false }]);
  });

  it("wielkość liter bez znaczenia", () => {
    expect(hits("Plan Tygodnia", ["plan"])).toEqual(["Plan"]);
  });

  it("dopasowuje bez ogonków: „zolw” trafia w „żółw”, zaznaczając oryginał", () => {
    expect(hits("Mały żółw", ["zolw"])).toEqual(["żółw"]);
    expect(hits("Łódź", ["lodz"])).toEqual(["Łódź"]);
  });

  it("wiele trafień i wiele tokenów, bez nakładania", () => {
    expect(hits("ala ma kota, kot ma ale", ["kot", "ala"])).toEqual(["ala", "kot", "kot"]);
  });

  it("nakładające się zakresy łączą się w jeden", () => {
    expect(hits("abcdef", ["abc", "bcd"])).toEqual(["abcd"]);
  });

  it("zachowuje cały tekst po złożeniu fragmentów", () => {
    const text = "Zolw żółw ZÓŁW";
    expect(matchParts(text, ["zolw"]).map((p) => p.text).join("")).toBe(text);
  });
});

describe("matchParts: pozycje w oryginale", () => {
  it("„lazienka” trafia w „łazienka” i „ŁAZIENKA”", () => {
    expect(hits("Remont: łazienka, potem ŁAZIENKA na górze", ["lazienka"])).toEqual(["łazienka", "ŁAZIENKA"]);
  });

  it("zapytanie z ogonkami trafia w tekst bez ogonków", () => {
    expect(hits("stara lazienka", ["łazienka"])).toEqual(["lazienka"]);
  });

  it("znaki łączące: zaznaczenie obejmuje całe litery i nie przesuwa się za nimi", () => {
    const text = "Mały żółw i żółć, żółw".normalize("NFD");
    expect(text.length).toBeGreaterThan("Mały żółw i żółć, żółw".length);
    expect(hits(text, ["zolw"])).toEqual(["żółw", "żółw"].map((s) => s.normalize("NFD")));
    expect(hits(text, ["zolc"])).toEqual(["żółć".normalize("NFD")]);
    expect(matchParts(text, ["zolc"]).map((p) => p.text).join("")).toBe(text);
  });

  it("znaki specjalne wyrażeń regularnych są zwykłym tekstem", () => {
    expect(hits("Rura (łuk) 1.5 i 125", ["(luk)", "1.5"])).toEqual(["(łuk)", "1.5"]);
    expect(hits("a+b* [c] \\d $^|?", [".*", "\\d", "[c]"])).toEqual(["[c]", "\\d"]);
  });
});

describe("matchSnippets", () => {
  const far = "x".repeat(100);

  it("bez trafień i bez tokenów pusta lista", () => {
    expect(matchSnippets("łazienka", [])).toEqual([]);
    expect(matchSnippets("", ["kot"])).toEqual([]);
    expect(matchSnippets("łazienka", ["kot"])).toEqual([]);
  });

  it("trafia bez ogonków i pokazuje oryginalny tekst z kontekstem", () => {
    expect(matchSnippets("Nowa Łazienka na piętrze", ["lazienka"])).toEqual([
      { before: "Nowa ", match: "Łazienka", after: " na piętrze" },
    ]);
  });

  it("kontekst jest przycięty względem oryginału, także przy znakach łączących", () => {
    const text = "ó".normalize("NFD").repeat(50) + "łuk" + far;
    expect(matchSnippets(text, ["luk"])).toEqual([
      { before: "…" + "ó".normalize("NFD").repeat(20), match: "łuk", after: "x".repeat(60) + "…" },
    ]);
  });

  it("najwyżej `max` trafień; trafienia z początku tekstu to jeden fragment", () => {
    expect(matchSnippets(`łuk łuk ${far} łuk ${far} łuk ${far} łuk`, ["luk"])).toHaveLength(3);
    expect(matchSnippets("łuk łuk", ["luk"])).toHaveLength(1);
  });
});

describe("firstSnippet", () => {
  it("zwraca pierwsze trafienie z kontekstem", () => {
    const s = firstSnippet("Na początku jest szukane słowo i dalej tekst", ["szukane"]);
    expect(s).toEqual({ before: "Na początku jest ", match: "szukane", after: " słowo i dalej tekst" });
  });

  it("brak trafienia → null", () => {
    expect(firstSnippet("nic tu nie ma", ["xyz"])).toBeNull();
  });

  it("długi kontekst jest przycinany wielokropkiem", () => {
    const long = "a".repeat(100) + "KOT" + "b".repeat(100);
    const s = firstSnippet(long, ["kot"], 10);
    expect(s?.before.startsWith("…")).toBe(true);
    expect(s?.after.endsWith("…")).toBe(true);
    expect(s?.match).toBe("KOT");
  });
});
