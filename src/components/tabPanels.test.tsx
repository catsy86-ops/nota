import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { yjsStore } from "@/lib/yjsStore";
import { createCanvas } from "@/lib/canvas/yCanvas";
import { StatsDialog } from "./StatsDialog";
import { CanvasView } from "./canvas/CanvasView";

vi.mock("@/components/NoteGraph", () => ({ default: () => <div data-testid="graph" /> }));
vi.mock("./canvas/CanvasBoard", () => ({ CanvasBoard: ({ canvasId }: { canvasId: string }) => <div data-testid="board">{canvasId}</div> }));

afterEach(cleanup);

/** Strzałka w prawo z wybranej zakładki: fokus i wybór przechodzą na następną. */
async function arrowRight(from: HTMLElement, to: HTMLElement) {
  await act(async () => from.focus());
  fireEvent.keyDown(from, { key: "ArrowRight" });
  await waitFor(() => expect(to).toHaveFocus());
  expect(to).toHaveAttribute("aria-selected", "true");
}

describe("własne zakładki na Tabs (4.9)", () => {
  it("Statystyki: strzałka przełącza na graf, panel ma nazwę zakładki", async () => {
    render(<MemoryRouter><StatsDialog open onOpenChange={() => {}} notes={[]} archivedNotes={[]} allLabels={[]} folders={[]} /></MemoryRouter>);
    expect(screen.getByRole("tabpanel", { name: "Osiągnięcia" })).toHaveTextContent("Odznaki");
    await arrowRight(screen.getByRole("tab", { name: "Osiągnięcia" }), screen.getByRole("tab", { name: "Graf powiązań" }));
    expect(await screen.findByTestId("graph")).toBeInTheDocument();
    expect(screen.queryByText("Odznaki")).toBeNull();
  });

  it("Kanwa: strzałka otwiera następną kanwę w panelu", async () => {
    const first = createCanvas(yjsStore.doc, "Kanwa A");
    const second = createCanvas(yjsStore.doc, "Kanwa B");
    render(<CanvasView notes={[]} onOpenNote={() => {}} />);
    const tabs = await screen.findAllByRole("tab");
    const at = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true");
    const before = screen.getByTestId("board").textContent;
    await arrowRight(tabs[at], tabs[(at + 1) % tabs.length]);
    const after = screen.getByTestId("board").textContent;
    expect(after).not.toBe(before);
    expect([first, second]).toContain(after);
  });
});
