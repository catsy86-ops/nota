import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

// Pliki z innej aplikacji (APK) w „Nowej analizie”: kolejka i nazwa. Sam import plików mają osobne testy.
const gate = vi.hoisted(() => ({ wait: null as Promise<void> | null }));
vi.mock("@/lib/plans/imageImport", async (orig) => ({
  ...(await orig<typeof import("@/lib/plans/imageImport")>()),
  planFileKind: async () => "image",
  importPlanFile: async (file: File) => {
    if (gate.wait) await gate.wait;
    return { image: { id: file.name, w: 10, h: 10 }, previewUrl: "blob:x", width: 10, height: 10, name: file.name };
  },
}));

import { handOffToPlans } from "@/lib/plans/planHandoff";
import PlansView from "./PlansView";

const file = (name: string) => new File(["x"], name, { type: "image/png" });
const send = (name: string) => act(async () => { handOffToPlans({ file: file(name) }); });
const nameField = () => screen.findByLabelText<HTMLInputElement>("Nazwa analizy");

beforeEach(() => { gate.wait = null; });

describe("przekazane pliki w „Nowej analizie”", () => {
  it("drugi plik podmienia nazwę pierwszego, ale nie nazwę wpisaną ręcznie", async () => {
    render(<MemoryRouter><PlansView /></MemoryRouter>);
    await send("parter.png");
    await waitFor(async () => expect((await nameField()).value).toBe("parter"));
    await send("pietro.png");
    await waitFor(async () => expect((await nameField()).value).toBe("pietro"));
    fireEvent.change(await nameField(), { target: { value: "Dom Kowalskich" } });
    await send("dach.png");
    await act(async () => { await Promise.resolve(); });
    expect((await nameField()).value).toBe("Dom Kowalskich");
  });

  it("plik, który doszedł w trakcie wczytywania, nie ginie po zamknięciu okna", async () => {
    render(<MemoryRouter><PlansView /></MemoryRouter>);
    let release = () => {};
    gate.wait = new Promise<void>((r) => { release = r; });
    await send("pierwszy.png");
    await screen.findByRole("dialog");
    await send("drugi.png");
    fireEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    gate.wait = null;
    await act(async () => { release(); });
    await waitFor(async () => expect((await nameField()).value).toBe("drugi"));
  });
});
