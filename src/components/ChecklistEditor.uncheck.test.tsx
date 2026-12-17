import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
const undoToast = vi.fn();
vi.mock("@/lib/undoToast", () => ({ toastWithUndo: (...a: unknown[]) => undoToast(...a) }));
import { ChecklistEditor } from "./ChecklistEditor";

describe("lista: „Odznacz wszystkie” (B2.3)", () => {
  it("ukończone wracają do zrobienia, Cofnij przywraca", () => {
    const items = [{ id: "a", text: "mleko", checked: true }, { id: "b", text: "chleb", checked: false }, { id: "c", text: "ser", checked: true }];
    const onChange = vi.fn();
    render(<ChecklistEditor items={items} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Odznacz wszystkie" }));
    expect(onChange).toHaveBeenCalledWith(items.map((i) => ({ ...i, checked: false })));
    expect(undoToast.mock.calls[0][0]).toBe("Odznaczono (2)");
    (undoToast.mock.calls[0][1] as () => void)();
    expect(onChange).toHaveBeenLastCalledWith(items);
  });
});
