import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { DayEntry, ShiftType } from "@/lib/shifts";
import { ShiftDnd, type DayActions } from "./ShiftDnd";
import { ShiftMonthGrid } from "./ShiftMonthGrid";
import { ShiftWeekView } from "./ShiftWeekView";

const TYPES: ShiftType[] = [
  { id: "r", name: "Rano", short: "R", color: "#3b82f6", start: "06:00", end: "10:00", breakMin: 0, kind: "work" },
  { id: "p", name: "Popołudnie", short: "P", color: "#ec4899", start: "16:00", end: "20:00", breakMin: 0, kind: "work" },
];
const typesById = new Map(TYPES.map((t) => [t.id, t]));
const days: Record<string, DayEntry> = { "2030-06-04": { type: "r" }, "2030-06-05": { type: "r" } };
const second: Record<string, DayEntry> = { "2030-06-04": { type: "p", note: "zlecenie" } };

const actions: DayActions = { transfer: () => {}, copyEntry: () => {}, paste: () => {} };
const wrap = (ui: React.ReactNode) => render(<ShiftDnd days={days} second={second} typesById={typesById} onTransfer={() => {}}>{ui}</ShiftDnd>);

afterEach(cleanup);

describe("dzień z dwiema zmianami w widokach Grafiku", () => {
  it("siatka miesiąca pokazuje oba skróty i czyta obie zmiany", () => {
    wrap(<ShiftMonthGrid month={new Date(2030, 5, 1)} days={days} second={second} typesById={typesById} onDay={() => {}} onMonthChange={() => {}} actions={actions} />);
    const cell = screen.getByRole("button", { name: /^4 czerwca/ });
    expect(cell).toHaveAccessibleName(/Rano 06:00–10:00, druga zmiana: Popołudnie 16:00–20:00, notatka: zlecenie/);
    expect(within(cell).getByTestId("second-shift")).toHaveTextContent(/^P/);
    expect(within(screen.getByRole("button", { name: /^5 czerwca/ })).queryByTestId("second-shift")).toBeNull();
  });

  it("widok tygodnia pokazuje godziny i notatkę drugiej zmiany", () => {
    wrap(<ShiftWeekView weekStart="2030-06-03" days={days} second={second} typesById={typesById} onDay={() => {}} onWeekChange={() => {}} remindersByDay={new Map()} titleOf={() => ""} actions={actions} />);
    const cell = screen.getByRole("button", { name: /^4 czerwca/ });
    expect(within(cell).getByTestId("second-shift")).toHaveTextContent("16:00–20:00");
    expect(cell).toHaveTextContent("zlecenie");
  });
});
