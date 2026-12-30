import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const { setWeight, setMeasure } = vi.hoisted(() => ({
  setWeight: vi.fn((_day: string, _kg: number) => true),
  setMeasure: vi.fn((_day: string, _part: string, _cm: number) => true),
}));
vi.mock("@/lib/weight/store", async (orig) => ({ ...(await orig<object>()), useWeights: () => [], setWeight, useMeasures: () => [], setMeasure }));

import { MeasuresSection } from "./MeasuresSection";
import { WeightSection } from "./WeightSection";

/** Aplikacja otwarta wieczorem i zostawiona w tle; rano telefon wraca do tego samego ekranu. */
const nextMorning = () => act(() => {
  vi.setSystemTime(new Date(2026, 9, 15, 6, 30));
  document.dispatchEvent(new Event("visibilitychange"));
});

describe("Masa ciała i obwody: dzień zapisu", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 14, 21, 0));
    setWeight.mockClear();
    setMeasure.mockClear();
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("po nocy w tle ważenie trafia do dzisiejszego dnia, nie nadpisuje wczorajszego", () => {
    render(<WeightSection />);
    nextMorning();
    expect((screen.getByLabelText("Dzień") as HTMLInputElement).value).toBe("2026-10-15");
    fireEvent.change(screen.getByLabelText("Masa w kilogramach"), { target: { value: "82,5" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz ważenie" }));
    expect(setWeight).toHaveBeenCalledWith("2026-10-15", 82.5);
  });

  it("dzień wybrany ręcznie zostaje", () => {
    render(<WeightSection />);
    fireEvent.change(screen.getByLabelText("Dzień"), { target: { value: "2026-10-10" } });
    nextMorning();
    expect((screen.getByLabelText("Dzień") as HTMLInputElement).value).toBe("2026-10-10");
  });

  it("O8: po zapisie obwodu na dawny dzień następny idzie na dziś", () => {
    render(<MeasuresSection />);
    fireEvent.change(screen.getByLabelText("Dzień"), { target: { value: "2026-10-10" } });
    fireEvent.change(screen.getByPlaceholderText("np. 88,5"), { target: { value: "90" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz pomiar" }));
    expect(setMeasure).toHaveBeenCalledWith("2026-10-10", "pas", 90);
    expect((screen.getByLabelText("Dzień") as HTMLInputElement).value).toBe("2026-10-14");
  });

  it("obwody: dzień też idzie za zegarem", () => {
    render(<MeasuresSection />);
    nextMorning();
    expect((screen.getByLabelText("Dzień") as HTMLInputElement).value).toBe("2026-10-15");
  });
});
