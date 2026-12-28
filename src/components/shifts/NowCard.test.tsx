import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { EMPTY_SHIFT_DATA } from "@/lib/shifts/model";
import { NowCard } from "./NowCard";

const work = { id: "d", name: "Dniówka", short: "D", color: "#14b8a6", start: "07:00", end: "15:00", breakMin: 0, kind: "work" as const };

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 9, 14, 15, 20)); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("po końcu zmiany przycisk zostaje, także gdy jutro jest następna", () => {
  render(<NowCard data={{ ...EMPTY_SHIFT_DATA, types: [work], days: { "2026-10-14": { type: "d" }, "2026-10-15": { type: "d" } } }} />);
  expect(screen.getByRole("button", { name: "Koniec zmiany teraz" })).toBeTruthy();
  expect(screen.getByText(/jutro o 07:00/)).toBeTruthy();
});
