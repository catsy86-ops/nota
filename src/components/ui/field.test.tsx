import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field } from "./field";
import { Input } from "./input";

describe("Field", () => {
  it("łączy etykietę z polem i podpowiedzią", () => {
    render(<Field label="Kwota" hint="Podaj kwotę">{(c) => <Input {...c} />}</Field>);
    const input = screen.getByLabelText("Kwota");
    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(input.getAttribute("aria-describedby")).toBe(screen.getByText("Podaj kwotę").id);
  });

  it("przy błędzie ustawia aria-invalid, pokazuje komunikat i zostawia podpowiedź", () => {
    render(<Field label="Kwota" hint="Podaj kwotę" error="Za mało">{(c) => <Input {...c} />}</Field>);
    const input = screen.getByLabelText("Kwota");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toBe("Za mało");
    expect(input.getAttribute("aria-describedby")?.split(" ")).toHaveLength(2);
    expect(screen.getByText("Podaj kwotę")).toBeTruthy();
  });

  it("jednostka to przyrostek poza etykietą, daje polu margines i opisuje pole dla czytnika", () => {
    render(<Field label="Kwota" unit="zł">{(c) => <Input {...c} />}</Field>);
    const input = screen.getByLabelText("Kwota");
    expect(input.className).toContain("pr-10");
    const unit = screen.getByText("zł");
    expect(input.getAttribute("aria-describedby")).toBe(unit.id);
    expect(unit.getAttribute("aria-hidden")).toBe("true");
  });

  it("dopisuje „(nieobowiązkowe)” do etykiety", () => {
    render(<Field label="Za co" optional>{(c) => <Input {...c} />}</Field>);
    expect(screen.getByLabelText(/Za co/).id).toBeTruthy();
    expect(screen.getByText(/nieobowiązkowe/)).toBeTruthy();
  });
});
