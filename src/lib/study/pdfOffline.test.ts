import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const error = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error }) }));
const fetchMock = vi.hoisted(() => vi.fn((_url: string) => Promise.resolve(new Response(""))));
vi.mock("@/lib/net/endpoints", () => ({ sameOriginFetch: fetchMock }));
// Ciężkie moduły PDF zastąpione pustymi — test sprawdza tylko, że pobieranie rusza.
vi.mock("jspdf", () => ({ default: class {} }));
vi.mock("@/lib/study/pdfWriter", () => ({}));
vi.mock("@/lib/study/handoverPdf", () => ({}));
vi.mock("@/lib/study/reportPdf", () => ({}));
vi.mock("@/lib/study/jobPdf", () => ({}));

const setOnline = (v: boolean) => Object.defineProperty(navigator, "onLine", { value: v, configurable: true });

describe("pdfOffline", () => {
  beforeEach(() => { vi.resetModules(); error.mockClear(); fetchMock.mockClear(); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); setOnline(true); });

  it("pdfFailed bez sieci mówi, że trzeba się raz połączyć", async () => {
    const { pdfFailed } = await import("./pdfOffline");
    setOnline(false);
    pdfFailed("Nie udało się przygotować PDF protokołu");
    expect(error).toHaveBeenCalledWith("Nie udało się przygotować PDF protokołu", { description: expect.stringContaining("Brak sieci") });
    setOnline(true);
    pdfFailed("X");
    expect(error).toHaveBeenLastCalledWith("X", { description: "Spróbuj ponownie za chwilę." });
  });

  it("pobiera czcionki protokołu raz na sesję, w wolnej chwili", async () => {
    const { prefetchPdfWhenIdle } = await import("./pdfOffline");
    prefetchPdfWhenIdle();
    prefetchPdfWhenIdle();
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/fonts/protokol-regular.ttf", "/fonts/protokol-bold.ttf"]);
  });

  it("bez sieci nic nie pobiera i próbuje przy następnym wejściu", async () => {
    const { prefetchPdfWhenIdle } = await import("./pdfOffline");
    setOnline(false);
    prefetchPdfWhenIdle();
    await vi.runAllTimersAsync();
    expect(fetchMock).not.toHaveBeenCalled();
    setOnline(true);
    prefetchPdfWhenIdle();
    await vi.runAllTimersAsync();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
