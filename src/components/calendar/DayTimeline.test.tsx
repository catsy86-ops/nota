import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DayTimeline } from "./DayTimeline";
import type { Occurrence } from "@/lib/reminderOccurrences";

const at = (h: number, m = 0) => new Date(2026, 9, 14, h, m).getTime();
const term = (h: number): Occurrence => ({ noteId: `n${h}`, at: at(h), allDay: false, isSeries: false, isNext: true, repeat: { kind: "none" } }) as Occurrence;

function renderAxis(props: Partial<Parameters<typeof DayTimeline>[0]> = {}) {
  const handlers = { onEdit: vi.fn(), onMoveByDays: vi.fn(), onOpenSeriesSource: vi.fn(), onAddAt: vi.fn() };
  render(<DayTimeline occurrences={[term(9)]} titleOf={() => "Odbiór"} {...handlers} {...props} />);
  return handlers;
}

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("DayTimeline — puste godziny (2.7)", () => {
  it("zwija długi pusty odcinek, a po rozwinięciu stuknięcie w godzinę dodaje termin", () => {
    const { onAddAt } = renderAxis();
    const free = screen.getByRole("button", { name: "10:00–21:00 wolne" });
    expect(free).toHaveAttribute("aria-expanded", "false");
    expect(free).not.toHaveAttribute("tabindex", "-1");
    expect(screen.queryByRole("button", { name: "Dodaj termin o 16:00" })).toBeNull();

    fireEvent.click(free);
    expect(free).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("button", { name: "Dodaj termin o 16:00" }));
    expect(onAddAt).toHaveBeenCalledWith(16);

    fireEvent.click(free);
    expect(screen.queryByRole("button", { name: "Dodaj termin o 16:00" })).toBeNull();
  });

  it("termin obok zwiniętego odcinka dalej przesuwa Shift+strzałka", () => {
    const { onMoveByDays } = renderAxis();
    fireEvent.keyDown(screen.getByRole("button", { name: /^Edytuj termin: 09:00/ }), { key: "ArrowRight", shiftKey: true });
    expect(onMoveByDays).toHaveBeenCalledWith(expect.objectContaining({ noteId: "n9" }), 1);
  });

  it("linia „teraz” stoi na własnej godzinie między zwiniętymi odcinkami", () => {
    vi.useFakeTimers({ now: at(14, 20) });
    Element.prototype.scrollIntoView = vi.fn();
    renderAxis({ showNow: true });
    expect(screen.getByText("14:20")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "10:00–14:00 wolne" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "15:00–21:00 wolne" })).toBeInTheDocument();
  });
});
