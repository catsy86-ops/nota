import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { onFieldsEnter } from "./fieldsEnter";

it("Enter omija ukryte pole pliku: w ostatnim polu tekstowym zapisuje i chowa klawiaturę", () => {
  const blur = vi.fn();
  render(<div onKeyDown={onFieldsEnter}><input aria-label="a" /><input aria-label="b" onBlur={blur} /><input type="file" className="hidden" /></div>);
  screen.getByLabelText("a").focus();
  fireEvent.keyDown(screen.getByLabelText("a"), { key: "Enter" });
  expect(screen.getByLabelText("b")).toHaveFocus();
  fireEvent.keyDown(screen.getByLabelText("b"), { key: "Enter" });
  expect(blur).toHaveBeenCalledOnce();
});
