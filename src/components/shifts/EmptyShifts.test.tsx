import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import type { DayEntry } from "@/lib/shifts";
import { EmptyShifts } from "./EmptyShifts";

afterEach(cleanup);

const day = (type: string): DayEntry => ({ type }) as DayEntry;
const view = (props: Partial<ComponentProps<typeof EmptyShifts>> = {}) => (
  <EmptyShifts days={{}} isWeek={false} weekStart="2026-12-21" monthKey="2026-12" hasTemplates={false}
    onPattern={vi.fn()} onTemplate={vi.fn()} onCopyPreviousMonth={vi.fn()} {...props} />
);

describe("EmptyShifts: jeden główny przycisk pustego Grafiku (2.5)", () => {
  it("telefon bez wpisów: bez własnego przycisku, zdanie kieruje do „Cykl” w palecie", () => {
    render(view({ patternInPalette: true }));
    expect(screen.getByRole("region", { name: "Pusty miesiąc" })).toBeTruthy();
    expect(screen.getByText(/przyciskiem „Cykl”/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("telefon bez wpisów, ale z szablonem: „Szablon tygodnia” zostaje", () => {
    const onTemplate = vi.fn();
    render(view({ patternInPalette: true, hasTemplates: true, onTemplate }));
    fireEvent.click(screen.getByRole("button", { name: "Szablon tygodnia" }));
    expect(onTemplate).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Nałóż cykl" })).toBeNull();
  });

  it("komputer: „Nałóż cykl” w pustym stanie, jak dotąd", () => {
    const onPattern = vi.fn();
    render(view({ onPattern }));
    fireEvent.click(screen.getByRole("button", { name: "Nałóż cykl" }));
    expect(onPattern).toHaveBeenCalledOnce();
    expect(screen.queryByText(/przyciskiem „Cykl”/)).toBeNull();
  });

  it("pusty miesiąc w używanym Grafiku: „Przedłuż cykl” i kopia poprzedniego miesiąca; z wpisem nic nie rysuje", () => {
    const { unmount } = render(view({ days: { "2026-11-24": day("d") } }));
    expect(screen.getByRole("button", { name: "Przedłuż cykl" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Skopiuj poprzedni miesiąc" })).toBeTruthy();
    unmount();
    render(view({ days: { "2026-12-24": day("d") } }));
    expect(screen.queryByRole("region")).toBeNull();
  });
});
