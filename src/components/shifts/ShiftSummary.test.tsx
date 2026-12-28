import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { monthSummary, setPaidGross, shiftStore } from "@/lib/shifts";
import { ShiftSummary } from "./ShiftSummary";

const MONTH = "2026-10";
const paid = () => shiftStore.get().paidGross?.[MONTH];

function show() {
  const data = shiftStore.get();
  render(
    <ShiftSummary summary={monthSummary(data, 2026, 9)} sundays={[]} yearOvertime={null} hourlyRate={0} nightRate={0}
      workSystem={data.workSystem} settlementMonths={data.settlementMonths} fte={data.fte}
      monthLabel="październik 2026" monthKey={MONTH} onOpenSettings={() => {}} />,
  );
  return screen.getByLabelText("Wypłacono brutto (zł)") as HTMLInputElement;
}

function enter(input: HTMLInputElement, value: string) {
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

describe("pasek wypłaty w podsumowaniu miesiąca (B5)", () => {
  beforeEach(() => setPaidGross(MONTH, 0));

  it.each([["6 740,00", 6740], ["6\u00a0740,55", 6740.55], ["6740", 6740]])("„%s” zapisuje się po wyjściu z pola", (text, amount) => {
    const input = show();
    enter(input, text);
    expect(paid()).toBe(amount);
    expect(input.value).toBe(String(amount).replace(".", ","));
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("wypłata porównuje się z „Razem brutto”, czyli razem z urlopem i L4", () => {
    setPaidGross(MONTH, 800);
    const data = shiftStore.get();
    const summary = { ...monthSummary(data, 2026, 9), earnings: 500 };
    const estimate = { leave: { days: 1, amount: 300 }, sick: { days: 0, amount: 0 } } as unknown as NonNullable<Parameters<typeof ShiftSummary>[0]["estimate"]>;
    render(
      <ShiftSummary summary={summary} sundays={[]} yearOvertime={null} hourlyRate={50} nightRate={0} estimate={estimate}
        workSystem={data.workSystem} settlementMonths={data.settlementMonths} fte={data.fte}
        monthLabel="październik 2026" monthKey={MONTH} onOpenSettings={() => {}} />,
    );
    expect(screen.getByRole("region", { name: "Pasek wypłaty" })).toHaveTextContent("Zgadza się z szacunkiem");
  });

  it("Enter też zapisuje", () => {
    const input = show();
    fireEvent.change(input, { target: { value: "6 740,00" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(paid()).toBe(6740);
  });

  it("nieczytelna kwota pokazuje błąd przy polu, zostawia tekst i poprzednią kwotę", () => {
    setPaidGross(MONTH, 5000);
    const input = show();
    enter(input, "około 6 tys.");
    const alert = within(screen.getByRole("region", { name: "Pasek wypłaty" })).getByRole("alert");
    expect(alert).toHaveTextContent("Wpisz kwotę w złotych, np. 6740,00.");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", alert.id);
    expect(input.value).toBe("około 6 tys.");
    expect(paid()).toBe(5000);

    enter(input, "6 740,00");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(paid()).toBe(6740);
  });

  it("puste pole kasuje kwotę", () => {
    setPaidGross(MONTH, 5000);
    const input = show();
    expect(input.value).toBe("5000");
    enter(input, "");
    expect(paid()).toBeUndefined();
  });
});
