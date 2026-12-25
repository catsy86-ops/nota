import { beforeAll, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { format } from "date-fns";
import { DEFAULT_SHIFT_TYPES, createSchedule, saveShiftType, setActiveSchedule, shiftStore, shiftsReady } from "@/lib/shifts";
import { MAIN_SCHEDULE_ID } from "@/lib/shifts/yShifts";
import { ShiftsView } from "./ShiftsView";

beforeAll(async () => {
  // jsdom nie przewija; pasek pędzli dosuwa wybrany pędzel w widok.
  Element.prototype.scrollIntoView = () => {};
  await shiftsReady();
});

const brush = (name: RegExp) => within(screen.getByRole("radiogroup", { name: "Zmiana do naniesienia" })).getByRole("radio", { name });
/** Dzisiejszy dzień w siatce miesiąca. */
const today = () => within(screen.getByRole("grid")).getAllByRole("button").find((b) => b.getAttribute("aria-current") === "date")!;

describe("przełączenie grafiku przy wybranym własnym rodzaju zmiany", () => {
  it("drugi grafik bez tego rodzaju działa w podglądzie i nie dostaje nieistniejącej zmiany", () => {
    const key = format(new Date(), "yyyy-MM-dd");
    saveShiftType({ ...DEFAULT_SHIFT_TYPES[0], id: "wlasna", name: "Dyżur nocny", short: "X" });
    const second = createSchedule("Dorobek")!;
    render(<ShiftsView />);
    fireEvent.click(brush(/Dyżur nocny/));
    expect(brush(/Dyżur nocny/)).toHaveAttribute("aria-checked", "true");

    act(() => setActiveSchedule(second.id));
    expect(brush(/Szczegóły/)).toHaveAttribute("aria-checked", "true");
    fireEvent.click(today());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(shiftStore.get().days).toEqual({});
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    // Powrót: wybrany pędzel nadal czeka w swoim grafiku i maluje.
    act(() => setActiveSchedule(MAIN_SCHEDULE_ID));
    expect(brush(/Dyżur nocny/)).toHaveAttribute("aria-checked", "true");
    fireEvent.click(today());
    expect(shiftStore.get().days[key]?.type).toBe("wlasna");
  });
});
