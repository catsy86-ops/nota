import { forwardRef, useImperativeHandle } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const toastMock = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));
const IMG = "c".repeat(64);
vi.mock("@/lib/imageStore", async (orig) => {
  const real = await orig<typeof import("@/lib/imageStore")>();
  return { ...real, imageStore: Object.assign(Object.create(real.imageStore), { putBlob: async () => IMG }) };
});
// jsdom nie rysuje na canvas: pole podpisu zastępuje przycisk „złóż podpis”.
vi.mock("./SignaturePad", () => ({
  SignaturePad: forwardRef<unknown, { onChange: (empty: boolean) => void }>(function FakePad({ onChange }, ref) {
    useImperativeHandle(ref, () => ({ clear: () => onChange(true), toBlob: async () => new Blob(["x"], { type: "image/png" }) }));
    return <button type="button" onClick={() => onChange(false)}>złóż podpis</button>;
  }),
}));

const { SiteMeasurePanel } = await import("./SiteMeasurePanel");
const { addCircuit, getSiteMeasure, patchCircuit, patchMeasureHead } = await import("@/lib/study/measureStore");
const { measureSignatureStale } = await import("@/lib/study/measure");
const { yjsStore } = await import("@/lib/yjsStore");
import type { SiteInfo } from "@/lib/study/sites";

const site = { id: "s1", name: "Lipowa 5", address: "", investor: "Ewa Inwestorka", created: 1, stored: true, count: 0, open: 0, first: null, last: null } as SiteInfo;
const m = () => getSiteMeasure("s1");
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(async () => { vi.clearAllMocks(); await yjsStore.resetForTests(); });
afterEach(() => cleanup());

describe("MeasureSignatureDialog", () => {
  it("podpowiada osobę mierzącą (nie inwestora) i zapisuje podpis pod obecną treścią", async () => {
    const c = addCircuit("s1", "Gniazda")!;
    patchMeasureHead("s1", { person: "Jan Kowalski" });
    render(<SiteMeasurePanel site={site} />);
    click("Podpisz");
    expect(screen.getByLabelText("Imię i nazwisko osoby z uprawnieniami")).toHaveValue("Jan Kowalski");
    expect(screen.getByRole("button", { name: "Zapisz podpis" })).toBeDisabled();
    click("złóż podpis");
    click("Zapisz podpis");
    await waitFor(() => expect(m().head.signature).toMatchObject({ image: IMG, name: "Jan Kowalski" }));
    expect(measureSignatureStale(m())).toBe(false);
    patchCircuit("s1", c.id, { pe: 0.4 });
    expect(measureSignatureStale(m())).toBe(true);
  });

  it("wynik zmieniony w trakcie podpisywania nie dostaje cudzego potwierdzenia", async () => {
    const c = addCircuit("s1", "Gniazda")!;
    render(<SiteMeasurePanel site={site} />);
    click("Podpisz");
    act(() => { patchCircuit("s1", c.id, { pe: 9 }); });
    click("złóż podpis");
    click("Zapisz podpis");
    await waitFor(() => expect(m().head.signature).toBeDefined());
    expect(measureSignatureStale(m())).toBe(true);
  });

  it("usunięcie podpisu z „Cofnij” zostawia resztę nagłówka", () => {
    addCircuit("s1", "Gniazda");
    patchMeasureHead("s1", { person: "Jan", signature: { image: IMG, name: "Jan", at: 1000, print: "0a1b2c3d" } });
    render(<SiteMeasurePanel site={site} />);
    click("Podpisz ponownie");
    expect(screen.getByTestId("measure-signature-stale")).toBeInTheDocument();
    click("Usuń podpis");
    expect(m().head).toEqual({ person: "Jan" });
    act(() => (toastMock.mock.calls.at(-1)![1] as { action: { onClick: () => void } }).action.onClick());
    expect(m().head.signature).toMatchObject({ image: IMG, print: "0a1b2c3d" });
  });
});
