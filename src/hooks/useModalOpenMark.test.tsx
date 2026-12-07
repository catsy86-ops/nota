import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useModalOpenMark } from "./useModalOpenMark";

function Mark() {
  useModalOpenMark();
  return null;
}

const marked = () => document.documentElement.classList.contains("modal-open");

describe("useModalOpenMark", () => {
  it("trzyma klasę, póki jest choć jedna nakładka (okna zagnieżdżone)", () => {
    const outer = render(<Mark />);
    expect(marked()).toBe(true);
    const inner = render(<Mark />);
    inner.unmount();
    expect(marked()).toBe(true);
    outer.unmount();
    expect(marked()).toBe(false);
  });
});
