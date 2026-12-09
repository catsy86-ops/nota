import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

// TESTING.md (backlog, powłoka `Index.tsx`): stan wyniesiony z `Index` — pasek boczny i Ctrl+Z w Grafiku.
const shifts = { canUndoShifts: vi.fn(), undoShifts: vi.fn(), canRedoShifts: vi.fn(), redoShifts: vi.fn() };
const toastFn = vi.fn();
vi.mock("./indexViews", () => ({ loadShiftsStore: () => Promise.resolve(shifts) }));
vi.mock("sonner", () => ({ toast: (...a: unknown[]) => toastFn(...a) }));
import { useShiftsUndo, useSidebarOpen } from "./indexHooks";

beforeEach(() => {
  vi.clearAllMocks();
  shifts.canUndoShifts.mockReturnValue(true);
  shifts.canRedoShifts.mockReturnValue(true);
});

describe("useSidebarOpen", () => {
  it("komputer: otwarty od startu; telefon: zamknięty", () => {
    expect(renderHook(() => useSidebarOpen(false)).result.current[0]).toBe(true);
    expect(renderHook(() => useSidebarOpen(true)).result.current[0]).toBe(false);
  });

  it("zmiana szerokości przestawia panel; ręczne przełączenie trzyma się do następnej zmiany", () => {
    const { result, rerender } = renderHook(({ m }) => useSidebarOpen(m), { initialProps: { m: false } });
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    rerender({ m: false });
    expect(result.current[0]).toBe(false);
    rerender({ m: true });
    expect(result.current[0]).toBe(false);
    rerender({ m: false });
    expect(result.current[0]).toBe(true);
  });
});

describe("useShiftsUndo", () => {
  it("poza Grafikiem nic nie cofa i nie ładuje magazynu", () => {
    const { result } = renderHook(() => useShiftsUndo("notes"));
    expect(result.current.undo()).toBe(false);
    expect(result.current.redo()).toBe(false);
    expect(shifts.undoShifts).not.toHaveBeenCalled();
  });

  it("w Grafiku po załadowaniu magazynu cofa i ponawia z dymkiem; bez historii zwraca false", async () => {
    const { result } = renderHook(() => useShiftsUndo("shifts"));
    await waitFor(() => expect(result.current.undo()).toBe(true));
    expect(shifts.undoShifts).toHaveBeenCalledTimes(1);
    expect(result.current.redo()).toBe(true);
    expect(shifts.redoShifts).toHaveBeenCalledTimes(1);
    expect(toastFn).toHaveBeenCalledWith("Cofnięto zmianę w Grafiku", expect.anything());
    shifts.canUndoShifts.mockReturnValue(false);
    expect(result.current.undo()).toBe(false);
  });

  it("po wyjściu z Grafiku skrót przestaje działać, choć magazyn jest załadowany", async () => {
    const { result, rerender } = renderHook(({ v }) => useShiftsUndo(v), { initialProps: { v: "shifts" } });
    await waitFor(() => expect(result.current.undo()).toBe(true));
    rerender({ v: "notes" });
    expect(result.current.undo()).toBe(false);
  });
});
