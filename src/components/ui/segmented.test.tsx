import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Segmented } from "@/components/ui/segmented";

// WS-2: przełącznik używany w kilku działach — jeden błąd psuje wszystkie.
const OPTIONS = [
  { value: "a", label: "Rano" },
  { value: "b", label: "Południe" },
  { value: "c", label: "Wieczór" },
] as const;

function setup(props: { value?: "a" | "b" | "c"; disabled?: boolean } = {}) {
  const onChange = vi.fn();
  render(<Segmented label="Pora dnia" options={[...OPTIONS]} value={props.value ?? "a"} onChange={onChange} disabled={props.disabled} />);
  return { onChange, items: OPTIONS.map((o) => screen.getByRole("radio", { name: o.label })) };
}

describe("Segmented", () => {
  it("to grupa radiowa z nazwą i jedną zaznaczoną pozycją", () => {
    const { items } = setup({ value: "b" });
    expect(screen.getByRole("radiogroup", { name: "Pora dnia" })).toBeTruthy();
    expect(items.map((i) => i.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
  });

  it("kliknięcie innej pozycji oddaje jej wartość", () => {
    const { onChange, items } = setup();
    fireEvent.click(items[2]);
    expect(onChange).toHaveBeenCalledWith("c");
  });

  it("kliknięcie wybranej pozycji jej nie odznacza (nie oddaje pustej wartości)", () => {
    const { onChange, items } = setup();
    fireEvent.click(items[0]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("bez wybranej pozycji każda oddaje swoją wartość, także ta ostatnio używana", () => {
    const onChange = vi.fn();
    render(<Segmented label="Pora dnia" options={[...OPTIONS]} value={null} onChange={onChange} />);
    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Rano" }));
    expect(onChange).toHaveBeenCalledWith("a");
  });

  it("jeden przystanek Tab: wejście do grupy trafia w wybraną pozycję", async () => {
    const { items } = setup({ value: "b" });
    expect(screen.getByRole("radiogroup").tabIndex).toBe(0);
    await act(async () => screen.getByRole("radiogroup").focus());
    expect(document.activeElement).toBe(items[1]);
    expect(items.map((i) => i.tabIndex)).toEqual([-1, 0, -1]);
  });

  it("strzałki przenoszą fokus w kółko, a Enter wybiera", async () => {
    const { onChange, items } = setup({ value: "c" });
    await act(async () => items[2].focus());
    // Radix przenosi fokus w następnym takcie (setTimeout).
    fireEvent.keyDown(items[2], { key: "ArrowRight" });
    await waitFor(() => expect(document.activeElement).toBe(items[0]));
    fireEvent.keyDown(items[0], { key: "ArrowLeft" });
    await waitFor(() => expect(document.activeElement).toBe(items[2]));
    fireEvent.keyDown(items[2], { key: "ArrowLeft" });
    await waitFor(() => expect(document.activeElement).toBe(items[1]));
    fireEvent.click(items[1]); // Enter na przycisku = kliknięcie
    expect(onChange).toHaveBeenCalledWith("b");
  });

  it("wyłączony nie przyjmuje wyboru", () => {
    const { onChange, items } = setup({ disabled: true });
    for (const i of items) expect(i).toBeDisabled();
    fireEvent.click(items[1]);
    expect(onChange).not.toHaveBeenCalled();
  });
});
