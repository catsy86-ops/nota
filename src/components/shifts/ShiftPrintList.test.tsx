import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { TEST_EMPTY_SHIFT_DATA, TEST_SHIFT_TYPES } from "@/lib/shifts/testShiftTypes";
import { ShiftPrintList } from "./ShiftPrintList";

const base = { ...TEST_EMPTY_SHIFT_DATA, types: TEST_SHIFT_TYPES, hourlyRate: 30 };

describe("ShiftPrintList (K4)", () => {
  it("wypisuje dni miesiąca z godzinami, odchyleniem i notatką oraz sumę, bez zarobku", () => {
    const days = { "2026-10-05": { type: "d", extraMin: 30, note: "odbiór" }, "2026-10-06": { type: "d" }, "2026-11-02": { type: "d" } };
    render(<ShiftPrintList data={{ ...base, days }} month={new Date(2026, 9, 1)} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Grafik: październik 2026");
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.getByText("06:00–14:30")).toBeInTheDocument();
    expect(screen.getByText("odbiór")).toBeInTheDocument();
    expect(screen.getByText(/^Razem:/)).toHaveTextContent("16 h 30 min");
    expect(screen.queryByText(/zł/)).toBeNull();
  });

  it("pusty miesiąc ma komunikat zamiast tabeli", () => {
    render(<ShiftPrintList data={{ ...base, days: {} }} month={new Date(2026, 9, 1)} />);
    expect(screen.getByText("Brak wpisów w tym miesiącu.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
