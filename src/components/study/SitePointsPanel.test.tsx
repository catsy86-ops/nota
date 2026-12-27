import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { resetStudyForTests } from "@/lib/study/data";
import { addPoint, addRoom, getSitePoints, savePoint } from "@/lib/study/pointsStore";
import { getStudy, saveSiteCard, siteDirectoryOf } from "@/lib/study/store";
import { yjsStore } from "@/lib/yjsStore";

const toastWithUndo = vi.hoisted(() => vi.fn());
vi.mock("@/lib/undoToast", () => ({ toastWithUndo }));

const { SitePointsPanel } = await import("./SitePointsPanel");

let nr = 0;

beforeEach(async () => {
  localStorage.clear();
  toastWithUndo.mockClear();
  await yjsStore.resetForTests();
  resetStudyForTests();
});
afterEach(() => { cleanup(); });

function panel(trade: "hydraulik" | "elektryk", type: string) {
  const id = `punkty-${++nr}`;
  saveSiteCard(id, { name: `Budowa ${nr}`, address: "", investor: "", trade });
  const room = addRoom(id, "Łazienka")!;
  addPoint(id, room.id, type);
  render(<SitePointsPanel site={siteDirectoryOf(getStudy()).find((s) => s.id === id)!} journal={[]} />);
}
const tap = (step: string) => fireEvent.click(screen.getByRole("checkbox", { name: new RegExp(`: ${step}$`) }));
const lastToast = () => {
  const [message, , opts] = toastWithUndo.mock.calls.at(-1) as [string, unknown, { description?: string }];
  return { message, description: opts.description };
};

describe("dymek po stuknięciu kratki punktu", () => {
  it.each([
    ["hydraulik", "umywalka", "biały montaż", "Dopisano też: podejście, próba"],
    ["elektryk", "el-gniazdo", "pomiar", "Dopisano też: kabel, osprzęt"],
  ] as const)("%s: ostatnia kratka wymienia dopisane wcześniejsze kroki", (trade, type, step, description) => {
    panel(trade, type);
    tap(step);
    expect(lastToast()).toEqual({ message: expect.stringMatching(new RegExp(`: ${step}$`)), description });
  });

  it("punkty dodane w tej samej milisekundzie zostają w kolejności dodania", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
    const room = addRoom("remis", "Pokój")!;
    const types = ["el-gniazdo", "el-lacznik", "el-gniazdo", "el-oswietlenie", "el-gniazdo", "el-lacznik"];
    const ids = types.map((t) => addPoint("remis", room.id, t)!.id);
    vi.restoreAllMocks();
    expect(getSitePoints("remis").points.map((p) => p.id)).toEqual(ids);
  });

  it("„Cofnij” oddaje kroki, a obwód wybrany w międzyczasie zostaje", () => {
    panel("elektryk", "el-gniazdo");
    tap("kabel");
    const id = `punkty-${nr}`;
    savePoint(id, { ...getSitePoints(id).points[0], circuit: "obw-1" });
    (toastWithUndo.mock.calls.at(-1)![1] as () => void)();
    expect(getSitePoints(id).points[0]).toMatchObject({ steps: {}, circuit: "obw-1" });
  });

  it("wymienia tylko brakujące kroki; kolejna kratka i cofnięcie nic nie dopisują", () => {
    panel("hydraulik", "umywalka");
    tap("podejście");
    expect(lastToast().description).toBeUndefined();
    tap("biały montaż");
    expect(lastToast().description).toBe("Dopisano też: próba");
    tap("próba");
    expect(lastToast().message).toMatch(/cofnięto próba$/);
    expect(lastToast().description).toBeUndefined();
  });
});

describe("zdjęcia ścian przed zakryciem (E7)", () => {
  it("elektryk: lista braków maleje po „Bez przewodów”", () => {
    panel("elektryk", "el-gniazdo");
    expect(screen.getByTestId("room-walls-missing")).toHaveTextContent("Brakuje: ściana 1, 2, 3, 4");
    fireEvent.click(screen.getByRole("button", { name: /Zdjęcia ścian/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ściana 3: bez przewodów" }));
    expect(screen.getByTestId("room-walls-missing")).toHaveTextContent("Brakuje: ściana 1, 2, 4");
    expect(screen.getByRole("button", { name: "Ściana 3: bez przewodów" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("site-routes")).toBeNull();
  });

  it("hydraulik nie widzi zdjęć ścian, dopóki nie ma punktu prądu", () => {
    panel("hydraulik", "umywalka");
    expect(screen.queryByTestId("room-walls")).toBeNull();
    cleanup();
    panel("hydraulik", "el-gniazdo");
    expect(screen.getByTestId("room-walls")).toBeInTheDocument();
  });
});
