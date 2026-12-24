import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SYMBOL_TYPES } from "@/lib/plans/model";
import { SYMBOL_META } from "@/lib/plans/systems";
import { Swatches } from "@/components/settings/FrameLookPicker";
import { RestControl } from "@/components/cwiczenia/RestTimer";
import { MarkSection } from "@/components/plans/MarksPanel";
import { SymbolPlaceSection } from "@/components/plans/SymbolPanel";

const noop = () => {};

/** Strzałka z wybranej pozycji przenosi fokus na sąsiednią; Enter (klik) ją wybiera. */
async function arrowThenPick(group: HTMLElement) {
  const radios = within(group).getAllByRole("radio");
  const at = radios.findIndex((r) => r.getAttribute("aria-checked") === "true");
  expect(at).toBeGreaterThanOrEqual(0);
  const next = radios[(at + 1) % radios.length];
  await act(async () => radios[at].focus());
  fireEvent.keyDown(radios[at], { key: "ArrowRight" });
  await waitFor(() => expect(next).toHaveFocus());
  fireEvent.click(next);
  return next;
}

describe("dawne własne grupy radio na ToggleGroup (4.9)", () => {
  it("rodzaj symbolu: strzałka i wybór, ponowne kliknięcie nie odznacza", async () => {
    const onType = vi.fn();
    render(<SymbolPlaceSection type={SYMBOL_TYPES[0]} onType={onType} system={undefined} onSystem={noop} />);
    await arrowThenPick(screen.getByRole("radiogroup", { name: "Rodzaj symbolu" }));
    expect(onType).toHaveBeenLastCalledWith(SYMBOL_TYPES[1]);
    onType.mockClear();
    fireEvent.click(screen.getByRole("radio", { name: SYMBOL_META[SYMBOL_TYPES[0]].label }));
    expect(onType).not.toHaveBeenCalled();
  });

  it("kolor znacznika: strzałka i wybór", async () => {
    const onColor = vi.fn();
    render(<MarkSection kind="pin" onKind={noop} color="danger" onColor={onColor} pendingPoints={0} text="" onText={noop} onSaveText={noop} onCancel={noop} />);
    await arrowThenPick(screen.getByRole("radiogroup", { name: "Kolor znacznika" }));
    expect(onColor).toHaveBeenCalledTimes(1);
  });

  it("próbki koloru ramek i poświaty: strzałka i wybór", async () => {
    const onPick = vi.fn();
    render(<Swatches label="Kolor krawędzi" options={[["a", "Motyw"], ["b", "Błękit"]]} value="a" onPick={onPick} swatchOf={() => "red"} />);
    await arrowThenPick(screen.getByRole("radiogroup", { name: "Kolor krawędzi" }));
    expect(onPick).toHaveBeenLastCalledWith("b");
  });

  it("czas przerwy: wartość wraca jako liczba i zostaje zaznaczona", async () => {
    render(<RestControl />);
    const next = await arrowThenPick(screen.getByRole("radiogroup", { name: "Czas przerwy" }));
    expect(next).toHaveAttribute("aria-checked", "true");
  });
});
