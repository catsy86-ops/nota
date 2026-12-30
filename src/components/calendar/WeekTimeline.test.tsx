import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WeekTimeline } from "./WeekTimeline";
import type { Occurrence } from "@/lib/reminderOccurrences";

const term = (id: string, h: number, over: Partial<Occurrence> = {}): Occurrence =>
  ({ noteId: id, at: new Date(2026, 9, 14, h).getTime(), index: 0, allDay: false, isSeries: false, isNext: true, repeat: { kind: "none" }, ...over });

function renderWeek(occurrences: Occurrence[]) {
  const fns = { onEdit: vi.fn(), onOpenSeriesSource: vi.fn(), onMoveToMinute: vi.fn(), onAddAt: vi.fn(), onShift: vi.fn(), onSelectDay: vi.fn() };
  render(<WeekTimeline from={new Date(2026, 9, 12)} dayCount={7} byDay={new Map([["2026-10-14", occurrences]])} titleOf={(id) => id} shiftOf={() => undefined} {...fns} />);
  return fns;
}

afterEach(cleanup);

describe("WeekTimeline — czas trwania", () => {
  it("wysokość bloku to czas trwania (44 px na godzinę); bez niego chip jak dotąd", () => {
    renderWeek([term("a", 8), term("b", 10, { duration: 90 })]);
    expect(screen.getByRole("button", { name: "Edytuj termin: a, 08:00" })).toHaveStyle({ height: "26px" });
    const b = screen.getByRole("button", { name: "Edytuj termin: b, 10:00–11:30" });
    expect(b).toHaveStyle({ height: "66px", top: "132px" });
    expect(b.style.width).toBe("");
    expect(b).toHaveTextContent("10:00–11:30");
  });

  it("nachodzące terminy stoją obok siebie", () => {
    renderWeek([term("b", 10, { duration: 90 }), term("c", 11)]);
    const [b, c] = [/^Edytuj termin: b/, /^Edytuj termin: c/].map((name) => screen.getByRole("button", { name }));
    expect(b.style.left).not.toBe(c.style.left);
    // Połowa kolumny każdy (jsdom zapisuje `/ 2` jako `0.5 *`).
    expect(b.style.width).toMatch(/0\.5 \*|\/ 2/);
  });
});

describe("WeekTimeline — pasek „cały dzień”", () => {
  it("przy wielu terminach zwija się do „+3” i rozwija", () => {
    renderWeek(["a", "b", "c", "d", "e"].map((id) => term(id, 9, { allDay: true })));
    expect(screen.getAllByRole("button", { name: /cały dzień, 14 października/ })).toHaveLength(2);
    const more = screen.getByRole("button", { name: "+3, pokaż pozostałe terminy całodniowe" });
    fireEvent.click(more);
    expect(screen.getAllByRole("button", { name: /cały dzień, 14 października/ })).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Zwiń terminy całodniowe" }));
    expect(screen.getAllByRole("button", { name: /cały dzień, 14 października/ })).toHaveLength(2);
  });

  it("prognoza serii całodniowej prowadzi do zapisanego terminu zamiast do edycji", () => {
    const { onEdit, onOpenSeriesSource } = renderWeek([term("a", 9, { allDay: true, isSeries: true, isNext: false, repeat: { kind: "daily" } })]);
    fireEvent.click(screen.getByRole("button", { name: /^Prognoza serii: a/ }));
    expect(onOpenSeriesSource).toHaveBeenCalledOnce();
    expect(onEdit).not.toHaveBeenCalled();
  });
});
