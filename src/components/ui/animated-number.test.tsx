import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AnimatedNumber } from "./animated-number";

const zl = (n: number) => `${n} zł`;
const view = (v: number) => <AnimatedNumber value={v} format={zl} data-testid="n" />;

afterEach(() => { delete document.documentElement.dataset.motion; });

describe("AnimatedNumber", () => {
  it("zmiana bez akcji użytkownika (synchronizacja) od razu pokazuje wynik", () => {
    const { rerender } = render(view(100));
    rerender(view(900));
    expect(screen.getByTestId("n").textContent).toBe("900 zł");
    expect(screen.getByTestId("n")).not.toHaveAttribute("data-roll");
  });

  it("po akcji liczy w `data-roll`, a w DOM od razu stoi wynik", async () => {
    const { rerender } = render(view(100));
    fireEvent.pointerDown(document.body);
    rerender(view(900));
    const el = screen.getByTestId("n");
    expect(el).toHaveAttribute("data-roll", "100 zł");
    expect(screen.getByText("900 zł")).toBeTruthy();
    expect(el.textContent).toBe("900 zł");
    await waitFor(() => expect(el).not.toHaveAttribute("data-roll"), { timeout: 2000 });
  });
});
