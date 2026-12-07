import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { resetHintSlot } from "@/lib/guides";
import { OnceHint } from "./OnceHint";

// W2.2 planu „Praca w pracy”: najwyżej jedna jednorazowa podpowiedź naraz.
describe("OnceHint", () => {
  beforeEach(() => { localStorage.clear(); resetHintSlot(); });
  afterEach(() => cleanup());

  const two = () => (
    <>
      <OnceHint id="end-day-hint" label="A" title="Pierwsza" testId="a">tekst</OnceHint>
      <OnceHint id="journal-hold-hint" label="B" title="Druga" testId="b">tekst</OnceHint>
    </>
  );

  it("z dwóch podpowiedzi na ekranie pokazuje tylko pierwszą", () => {
    render(two());
    expect(screen.getByTestId("a")).toBeTruthy();
    expect(screen.queryByTestId("b")).toBeNull();
  });

  it("druga czeka do kolejnego wejścia, nie wskakuje od razu po zamknięciu pierwszej", () => {
    const { unmount } = render(two());
    fireEvent.click(screen.getByRole("button", { name: "Zamknij podpowiedź" }));
    expect(screen.queryByTestId("a")).toBeNull();
    expect(screen.queryByTestId("b")).toBeNull();
    unmount();
    render(two());
    expect(screen.queryByTestId("a")).toBeNull();
    expect(screen.getByTestId("b")).toBeTruthy();
  });

  it("zejście z ekranu zwalnia miejsce bez oznaczania podpowiedzi jako przeczytanej", () => {
    const first = render(<OnceHint id="end-day-hint" label="A" title="Pierwsza" testId="a">tekst</OnceHint>);
    first.unmount();
    render(two());
    expect(screen.getByTestId("a")).toBeTruthy();
    expect(screen.queryByTestId("b")).toBeNull();
  });

  it("podpowiedź w oknie (karta budowy) wypiera tę z ekranu pod spodem; wyparta czeka do kolejnego wejścia", () => {
    const screenHint = <OnceHint id="end-day-hint" label="A" title="Pierwsza" testId="a">tekst</OnceHint>;
    const { rerender } = render(screenHint);
    expect(screen.getByTestId("a")).toBeTruthy();
    rerender(<>{screenHint}<OnceHint id="card-segments-hint" label="K" title="Karta" testId="k">tekst</OnceHint></>);
    expect(screen.queryByTestId("a")).toBeNull();
    expect(screen.getByTestId("k")).toBeTruthy();
    rerender(screenHint);
    expect(screen.queryByTestId("a")).toBeNull();
  });
});
