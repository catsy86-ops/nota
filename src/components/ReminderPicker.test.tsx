import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReminderPicker } from "./ReminderPicker";
import { loadReminderPanel, readyReminderPanel } from "./reminderPanelLoader";

/** Treść okna terminu jest leniwa: pierwsze kliknięcie i fokus nie mogą się zgubić, gdy paczka jeszcze się pobiera. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

let root: Root;
let host: HTMLElement;
const onSet = vi.fn();
const panel = () => document.querySelector<HTMLElement>('[role="dialog"]');
const button = (name: string) => [...(panel()?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.trim() === name);
const render = (reminder: number | null) => act(async () => { root.render(<ReminderPicker reminder={reminder} onSet={onSet} />); });
const openIt = () => act(async () => {
  const b = host.querySelector("button")!;
  b.focus();
  b.click();
});

beforeEach(() => {
  localStorage.clear();
  onSet.mockClear();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

describe("ReminderPicker: leniwa treść okna", () => {
  it("pierwsze kliknięcie otwiera okno, a po doczytaniu fokus staje na pierwszym terminie", async () => {
    expect(readyReminderPanel()).toBeNull();
    await render(null);
    await openIt();
    expect(panel()).not.toBeNull();
    await act(async () => { await loadReminderPanel(); });
    await vi.waitFor(() => expect(button("Zapisz")).toBeTruthy());
    const first = panel()!.querySelector('[aria-label="Szybkie terminy"] button');
    expect(document.activeElement).toBe(first);
  });

  it("z gotową paczką treść jest od razu, zapis zamyka okno, a ponowne otwarcie bierze bieżący termin", async () => {
    await loadReminderPanel();
    await render(null);
    await openIt();
    expect(button("Zapisz")!.disabled).toBe(true);
    await act(async () => button("Jutro")!.click());
    await act(async () => button("Zapisz")!.click());
    expect(onSet).toHaveBeenCalledTimes(1);
    expect(panel()).toBeNull();

    await render(new Date(2031, 4, 6, 7, 35).getTime());
    await openIt();
    expect(panel()!.querySelector<HTMLInputElement>('input[type="time"]')!.value).toBe("07:35");
  });
});
