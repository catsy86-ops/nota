import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PlanData } from "@/lib/plans/yPlans";
import { PlansList } from "./PlansList";

// Miniatury czytają IndexedDB — w testach listy wystarczy szare tło zamiast obrazu.
vi.mock("./usePlanImageUrl", () => ({ usePlanImageUrl: () => null }));

function plan(id: string, name: string, lastEdit: number): PlanData {
  return {
    project: { id, name, image: { ref: "r", w: 100, h: 100, size: 1, type: "image/png" }, status: "draft", createdAt: 1, updatedAt: lastEdit },
    calibration: null, colors: [], prices: {}, routes: [], texts: [], symbols: [], items: [], lastEdit,
  } as unknown as PlanData;
}

const noop = () => {};
const names = () => screen.getAllByRole("listitem").map((li) => within(li).getAllByRole("button")[0].textContent ?? "");

describe("PlansList", () => {
  it("przed wczytaniem dokumentu nie pokazuje „Nie masz jeszcze analiz”", () => {
    render(<PlansList plans={[]} loaded={false} onOpen={noop} onNew={noop} />);
    expect(screen.queryByText("Nie masz jeszcze analiz")).toBeNull();
    expect(screen.getByRole("status", { name: "Wczytuję analizy" })).toBeTruthy();
  });

  it("pusty stan ma kroki i akcję dodania planu", () => {
    const onNew = vi.fn();
    render(<PlansList plans={[]} loaded onOpen={noop} onNew={onNew} />);
    expect(screen.getByText("Nie masz jeszcze analiz")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj pierwszy plan" }));
    expect(onNew).toHaveBeenCalledOnce();
  });

  it("karta to interaktywna `Card` i otwiera analizę", () => {
    const onOpen = vi.fn();
    render(<PlansList plans={[plan("p1", "Parter", 5)]} loaded onOpen={onOpen} onNew={noop} />);
    const open = screen.getByRole("button", { name: /^Parter/ });
    expect(open.className).toContain("pressable");
    fireEvent.click(open);
    expect(onOpen).toHaveBeenCalledWith("p1");
    // Przy jednej analizie szukanie tylko zajmuje miejsce.
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("od czterech analiz: szukanie bez ogonków i sortowanie (ostatnie albo nazwa)", () => {
    // `usePlans` podaje listę od ostatnio zmienianej — „Ostatnie” zostawia ten porządek.
    const list = [plan("b", "Garaż", 9), plan("d", "Strych", 5), plan("a", "Piętro", 3), plan("c", "Parter", 1)];
    render(<PlansList plans={list} loaded onOpen={noop} onNew={noop} />);
    expect(names().map((n) => n.split(/\d/)[0])).toEqual(["Garaż", "Strych", "Piętro", "Parter"]);

    fireEvent.click(screen.getByRole("radio", { name: "Nazwa" }));
    expect(names().map((n) => n.split(/\d/)[0])).toEqual(["Garaż", "Parter", "Piętro", "Strych"]);

    fireEvent.change(screen.getByRole("searchbox", { name: "Szukaj analiz" }), { target: { value: "PIET" } });
    expect(names().map((n) => n.split(/\d/)[0])).toEqual(["Piętro"]);

    fireEvent.change(screen.getByRole("searchbox", { name: "Szukaj analiz" }), { target: { value: "xyz" } });
    expect(screen.getByText(/Żadna analiza nie pasuje/)).toBeTruthy();
  });
});
