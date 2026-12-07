import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { USAGE_KEY } from "@/lib/study/usage";
import { StudyUsageStats } from "./StudyUsageStats";

// W0.3 planu „Praca w pracy”: raport liczników z nazwami dla ludzi i listą funkcji, których jeszcze nie użyto.
describe("StudyUsageStats", () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => cleanup());

  it("pokazuje użyte z nazwą, nieużyte osobno i zeruje licznik", () => {
    localStorage.setItem(USAGE_KEY, JSON.stringify({ "jak-ostatnio": { n: 3, last: Date.now() } }));
    render(<StudyUsageStats />);
    expect(screen.getByTestId("usage-rows").textContent).toContain("Materiał „Jak ostatnio”");
    expect(screen.getByTestId("usage-unused").textContent).toContain("Zdjęcie z ekranu Budowa");
    expect(screen.getByTestId("usage-unused").textContent).not.toContain("Jak ostatnio");
    fireEvent.click(screen.getByRole("button", { name: "Wyzeruj licznik" }));
    expect(screen.getByText("Jeszcze nic nie zliczono.")).toBeTruthy();
    expect(localStorage.getItem(USAGE_KEY)).toBeNull();
  });
});
