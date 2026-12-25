import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { resetStudyForTests } from "@/lib/study/data";
import { addPoint, addRoom } from "@/lib/study/pointsStore";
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
    ["elektryk", "el-gniazdo", "osprzęt", "Dopisano też: kabel, pomiar"],
  ] as const)("%s: ostatnia kratka wymienia dopisane wcześniejsze kroki", (trade, type, step, description) => {
    panel(trade, type);
    tap(step);
    expect(lastToast()).toEqual({ message: expect.stringMatching(new RegExp(`: ${step}$`)), description });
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
