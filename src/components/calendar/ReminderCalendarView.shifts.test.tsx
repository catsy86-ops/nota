import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { DayEntry, ShiftType } from "@/lib/shifts/model";
import { dayKey } from "@/lib/reminderOccurrences";

const shiftsState = vi.hoisted(() => ({ data: { types: [] as unknown[], days: {} as Record<string, unknown> } }));

vi.mock("@/lib/shifts", async (original) => ({
  ...(await original<typeof import("@/lib/shifts")>()),
  useShifts: () => shiftsState.data,
}));
vi.mock("@/hooks/NotesProvider", () => ({ useNotesContext: () => ({ updateNote: () => {} }) }));
vi.mock("./useStudyDayMarks", () => ({ useStudyDayMarks: () => new Map() }));
vi.mock("@/components/shifts/DayDialog", () => ({ DayDialog: () => null }));

import { ReminderCalendarView } from "./ReminderCalendarView";

const types: ShiftType[] = [
  { id: "r", name: "Ranna", short: "R", color: "#3b82f6", start: "06:00", end: "14:00", breakMin: 0, kind: "work" },
  { id: "u", name: "Urlop", short: "U", color: "#10b981", start: "08:00", end: "16:00", breakMin: 0, kind: "absence" },
  { id: "l4", name: "L4", short: "L4", color: "#64748b", start: "08:00", end: "16:00", breakMin: 0, kind: "absence" },
  { id: "w", name: "Wolne", short: "W", color: "#64748b", start: "08:00", end: "16:00", breakMin: 0, kind: "work", dayOff: true },
];

/** Widok z wpisem na dziś — dzisiejszy dzień jest wybrany od razu, więc widać go i w panelu, i na liście. */
function renderToday(entry: DayEntry) {
  shiftsState.data = { types, days: { [dayKey(new Date())]: entry } };
  render(
    <MemoryRouter>
      <ReminderCalendarView notes={[]} onCreateNote={vi.fn()} onSetReminder={vi.fn()} />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("Kalendarz: notatka zmiany w panelu dnia", () => {
  it("stoi pod zmianą, przycięta i z podziałem na wiersze", () => {
    renderToday({ type: "r", note: "  ul. Lipowa 5\nkod 12 \n" });
    const panel = screen.getByRole("region", { name: "Terminy wybranego dnia" });
    const note = within(panel).getByTestId("day-panel-shift-note");
    expect(note.textContent).toBe("ul. Lipowa 5\nkod 12");
    expect(note.className).toContain("whitespace-pre-line");
    expect(note.className).toContain("[overflow-wrap:anywhere]");
  });

  it.each([undefined, "", " \n "])("bez treści (%j) wiersza nie ma", (note) => {
    renderToday({ type: "r", note });
    expect(screen.queryByTestId("day-panel-shift-note")).toBeNull();
  });
});

describe("Kalendarz: zmiana na liście miesiąca", () => {
  it.each([
    ["r", "Ranna 06:00–14:00"],
    ["u", "Urlop"],
    ["l4", "L4"],
    ["w", "Wolne"],
  ])("rodzaj %s ma opis „%s”", (type, label) => {
    renderToday({ type });
    const row = within(screen.getByRole("list", { name: "Agenda miesiąca" })).getAllByRole("button")
      .find((b) => b.textContent?.endsWith(label));
    expect(row).toBeDefined();
    if (type !== "r") expect(row!.textContent).not.toMatch(/\d\d:\d\d/);
  });
});
