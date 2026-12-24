import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";
import { slideSide } from "./tab-slide";

const animate = vi.fn((_frames: Keyframe[], _options?: KeyframeAnimationOptions) => ({ cancel: vi.fn(), effect: null }));
const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
const original = proto.animate;
const flush = () => act(async () => { await Promise.resolve(); });
let now = 0;

beforeEach(() => {
  now = 0;
  animate.mockClear();
  proto.animate = animate;
  document.documentElement.dataset.motion = "full";
  vi.spyOn(performance, "now").mockImplementation(() => now);
  // jsdom nie liczy układu: pasek bez szerokości znaczy „schowany”.
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
});
afterEach(() => {
  vi.restoreAllMocks();
  proto.animate = original;
  delete document.documentElement.dataset.motion;
});

const view = (value: string, still = false) => (
  <Tabs value={value}>
    <TabsList variant="plain">
      <TabsTrigger variant="plain" value="a">Budowa</TabsTrigger>
      <TabsTrigger variant="plain" value="b">Dziennik</TabsTrigger>
      <TabsTrigger variant="plain" value="c">Klienci</TabsTrigger>
    </TabsList>
    {["a", "b", "c"].map((v) => (
      <TabsContent key={v} value={v}>
        <p data-testid={`tresc-${v}`}>{v}<span data-tab-still={still || undefined} /></p>
        <button style={{ position: "fixed" }}>Zdjęcie</button>
      </TabsContent>
    ))}
  </Tabs>
);

/** Sam wjazd treści, bez pigułki paska. */
const slides = () => animate.mock.calls.map(([frames], i) => ({ el: animate.mock.contexts[i] as unknown as HTMLElement, x: frames[0].transform }));

describe("treść zakładki wjeżdża z właściwej strony (3.4)", () => {
  it("kierunek wynika z kolejności zakładek, także przez kilka naraz", () => {
    document.body.innerHTML = "<i></i><i></i><i></i>";
    const [a, , c] = document.querySelectorAll("i");
    expect(slideSide(a, c)).toBe(1);
    expect(slideSide(c, a)).toBe(-1);
  });

  it("dalej z prawej, z powrotem z lewej; przyklejony przycisk stoi", async () => {
    const { rerender } = render(view("a"));
    now = 1000;
    rerender(view("b"));
    await flush();
    expect(slides()).toEqual([{ el: screen.getByTestId("tresc-b"), x: "translateX(12px)" }]);
    expect(animate.mock.calls[0][1]).toMatchObject({ duration: 220 });
    animate.mockClear();
    rerender(view("a"));
    await flush();
    expect(slides()).toEqual([{ el: screen.getByTestId("tresc-a"), x: "translateX(-12px)" }]);
  });

  it("pierwsze wyświetlenie bez ruchu, także gdy zakładkę zmienia adres tuż po pokazaniu", async () => {
    const { rerender } = render(view("a"));
    await flush();
    now = 50;
    rerender(view("b"));
    await flush();
    expect(animate).not.toHaveBeenCalled();
    now = 1000;
    rerender(view("c"));
    await flush();
    expect(slides()).toHaveLength(1);
  });

  it("bez ruchu: ograniczony ruch, schowany pasek i element na cały ekran w treści", async () => {
    document.documentElement.dataset.motion = "reduced";
    const { rerender } = render(view("a"));
    now = 1000;
    rerender(view("b"));
    await flush();
    document.documentElement.dataset.motion = "full";
    rerender(view("c", true));
    await flush();
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(0);
    rerender(view("a"));
    await flush();
    expect(animate).not.toHaveBeenCalled();
  });
});
