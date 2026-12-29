import { describe, expect, it } from "vitest";
import { clockAfter } from "./clockInWords";

describe("clockAfter: godzina po powtarzaniu", () => {
  const after = (head: string, rest: string) => clockAfter(head.split(" "), rest.split(" "), { repeat: true });

  it("dwukropek, „o” i kropka", () => {
    expect(after("codziennie", "7:30 tabletki")).toEqual({ hours: 7, minutes: 30, used: 1 });
    expect(after("codziennie", "o 7 tabletki")).toEqual({ hours: 7, minutes: 0, used: 2 });
    expect(after("codziennie", "7.30 tabletki")).toEqual({ hours: 7, minutes: 30, used: 1 });
    expect(after("co piątek", "o 14.05 odbiór")).toEqual({ hours: 14, minutes: 5, used: 2 });
  });

  it("data, ilość i sama liczba to nie godzina", () => {
    expect(after("co rok", "14.05 przegląd")).toBeNull();
    expect(after("codziennie", "2.50 zł do skarbonki")).toBeNull();
    expect(after("codziennie", "2 tabletki")).toBeNull();
    expect(after("codziennie", "")).toBeNull();
  });
});
