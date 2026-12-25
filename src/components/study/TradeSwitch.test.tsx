import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const toastMock = vi.hoisted(() => Object.assign(vi.fn(() => "t"), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));

import { resetCardSectionsForTests, startSection, visibleSections } from "@/lib/study/cardSection";
import type { SiteInfo } from "@/lib/study/sites";
import { DEFAULT_TRADE_PREFS, tradePrefsStore } from "@/lib/study/tradePrefs";
import { yjsStore } from "@/lib/yjsStore";
import { TradeSwitch } from "./TradeSwitch";

const site = (id: string, name: string, trade?: string) => ({ id, name, address: "", investor: "", created: 1, ...(trade ? { trade } : {}) }) as unknown as SiteInfo;
const sites = [site("a", "Lipowa 5"), site("b", "Długa 1"), site("c", "Klonowa 3", "elektryk")];

beforeEach(async () => {
  localStorage.clear();
  await yjsStore.resetForTests();
  tradePrefsStore.set(DEFAULT_TRADE_PREFS);
  resetCardSectionsForTests();
});
afterEach(() => cleanup());

function openMenu(current?: SiteInfo, onOpenCard = vi.fn()) {
  render(<TradeSwitch trade="hydraulik" sites={current ? sites : sites.slice(2)} current={current} onOpenCard={onOpenCard} />);
  fireEvent.keyDown(screen.getByRole("button", { name: "Branża: Hydraulik" }), { key: "Enter" });
  return { menu: within(screen.getByTestId("trade-menu")), onOpenCard };
}

describe("przełącznik branży obok tytułu", () => {
  it("menu zaznacza bieżącą branżę, liczy budowy, a branżę bez budów opisuje", () => {
    const { menu } = openMenu(sites[0]);
    const plumber = menu.getByRole("menuitemradio", { name: /Hydraulik/ });
    expect(plumber.getAttribute("aria-checked")).toBe("true");
    expect(plumber.textContent).toContain("2 budowy");
    expect(menu.getByRole("menuitemradio", { name: /Elektryk/ }).textContent).toContain("1 budowa");
  });

  it("wybór wyłączonej branży ją włącza i ustawia jako bieżącą, a wybór tej samej nic nie zmienia", () => {
    const { menu } = openMenu(sites[0]);
    fireEvent.click(menu.getByRole("menuitemradio", { name: /Hydraulik/ }));
    expect(tradePrefsStore.get()).toEqual(DEFAULT_TRADE_PREFS);
    fireEvent.keyDown(screen.getByRole("button", { name: "Branża: Hydraulik" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Elektryk/ }));
    expect(tradePrefsStore.get()).toEqual({ on: ["hydraulik", "elektryk"], def: "elektryk" });
  });

  it("„Zmień branżę budowy” otwiera kartę tej budowy na Papierach; bez budowy na ekranie pozycji nie ma", () => {
    const { menu, onOpenCard } = openMenu(sites[0]);
    fireEvent.click(menu.getByRole("menuitem", { name: "Zmień branżę budowy „Lipowa 5”" }));
    expect(onOpenCard).toHaveBeenCalledWith("a");
    expect(startSection("a", visibleSections(false))).toBe("papiery");
    cleanup();
    expect(openMenu(undefined).menu.queryByRole("menuitem", { name: /Zmień branżę/ })).toBeNull();
  });
});
