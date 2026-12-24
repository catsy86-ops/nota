import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ action: undefined as undefined | (() => void), success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }));
vi.mock("@/lib/notify", () => {
  const toast = Object.assign(
    (_m: string, o: { action: { onClick: () => void } }) => { calls.action = o.action.onClick; return "t1"; },
    { success: calls.success, error: calls.error, dismiss: calls.dismiss },
  );
  return { toast };
});

const lightRows = vi.hoisted(() => vi.fn());
vi.mock("./litRows", () => ({ lightRows }));

import { getDiagEntries } from "./diagnostics";
import { toastWithUndo } from "./undoToast";

describe("toastWithUndo", () => {
  beforeEach(() => { calls.success.mockClear(); calls.error.mockClear(); });

  it("po udanym cofnięciu pokazuje „Cofnięto” i woła undo raz", () => {
    const undo = vi.fn();
    toastWithUndo("Usunięto", undo);
    calls.action!(); calls.action!();
    expect(undo).toHaveBeenCalledTimes(1);
    expect(calls.success).toHaveBeenCalledWith("Cofnięto");
  });

  it("oddane wiersze podświetla dopiero po udanym cofnięciu (3.8)", () => {
    lightRows.mockClear();
    toastWithUndo("Usunięto", () => { throw new Error("x"); }, { rows: ["n1"] });
    calls.action!();
    expect(lightRows).not.toHaveBeenCalled();
    const undo = vi.fn(() => expect(lightRows).not.toHaveBeenCalled());
    toastWithUndo("Usunięto", undo, { rows: ["n1"] });
    calls.action!();
    expect(undo).toHaveBeenCalled();
    expect(lightRows).toHaveBeenCalledWith(["n1"]);
  });

  it("wyjątek w undo daje błąd i wpis diagnostyczny, nie „Cofnięto”", () => {
    toastWithUndo("Usunięto", () => { throw new Error("brak notatki"); });
    calls.action!();
    expect(calls.success).not.toHaveBeenCalled();
    expect(calls.error).toHaveBeenCalledWith("Nie udało się cofnąć");
    expect(getDiagEntries().at(-1)?.message).toContain("brak notatki");
  });

  it("asynchroniczne undo: sukces dopiero po obietnicy, odrzucenie to błąd", async () => {
    toastWithUndo("A", () => Promise.reject(new Error("x")));
    calls.action!();
    await Promise.resolve(); await Promise.resolve();
    expect(calls.error).toHaveBeenCalled();
    expect(calls.success).not.toHaveBeenCalled();
    toastWithUndo("B", () => Promise.resolve());
    calls.action!();
    expect(calls.success).not.toHaveBeenCalled();
    await Promise.resolve(); await Promise.resolve();
    expect(calls.success).toHaveBeenCalledWith("Cofnięto");
  });
});