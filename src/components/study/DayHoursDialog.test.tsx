import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { setAuthor } from "@/lib/study/companyPrefs";
import type { JournalEntry } from "@/lib/study/yStudy";

const setDayHours = vi.fn();
let journal: JournalEntry[] = [];
const sites: Record<string, { name: string; hours?: { id: string; minutes: number; by?: string }[] }> = { a: { name: "Dom A" }, b: { name: "Dom B" }, c: { name: "Dom C" } };
const dir = [{ id: "a", name: "Dom A" }, { id: "b", name: "Dom B" }, { id: "c", name: "Dom C" }, { id: "z", name: "Stary dom", archived: 1 }];
vi.mock("@/lib/study/store", () => ({
  useStudy: () => ({ journal, sites }), useStudyJournal: () => ({ journal, sites }).journal, useStudySites: () => ({ journal, sites }).sites, useStudySlice: (sel: (s: never) => unknown) => sel(({ journal, sites }) as never),
  useSiteDirectory: () => dir,
  setDayHours: (...a: unknown[]) => setDayHours(...a),
}));
// Dzień ma 8 godzin pracy z Grafiku.
vi.mock("@/lib/shifts", () => ({ useShifts: () => null }));
vi.mock("@/lib/study/report", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/study/report")>();
  return { ...real, workOn: () => ({ minutes: 480, label: "Dniówka" }) };
});
vi.mock("@/lib/haptics", () => ({ haptic: vi.fn() }));
let records = new Map<string, unknown>();
vi.mock("@/lib/study/entryCheckStore", () => ({ useEntryCheck: () => ({ items: [], custom: false, records }) }));

const { DayHoursDialog } = await import("./DayHoursDialog");

const DAY = "2026-10-14";
const entry = (id: string, siteId: string, name: string): JournalEntry => ({
  id, at: new Date(2026, 9, 14, 12).getTime(), kind: "ok", topic: null, text: "praca",
  site: name, siteId, checked: [], images: [], fittings: [],
});

beforeEach(() => {
  setDayHours.mockReset();
  journal = [entry("e1", "a", "Dom A"), entry("e2", "b", "Dom B")];
  records = new Map();
});

afterEach(() => {
  cleanup();
});

