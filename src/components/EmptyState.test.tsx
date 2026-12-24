import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EmptyState } from "./EmptyState";

afterEach(cleanup);

describe("EmptyState: jeden główny przycisk na ekran (2.4)", () => {
  it("w Terminach bez przycisku — „Nowy termin” stoi w główce działu", () => {
    render(<EmptyState view="reminders" search="" onNew={vi.fn()} />);
    expect(screen.getByText("Nie masz żadnych terminów")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("w Archiwum zostaje „Nowa notatka”", () => {
    render(<EmptyState view="archive" search="" onNew={vi.fn()} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
