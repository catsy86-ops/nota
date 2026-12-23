import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Note } from "@/hooks/useNotes";

const undoToast = vi.hoisted(() => vi.fn());
vi.mock("@/lib/undoToast", () => ({ toastWithUndo: undoToast }));
import { InboxSnoozed } from "./InboxSnoozed";

const now = new Date(2026, 11, 23, 12, 0).getTime();
const note = (id: string, snoozedUntil?: number) => ({ id, title: `N-${id}`, content: "", labels: [], folderId: null, reminder: null, snoozedUntil }) as unknown as Note;

describe("InboxSnoozed (DZ2)", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(now); });
  afterEach(() => { cleanup(); undoToast.mockClear(); vi.useRealTimers(); });

  it("bez odłożonych nic nie rysuje", () => {
    const { container } = render(<InboxSnoozed notes={[note("a")]} onOpen={() => {}} onUpdate={() => {}} />);
    expect(container.innerHTML).toBe("");
  });

  it("zwinięte „Odłożone (N)” rozwija się w listę z datą powrotu, a „Wróć teraz” ma Cofnij", () => {
    const until = new Date(2026, 11, 24).getTime();
    const onUpdate = vi.fn();
    render(<InboxSnoozed notes={[note("a", until), note("b", new Date(2026, 11, 26, 8, 0).getTime())]} onOpen={() => {}} onUpdate={onUpdate} />);
    expect(screen.queryByText("N-a")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Odłożone (2)" }));
    expect(screen.getByText("Wraca jutro")).toBeTruthy();
    expect(screen.getByText("Wraca 26 gru, 08:00")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Wróć teraz" })[0]);
    expect(onUpdate).toHaveBeenLastCalledWith("a", { snoozedUntil: 0 });
    (undoToast.mock.calls[0][1] as () => void)();
    expect(onUpdate).toHaveBeenLastCalledWith("a", { snoozedUntil: until });
  });
});
