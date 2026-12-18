import { afterEach, describe, expect, it, vi } from "vitest";

const detectLines = vi.hoisted(() => vi.fn(() => []));
vi.mock("@/lib/plans/detect/lines", () => ({ detectLines }));

/** Worker, który nigdy nie odpowiada — wyszukiwanie „trwa”, dopóki ktoś go nie zamknie. */
class StuckWorker {
  postMessage() {}
  addEventListener() {}
  removeEventListener() {}
  terminate() {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  detectLines.mockClear();
});

describe("wyszukiwanie tras w Workerze: przerwanie i limit czasu (przegląd Fali 0)", () => {
  it("„Anuluj” kończy wyszukiwanie błędem „Przerwano” — bez liczenia od nowa w wątku UI", async () => {
    vi.stubGlobal("Worker", StuckWorker);
    const { cancelDetect, detectInWorker } = await import("./planDetect");
    const p = detectInWorker(new Uint8ClampedArray(4 * 10 * 10), 10, 10, {} as never);
    cancelDetect();
    await expect(p).rejects.toThrow(/Przerwano/);
    expect(detectLines).not.toHaveBeenCalled();
  });

  it("po limicie czasu komunikat o czasie, nie „Worker zamknięty”, i bez liczenia w wątku UI", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", StuckWorker);
    const { detectInWorker } = await import("./planDetect");
    const p = detectInWorker(new Uint8ClampedArray(4 * 10 * 10), 10, 10, {} as never);
    const result = expect(p).rejects.toThrow(/trwało za długo/);
    await vi.advanceTimersByTimeAsync(30_000);
    await result;
    expect(detectLines).not.toHaveBeenCalled();
  });
});
