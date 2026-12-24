import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { Tabs, TabsList, TabsTrigger } from "./tabs";
import { Segmented } from "./segmented";

const animate = vi.fn(() => ({ cancel: vi.fn(), effect: null }));
const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
const original = proto.animate;
const flush = () => act(async () => { await Promise.resolve(); });

// jsdom nie liczy układu: druga pozycja stoi w drugim rzędzie i jest dwa razy szersza.
beforeEach(() => {
  animate.mockClear();
  proto.animate = animate;
  document.documentElement.dataset.motion = "full";
  const second = (el: HTMLElement) => el.textContent === "B";
  vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) { return second(this) ? 40 : 4; });
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) { return second(this) ? 48 : 4; });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) { return second(this) ? 100 : 50; });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
});
afterEach(() => {
  vi.restoreAllMocks();
  proto.animate = original;
  delete document.documentElement.dataset.motion;
});

const tabs = (value: string, variant: "segment" | "plain" = "segment") => (
  <Tabs value={value}>
    <TabsList variant={variant}>
      <TabsTrigger variant={variant} value="a">A</TabsTrigger>
      <TabsTrigger variant={variant} value="b">B</TabsTrigger>
    </TabsList>
  </Tabs>
);

describe("pigułka wybranej pozycji (3.3)", () => {
  it("pierwsze malowanie bez ruchu; zmiana zakładki rusza z miejsca poprzedniej, także z innego rzędu", async () => {
    const { rerender } = render(tabs("a"));
    await flush();
    expect(animate).not.toHaveBeenCalled();
    rerender(tabs("b"));
    await flush();
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.contexts[0]).toBe(screen.getByRole("tab", { name: "B" }));
    expect(animate).toHaveBeenCalledWith(
      [{ offset: 0, transform: "translate(-36px, -44px) scale(0.5, 1)" }],
      expect.objectContaining({ duration: 220, pseudoElement: "::before" }),
    );
  });

  it("ograniczony ruch i wariant plain nic nie animują", async () => {
    document.documentElement.dataset.motion = "reduced";
    const { rerender, unmount } = render(tabs("a"));
    rerender(tabs("b"));
    await flush();
    unmount();
    document.documentElement.dataset.motion = "full";
    const plain = render(tabs("a", "plain"));
    plain.rerender(tabs("b", "plain"));
    await flush();
    expect(animate).not.toHaveBeenCalled();
  });

  it("Segmented używa tego samego wzoru", async () => {
    const view = (v: "a" | "b") => <Segmented label="Tryb" options={[{ value: "a", label: "A" }, { value: "b", label: "B" }]} value={v} onChange={() => {}} />;
    const { rerender } = render(view("a"));
    rerender(view("b"));
    await flush();
    expect(animate).toHaveBeenCalledTimes(1);
  });
});
