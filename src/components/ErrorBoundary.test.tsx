import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ErrorBoundary } from "./ErrorBoundary";
import { ViewErrorBoundary } from "./ViewErrorBoundary";

const Broken = ({ message }: { message: string }) => { throw new Error(message); };
// Chrome, Safari i Firefox nazywają ten sam błąd inaczej.
const CHUNK = ["Failed to fetch dynamically imported module: /assets/x.js", "Importing a module script failed.", "error loading dynamically imported module: /assets/x.js"];

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("ekran błędu, gdy nie wczytał się plik aplikacji", () => {
  it.each(CHUNK)("tylko odświeżenie, bez kasowania danych: %s", (message) => {
    render(<ErrorBoundary><Broken message={message} /></ErrorBoundary>);
    expect(screen.getByRole("heading", { name: "Nie wczytała się część aplikacji" })).toBeTruthy();
    expect(screen.getAllByRole("button").map((b) => b.textContent?.trim())).toEqual(["Odśwież stronę"]);
  });

  it.each(CHUNK)("pojedynczy widok też proponuje samo odświeżenie: %s", (message) => {
    render(<ViewErrorBoundary name="Praca"><Broken message={message} /></ViewErrorBoundary>);
    expect(screen.getAllByRole("button").map((b) => b.textContent?.trim())).toEqual(["Odśwież stronę"]);
  });

  it("inny błąd: zostają wszystkie wyjścia i treść błędu", () => {
    render(<ErrorBoundary><Broken message="x is undefined" /></ErrorBoundary>);
    expect(screen.getByText("x is undefined")).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(3);
  });
});
