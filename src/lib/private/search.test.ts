import { describe, expect, it } from "vitest";
import { searchPrivate } from "./search";

const item = (id: string, title: string, content = "", over: { checklist?: string[]; labels?: string[] } = {}) => ({
  id, content: { title, content, labels: over.labels ?? [], checklist: (over.checklist ?? []).map((text, i) => ({ id: String(i), text, checked: false })) },
});

describe("searchPrivate", () => {
  const items = [
    item("tresc", "Umowa", "Numer konta u notariusza: Żółta 5"),
    item("tytul", "Żółta teczka"),
    item("lista", "Zakupy", "", { checklist: ["Sejf na ŁÓDŹ"], labels: ["dom"] }),
  ];

  it("tytuł, treść, lista zadań i etykiety, bez ogonków i wielkości liter; tytuł najpierw", () => {
    expect(searchPrivate(items, "ZOLTA").map((h) => h.id)).toEqual(["tytul", "tresc"]);
    expect(searchPrivate(items, "lodz").map((h) => h.id)).toEqual(["lista"]);
    expect(searchPrivate(items, "dom sejf").map((h) => h.id)).toEqual(["lista"]);
    expect(searchPrivate(items, "umowa notariusz").map((h) => h.id)).toEqual(["tresc"]);
    expect(searchPrivate(items, "umowa sejf")).toEqual([]);
  });

  it("fragment z trafieniem tylko spoza tytułu", () => {
    expect(searchPrivate(items, "notariusza")[0].snippet).toBe("Numer konta u notariusza: Żółta 5");
    expect(searchPrivate(items, "teczka")[0]).toEqual({ id: "tytul", title: "Żółta teczka" });
  });

  it("puste zapytanie nic nie zwraca, a znaki wyrażeń regularnych to zwykły tekst", () => {
    expect(searchPrivate(items, "  ")).toEqual([]);
    expect(searchPrivate(items, "(.*[")).toEqual([]);
    expect(searchPrivate([item("a", "Kod (1.0)")], "(1.0)")).toHaveLength(1);
  });
});