describe("DayHoursDialog — godziny na budowach", () => {
  it("pokazuje pola dla budów z wpisami tego dnia", () => {
    render(<DayHoursDialog day={DAY} label="środa" onOpenChange={vi.fn()} />);
    expect(screen.getByLabelText("Godziny: Dom A")).toBeInTheDocument();
    expect(screen.getByLabelText("Godziny: Dom B")).toBeInTheDocument();
  });

  it("zapis sumuje wpisane godziny na minuty", () => {
    const onOpenChange = vi.fn();
    render(<DayHoursDialog day={DAY} label="środa" onOpenChange={onOpenChange} />);
    fireEvent.change(screen.getByLabelText("Godziny: Dom A"), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText("Godziny: Dom B"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));

    expect(setDayHours).toHaveBeenCalledWith(DAY, { a: 360, b: 120 });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("błędny format blokuje zapis i pokazuje podpowiedź", () => {
    render(<DayHoursDialog day={DAY} label="środa" onOpenChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Godziny: Dom A"), { target: { value: "sześć" } });

    expect(screen.getByRole("alert")).toHaveTextContent(/Wpisz godziny/);
    expect(screen.getByRole("button", { name: "Zapisz" })).toBeDisabled();
  });

  it("przy jednym pustym polu pokazuje resztę dnia", () => {
    render(<DayHoursDialog day={DAY} label="środa" onOpenChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Godziny: Dom A"), { target: { value: "6" } });

    expect(screen.getByTestId("day-hours-left")).toHaveTextContent(/Puste pole dostanie resztę/);
  });

  it("wpisano więcej niż Grafik ma godzin — ostrzeżenie", () => {
    render(<DayHoursDialog day={DAY} label="środa" onOpenChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Godziny: Dom A"), { target: { value: "9" } });
    fireEvent.change(screen.getByLabelText("Godziny: Dom B"), { target: { value: "2" } });

    expect(screen.getByTestId("day-hours-left")).toHaveTextContent(/więcej niż w Grafiku/);
  });

  it("„+ Budowa” dokłada budowę bez wpisu (bez archiwum); pusta nic nie zapisuje i nie zabiera reszty dnia", () => {
    render(<DayHoursDialog day={DAY} label="środa" onOpenChange={vi.fn()} />);
    const add = screen.getByRole("combobox", { name: "Dodaj budowę bez wpisu tego dnia" });
    expect(screen.queryByRole("option", { name: "Stary dom" })).toBeNull();
    fireEvent.change(add, { target: { value: "c" } });
    expect(screen.getByLabelText("Godziny: Dom C")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Godziny: Dom A"), { target: { value: "6" } });
    // Jedno puste pole z wpisem (Dom B) dostaje resztę — dołożona Dom C się nie liczy.
    expect(screen.getByTestId("day-hours-left")).toHaveTextContent(/Puste pole dostanie resztę/);
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(setDayHours).toHaveBeenCalledWith(DAY, { a: 360, b: 0 });
  });

  it("z karty budowy: ta budowa na liście mimo braku wpisu, dzień do zmiany", () => {
    journal = [];
    render(<DayHoursDialog day={DAY} siteId="c" onOpenChange={vi.fn()} />);
    expect(screen.getByLabelText("Dzień")).toHaveValue(DAY);
    fireEvent.change(screen.getByLabelText("Godziny: Dom C"), { target: { value: "3,5" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(setDayHours).toHaveBeenCalledWith(DAY, { c: 210 });
  });

  it("„Wchodzę” i „Wychodzę” podpowiadają godziny budowy bez wpisanych; ręczna wartość wygrywa (1.6)", async () => {
    const { recordKey } = await import("@/lib/study/entryCheck");
    const at = new Date(2026, 9, 14, 7, 0).getTime();
    records = new Map([[recordKey("a", DAY), { site: "a", day: DAY, done: [], at, leftAt: at + 330 * 60_000 }]]);
    render(<DayHoursDialog day={DAY} label="środa" onOpenChange={vi.fn()} />);
    expect(screen.getByLabelText("Godziny: Dom A")).toHaveValue("5,5");
    expect(screen.getByTestId("day-hours-presence")).toHaveTextContent("z wejścia i wyjścia");
    fireEvent.change(screen.getByLabelText("Godziny: Dom A"), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(setDayHours).toHaveBeenCalledWith(DAY, { a: 360, b: 0 });
  });

  it("budowa z wejściem i wyjściem, ale bez wpisu, jest na liście z godzinami (1.8)", async () => {
    const { recordKey } = await import("@/lib/study/entryCheck");
    const at = new Date(2026, 9, 14, 7, 0).getTime();
    journal = [];
    records = new Map([[recordKey("c", DAY), { site: "c", day: DAY, done: [], at, leftAt: at + 480 * 60_000 }]]);
    render(<DayHoursDialog day={DAY} label="środa" onOpenChange={vi.fn()} />);
    expect(screen.getByLabelText("Godziny: Dom C")).toHaveValue("8");
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(setDayHours).toHaveBeenCalledWith(DAY, { c: 480 });
  });

  it("godziny innej osoby są do odczytu, moje pole zostaje puste, a „To moje” przejmuje wpis", () => {
    sites.a.hours = [{ id: DAY, minutes: 480 }, { id: `${DAY}@marek`, minutes: 300, by: "Marek" }];
    setAuthor("Jan");
    try {
      render(<DayHoursDialog day={DAY} label="środa" onOpenChange={vi.fn()} />);
      expect(screen.getAllByTestId("day-hours-other").map((x) => x.textContent)).toEqual([expect.stringMatching(/^Bez imienia: 8/), expect.stringMatching(/^Marek: 5/)]);
      expect(screen.getByLabelText("Godziny: Dom A")).toHaveValue("");
      fireEvent.click(screen.getByRole("button", { name: "To moje: bez imienia, Dom A" }));
      expect(screen.getByLabelText("Godziny: Dom A")).toHaveValue("8");
      expect(screen.getByTestId("day-hours-left")).not.toHaveTextContent("resztę");
      fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));
      expect(setDayHours).toHaveBeenCalledWith(DAY, { a: 480, b: 0 }, { a: [DAY] });
    } finally { delete sites.a.hours; setAuthor(""); }
  });
});
