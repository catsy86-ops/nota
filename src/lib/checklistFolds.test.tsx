import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ChecklistEditor } from "@/components/ChecklistEditor";
import { toggleFold } from "./checklistFolds";

describe("toggleFold (N5)", () => {
  it("zwija, rozwija i nie zostawia pustych wpisów", () => {
    const one = toggleFold({}, "n1", "a");
    expect(one).toEqual({ n1: ["a"] });
    expect(toggleFold(one, "n1", "a")).toEqual({});
  });
  it("ponad 200 notatek wypada najdawniej zmieniana", () => {
    let f = {};
    for (let i = 0; i < 201; i++) f = toggleFold(f, `n${i}`, "a");
    expect(Object.keys(f)).toHaveLength(200);
    expect(f).not.toHaveProperty("n0");
    expect(f).toHaveProperty("n200");
  });
});

describe("ChecklistEditor — zapamiętane zwinięcie", () => {
  afterEach(cleanup);
  const items = [{ id: "a", text: "Zakupy", checked: false }, { id: "b", text: "mleko", checked: false, indent: 1 as const }];
  const fold = () => screen.getByRole("button", { name: /podzadania: Zakupy/ });
  it("po ponownym otwarciu tej samej notatki zostaje zwinięte, w innej nie", () => {
    const first = render(<ChecklistEditor noteId="n1" items={items} onChange={vi.fn()} />);
    expect(fold().getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(fold());
    expect(fold().getAttribute("aria-expanded")).toBe("false");
    first.unmount();
    const again = render(<ChecklistEditor noteId="n1" items={items} onChange={vi.fn()} />);
    expect(fold().getAttribute("aria-expanded")).toBe("false");
    again.unmount();
    render(<ChecklistEditor noteId="n2" items={items} onChange={vi.fn()} />);
    expect(fold().getAttribute("aria-expanded")).toBe("true");
  });
});
