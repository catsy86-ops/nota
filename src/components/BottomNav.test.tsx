import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { hiddenViewsStore } from "@/lib/hiddenViews";
import { setBottomSlot } from "@/lib/bottomSlot";
import type { View } from "@/lib/types/view";
import { BottomNav } from "./BottomNav";

// Ukryty dział nie stoi na pasku, a Terminy zdjęte z paska mają kafel w „Więcej”.
const onGo = vi.fn();
const show = (view: View = "notes") => render(<BottomNav view={view} onGo={onGo} onNew={vi.fn()} onOpenSettings={vi.fn()} />);
const bar = () => within(document.querySelector<HTMLElement>("[data-shell-nav]")!);
const barNames = () => bar().getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim());
const openMore = async () => {
  fireEvent.click(bar().getByRole("button", { name: /^Więcej/ }));
  return within(await screen.findByRole("dialog"));
};

beforeEach(() => { act(() => { hiddenViewsStore.set([]); setBottomSlot("reminders"); }); });
afterEach(() => { cleanup(); onGo.mockClear(); });

describe("dolny pasek i ukryte działy", () => {
  it("domyślnie Terminy na pasku, bez drugiego kafla w „Więcej”", async () => {
    show();
    expect(barNames()).toEqual(["Notatki", "Dziś", "Nowa notatka", "Terminy", "Więcej"]);
    expect((await openMore()).queryByRole("button", { name: "Terminy" })).toBeNull();
  });

  it("ukryte Terminy: na pasku pierwszy widoczny dział, w „Więcej” też ich nie ma", async () => {
    hiddenViewsStore.set(["reminders", "shifts"]);
    show();
    expect(barNames()).toEqual(["Notatki", "Dziś", "Nowa notatka", "Praca", "Więcej"]);
    expect((await openMore()).queryByRole("button", { name: "Terminy" })).toBeNull();
  });

  it("wszystkie działy tej pozycji ukryte: „+” zostaje, prawa pozycja znika", () => {
    hiddenViewsStore.set(["reminders", "shifts", "study", "calendar", "inbox"]);
    show();
    expect(barNames()).toEqual(["Notatki", "Dziś", "Nowa notatka", "Więcej"]);
  });

  it("inny dział na pasku: kafel „Terminy” w „Więcej” prowadzi do Terminów", async () => {
    setBottomSlot("study");
    show();
    fireEvent.click((await openMore()).getByRole("button", { name: "Terminy" }));
    expect(onGo).toHaveBeenCalledWith("reminders");
  });

  it("Terminy otwarte spoza paska: „Więcej” mówi, gdzie jesteś", () => {
    setBottomSlot("study");
    show("reminders");
    expect(bar().getByRole("button", { name: "Więcej: Terminy" })).toBeTruthy();
  });
});
