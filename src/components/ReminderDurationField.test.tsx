import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { ReminderDurationField } from "./ReminderDurationField";

afterEach(() => cleanup());

function Host() {
  const [value, setValue] = useState<number | undefined>(60);
  return <ReminderDurationField id="d" start="10:00" value={value} onChange={setValue} />;
}

describe("ReminderDurationField — godzina końca", () => {
  it("stan pośredni równy początkowi nie cofa pola; poprawny koniec ustawia czas", () => {
    render(<Host />);
    fireEvent.change(screen.getByLabelText("Trwa"), { target: { value: "custom" } });
    const end = screen.getByLabelText("Godzina końca");
    fireEvent.change(end, { target: { value: "10:00" } });
    expect(end).toHaveValue("10:00");
    fireEvent.change(end, { target: { value: "10:30" } });
    expect(end).toHaveValue("10:30");
    fireEvent.blur(end);
    expect(screen.getByText("30 min", { selector: "span" })).toBeInTheDocument();
  });
});
