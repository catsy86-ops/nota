import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { EntryDayPicker } from "./EntryDayPicker";
import { entryDayPhrase } from "@/lib/entryDay";
import { localDayKey } from "@/lib/dayDone";
import { addDaysToKey } from "@/lib/week";

describe("dzień wpisu w Ćwiczeniach (B2.11)", () => {
  it("Dziś, Wczoraj, Inny dzień z datą; dzisiejsza data wraca do „Dziś”", () => {
    const today = localDayKey();
    const onChange = vi.fn();
    const { rerender } = render(<EntryDayPicker label="Dzień posiłku" value={undefined} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Wczoraj" }));
    expect(onChange).toHaveBeenLastCalledWith(addDaysToKey(today, -1));
    fireEvent.click(screen.getByRole("button", { name: "Inny dzień" }));
    expect(onChange).toHaveBeenLastCalledWith(addDaysToKey(today, -2));
    rerender(<EntryDayPicker label="Dzień posiłku" value={addDaysToKey(today, -2)} onChange={onChange} />);
    const date = screen.getByLabelText("Dzień posiłku: data");
    fireEvent.change(date, { target: { value: addDaysToKey(today, -10) } });
    expect(onChange).toHaveBeenLastCalledWith(addDaysToKey(today, -10));
    fireEvent.change(date, { target: { value: today } });
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it("komunikat po zapisie", () => {
    expect(entryDayPhrase(undefined, "2026-12-17")).toBe("");
    expect(entryDayPhrase("2026-12-16", "2026-12-17")).toBe(" do wczoraj");
    expect(entryDayPhrase("2026-12-05", "2026-12-17")).toBe(" na 5.12");
  });
});
