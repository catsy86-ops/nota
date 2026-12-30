import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const toastMock = vi.hoisted(() => Object.assign(vi.fn(() => "t"), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/lib/study/data", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/study/data")>(), useStudyReady: () => true }));

import { resetStudyForTests } from "@/lib/study/data";
import { setSiteArrival } from "@/lib/study/siteArrivalPrefs";
import { getStudy, saveSiteCard, setSite, setSiteGeo, siteDirectoryOf } from "@/lib/study/store";
import { DEFAULT_TRADE_PREFS, tradePrefsStore } from "@/lib/study/tradePrefs";
import { yjsStore } from "@/lib/yjsStore";
import SiteArrivalPrompt from "./SiteArrivalPrompt";
import { StartDaySheet } from "./StartDaySheet";

// Oba wejścia na budowę poza oknem „Przed wejściem”: „Zacznij dzień” i dymek „Jesteś przy budowie”.

const HERE = { lat: 52.22977, lng: 21.01178, acc: 12 };

beforeEach(async () => {
  localStorage.clear();
  toastMock.mockClear();
  await yjsStore.resetForTests();
  resetStudyForTests();
  tradePrefsStore.set({ ...DEFAULT_TRADE_PREFS, on: ["hydraulik", "elektryk"], def: "hydraulik" });
  saveSiteCard("wczoraj", { name: "Polna 2", address: "", investor: "", trade: "hydraulik" });
  saveSiteCard("dzis", { name: "Lipowa 5", address: "", investor: "", trade: "elektryk" });
  setSite("Polna 2");
});
afterEach(() => {
  cleanup();
  setSiteArrival(false);
  Reflect.deleteProperty(navigator, "geolocation");
});

describe("„Wchodzę” ustawia bieżącą budowę", () => {
  it("„Zacznij dzień”: następny wpis idzie na wybraną budowę, a branża za nią", () => {
    const onOpenChange = vi.fn();
    render(<StartDaySheet open onOpenChange={onOpenChange} sites={siteDirectoryOf(getStudy())} onOpenCard={vi.fn()} onNewSite={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Lipowa 5/ }));
    expect(getStudy().site).toBe("Polna 2");
    fireEvent.click(screen.getByTestId("start-day-enter"));
    expect(getStudy().site).toBe("Lipowa 5");
    expect(tradePrefsStore.get().def).toBe("elektryk");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("dymek „Jesteś przy budowie”: budowa zmienia się dopiero po „Wchodzę”", () => {
    setSiteGeo("dzis", HERE);
    setSiteArrival(true);
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: HERE.lat, longitude: HERE.lng, accuracy: HERE.acc } }) },
    });
    render(<SiteArrivalPrompt />);
    const [message, opts] = toastMock.mock.calls[0] as unknown as [string, { action: { onClick: () => void } }];
    expect(message).toContain("Lipowa 5");
    expect(getStudy().site).toBe("Polna 2");
    opts.action.onClick();
    expect(getStudy().site).toBe("Lipowa 5");
  });
});
