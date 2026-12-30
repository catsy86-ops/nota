import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TOUR_SEEN_KEY } from "@/lib/guides";
import { SIGNALS } from "@/lib/storage/names";
import { OnboardingTour } from "./OnboardingTour";
import { hiddenViewsStore } from "@/lib/hiddenViews";
import { DEFAULT_TRADE_PREFS, tradePrefsStore } from "@/lib/study/tradePrefs";

const openSettingsTab = vi.hoisted(() => vi.fn());
vi.mock("@/lib/settingsDeepLink", () => ({ openSettingsTab }));

const open = () => {
  render(<OnboardingTour />);
  act(() => { window.dispatchEvent(new Event(SIGNALS.tour)); });
};

describe("samouczek: przeniesienie danych do aplikacji Android (PW2)", () => {
  beforeEach(() => { openSettingsTab.mockClear(); });
  afterEach(() => { delete (window as { Capacitor?: unknown }).Capacitor; localStorage.removeItem(TOUR_SEEN_KEY); });

  it("w przeglądarce pierwsza karta nie wspomina o przenoszeniu", () => {
    open();
    expect(screen.getByTestId("onboarding-tour")).toBeInTheDocument();
    expect(screen.queryByTestId("tour-move-in")).toBeNull();
  });

  it.each([["Zeskanuj kod QR", "sync"], ["Wczytaj plik kopii", "backup"]])("w aplikacji „%s” zamyka samouczek i otwiera właściwe ustawienia", (name, tab) => {
    (window as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    open();
    fireEvent.click(screen.getByRole("button", { name }));
    expect(openSettingsTab).toHaveBeenCalledWith(tab);
    expect(screen.queryByTestId("onboarding-tour")).toBeNull();
    expect(localStorage.getItem(TOUR_SEEN_KEY)).toBe("1");
  });
});

describe("samouczek: do czego użyjesz NOTEK (4.1)", () => {
  afterEach(() => { hiddenViewsStore.set([]); tradePrefsStore.set(DEFAULT_TRADE_PREFS); });

  it("wybór działa od razu, a branża pokazuje się tylko przy Pracy", () => {
    open();
    expect(screen.getByRole("radio", { name: /^Wszystko/ })).toBeChecked();
    expect(screen.queryByTestId("tour-trade")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /^Praca na budowie/ }));
    expect(hiddenViewsStore.get()).toEqual(["debts", "cwiczenia"]);
    fireEvent.click(screen.getByRole("radio", { name: "Elektryk" }));
    expect(tradePrefsStore.get()).toEqual({ on: ["elektryk"], def: "elektryk" });
    fireEvent.click(screen.getByRole("radio", { name: "Obie" }));
    expect(tradePrefsStore.get()).toEqual({ on: ["hydraulik", "elektryk"], def: "elektryk" });
  });

  it.each([["Otwórz Pracę", 1], ["Pomiń", 0]])("pierwsze uruchomienie z odpowiedzią „Praca”: „%s” otwiera Pracę %i raz", (button, times) => {
    localStorage.removeItem(TOUR_SEEN_KEY);
    vi.useFakeTimers();
    try {
      const onOpenWork = vi.fn();
      render(<OnboardingTour onOpenWork={onOpenWork} />);
      act(() => { vi.advanceTimersByTime(800); });
      fireEvent.click(screen.getByRole("radio", { name: /^Praca na budowie/ }));
      if (times) fireEvent.click(screen.getByRole("button", { name: "Dalej" }));
      fireEvent.click(screen.getByRole("button", { name: button }));
      expect(onOpenWork).toHaveBeenCalledTimes(times);
    } finally { vi.useRealTimers(); localStorage.removeItem(TOUR_SEEN_KEY); }
  });

  it("„Pomiń” zostawia wszystkie działy; własny układ działów nie zaznacza żadnej odpowiedzi", () => {
    hiddenViewsStore.set(["debts"]);
    open();
    for (const r of screen.getAllByRole("radio")) expect(r).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Pomiń" }));
    expect(hiddenViewsStore.get()).toEqual(["debts"]);
  });
});
