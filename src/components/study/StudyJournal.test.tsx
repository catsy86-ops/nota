import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { JournalEntry } from "@/lib/study/yStudy";
import { siteDirectory, siteKey } from "@/lib/study/sites";
import { PRACA } from "@/lib/storage/names";

// 150 dni po jednym wpisie: 20 grudnia 2026 wstecz do 24 lipca.
const journal: JournalEntry[] = Array.from({ length: 150 }, (_, i) => ({
  id: `e${i}`, at: new Date(2026, 11, 20 - i, 12).getTime(), kind: "ok", topic: null, text: `Montaż nr ${i}`,
  site: "Lipowa 5", checked: [], images: [],
}));
const dir = siteDirectory({}, journal);
const sites = {};

vi.mock("@/lib/study/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/study/store")>()),
  useStudyJournal: () => journal,
  useStudySites: () => sites,
  useSiteDirectory: () => dir,
}));
vi.mock("./JournalItem", () => ({ JournalItem: ({ entry }: { entry: JournalEntry }) => <li data-testid="row">{entry.text}</li> }));
vi.mock("./JournalEntrySheet", () => ({ JournalEntrySheet: () => null }));
vi.mock("./EntryCheck", () => ({ EntryCheckCard: () => null }));

const { StudyJournal } = await import("./StudyJournal");

const day = (key: string) => document.querySelector(`[data-journal-day="${key}"]`);
const rows = () => screen.queryAllByTestId("row");
const results = () => screen.getByTestId("journal-results");

// 150 wpisów i `getByRole` po całej osi: przy obciążonym komputerze ponad domyślne 5 s.
vi.setConfig({ testTimeout: 20_000 });

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  sessionStorage.setItem(PRACA.journalFilter, JSON.stringify({ site: siteKey("Lipowa 5") }));
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

describe("StudyJournal — wyniki filtra porcjami", () => {
  it("podpis podaje wszystkie trafienia, oś pierwsze 100, „Pokaż starsze” dokłada resztę", () => {
    render(<StudyJournal onPractice={vi.fn()} />);
    expect(results()).toHaveTextContent("Pasuje: 150 wpisów");
    expect(rows()).toHaveLength(100);
    fireEvent.click(screen.getByRole("button", { name: "Pokaż starsze (50 wpisów)" }));
    expect(rows()).toHaveLength(150);
    expect(screen.queryByRole("button", { name: /Pokaż starsze/ })).toBeNull();
  });

  it("szukanie znajduje wpis spoza porcji, a zmiana filtra zaczyna porcje od nowa", () => {
    render(<StudyJournal onPractice={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Pokaż starsze/ }));
    const search = screen.getByRole("searchbox", { name: "Szukaj w dzienniku" });
    fireEvent.change(search, { target: { value: "nr 149" } });
    expect(search).toHaveValue("nr 149");
    expect(rows().map((r) => r.textContent)).toEqual(["Montaż nr 149"]);
    fireEvent.change(search, { target: { value: "montaz" } });
    expect(results()).toHaveTextContent("Pasuje: 150 wpisów");
    expect(rows()).toHaveLength(100);
  });

  it("kalendarz budowy przechodzi do dnia, którego nie ma jeszcze na osi", () => {
    render(<StudyJournal onPractice={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Kalendarz budowy" }));
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole("button", { name: "Poprzedni miesiąc" }));
    expect(day("2026-08-10")).toBeNull();
    fireEvent.click(document.querySelector('[data-calendar-day="2026-08-10"]')!);
    expect(day("2026-08-10")).toHaveFocus();
    expect(day("2026-08-09")).toBeNull();
  });
});
