import { describe, expect, it } from "vitest";
import { findDateInText } from "./dateInText";

// Czwartek 5 listopada 2026, 12:00.
const NOW = new Date(2026, 10, 5, 12, 0);

describe("termin w treści notatki (Terminy 3.4)", () => {
  it("„w piątek o 10” w środku zdania", () => {
    const hit = findDateInText("Odbiór kuchni w piątek o 10, zabrać klucze", NOW)!;
    expect(hit.phrase).toBe("w piątek o 10");
    expect(hit.date).toEqual(new Date(2026, 10, 6, 10, 0));
  });

  it("„jutro 15:30” i data „12.11”", () => {
    expect(findDateInText("Dentysta jutro 15:30.", NOW)!.date).toEqual(new Date(2026, 10, 6, 15, 30));
    expect(findDateInText("Termin oddania 12.11 rano", NOW)!.phrase).toMatch(/^12\.11/);
  });

  it("zwykłe liczby i słowa nie są terminem", () => {
    expect(findDateInText("Kupić 3 worki cementu i 10 rur", NOW)).toBeNull();
    expect(findDateInText("W tym tygodniu zrobić porządek", NOW)).toBeNull();
    expect(findDateInText("", NOW)).toBeNull();
  });

  it("termin w przeszłości się nie liczy", () => {
    expect(findDateInText("Dziś o 8 było zebranie", NOW)).toBeNull();
  });
});

describe("godzina z kropką w treści notatki", () => {
  const find = (text: string) => { const hit = findDateInText(text, NOW); return hit && [hit.phrase, hit.date]; };

  it("po dniu to godzina", () => {
    expect(find("Dentysta jutro 7.30, zabrać kartę")).toEqual(["jutro 7.30", new Date(2026, 10, 6, 7, 30)]);
    expect(find("Odbiór w piątek o 14.05.")).toEqual(["w piątek o 14.05", new Date(2026, 10, 6, 14, 5)]);
    expect(find("Montaż 12.11 15.30 u klienta")).toEqual(["12.11 15.30", new Date(2026, 10, 12, 15, 30)]);
    expect(find("Jutro 16.20 w piwnicy")).toEqual(["Jutro 16.20", new Date(2026, 10, 6, 16, 20)]);
  });

  it.each(["2.50 zł", "16.20 m", "12.50 kg", "3.50 €", "o 2.50 zł"])("„jutro %s” to ilość, zostaje sam dzień", (amount) => {
    expect(find(`Jutro ${amount} za sztukę`)).toEqual(["Jutro", new Date(2026, 10, 6, 9, 0)]);
  });

  it("wyliczenie dat i data po przecinku nie dają godziny", () => {
    expect(find("Terminy: 12.11, 14.11 i 16.11")).toEqual(["12.11", new Date(2026, 10, 12, 9, 0)]);
    expect(find("Spotkanie w sobotę, 14.11")).toEqual(["w sobotę", new Date(2026, 10, 7, 9, 0)]);
  });

  it("dzień tygodnia z jego datą („w piątek 6.11”) i czas względny z datą nie dają godziny", () => {
    expect(find("Odbiór w piątek 6.11")).toEqual(["w piątek", new Date(2026, 10, 6, 9, 0)]);
    expect(find("Za 3 dni 14.11 odbiór")).toEqual(["Za 3 dni", new Date(2026, 10, 8, 12, 0)]);
  });

  it("same kwoty i wymiary nie są terminem", () => {
    expect(find("Rura 16.20 m po 2.50 zł")).toBeNull();
  });
});
