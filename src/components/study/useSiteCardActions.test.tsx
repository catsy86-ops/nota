import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { Handover } from "@/lib/study/handover";
import type { SiteInfo } from "@/lib/study/sites";

const m = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), warning: vi.fn(), error: vi.fn() }),
  sharePdf: vi.fn(),
  buildHandoverPdf: vi.fn(),
  handover: {} as unknown,
  stored: new Set<string>(),
}));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("@/lib/study/handover", () => ({ buildHandover: () => m.handover, handoverText: () => "" }));
vi.mock("@/lib/study/handoverPdf", () => ({
  buildHandoverPdf: m.buildHandoverPdf, handoverPdfName: () => "protokol.pdf", sharePdf: m.sharePdf, signatureDataUrl: async () => undefined,
}));
vi.mock("@/lib/imageStore", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/imageStore")>();
  const get = async (ref: string) => (m.stored.has(ref) ? { bytes: new Uint8Array([1]), type: "image/jpeg" } : undefined);
  return { ...real, imageStore: new Proxy(real.imageStore, { get: (t, k) => (k === "get" ? get : Reflect.get(t, k))}) };
});

const { useSiteCardActions } = await import("./useSiteCardActions");

const site = { id: "s1", name: "Lipowa 5" } as SiteInfo;
const pair = (before: string, after: string) => ({ before: { ref: before, at: 1 }, after: { ref: after, at: 2 } });
const handover = (photos: string[], pairs: ReturnType<typeof pair>[] = []) =>
  ({ photos, signature: null, rooms: [{ name: "Łazienka", points: pairs.map((p) => ({ label: "Umywalka", steps: [], photos: 0, pair: p })) }] }) as unknown as Handover;

async function makePdf() {
  const { result } = renderHook(() => useSiteCardActions({ site, journal: [], dir: [], shifts: {} as never, persistDirty: () => false, onArchived: vi.fn() }));
  await act(() => result.current.pdfHandover());
}

beforeEach(() => {
  m.stored = new Set(["a", "b"]);
  m.sharePdf.mockResolvedValue("downloaded");
  m.buildHandoverPdf.mockResolvedValue(new Blob(["x"]));
});
afterEach(() => { vi.clearAllMocks(); });

describe("PDF protokołu odbioru: zdjęcia, których nie ma na telefonie", () => {
  it("komplet zdjęć: sam komunikat o zapisie", async () => {
    m.handover = handover(["a"], [pair("a", "b")]);
    await makePdf();
    expect(m.toast.error).not.toHaveBeenCalled();
    expect(m.toast.success).toHaveBeenCalledWith("Zapisano protokół PDF", undefined);
  });

  it("brakujące zwykłe i z pary są policzone, to samo zdjęcie raz", async () => {
    m.handover = handover(["a", "x"], [pair("x", "y"), pair("a", "b")]);
    await makePdf();
    expect(m.toast.success).toHaveBeenCalledWith("Zapisano protokół PDF", { description: "Pominięto: 2 zdjęć nie ma na tym urządzeniu." });
  });

  it("po udostępnieniu też mówi o brakach", async () => {
    m.sharePdf.mockResolvedValue("shared");
    m.handover = handover(["x"]);
    await makePdf();
    expect(m.toast.success).not.toHaveBeenCalled();
    expect(m.toast.warning).toHaveBeenCalledWith("Pominięto: 1 zdjęcia nie ma na tym urządzeniu.");
  });
});
