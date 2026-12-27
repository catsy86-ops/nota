import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallBanner } from "./InstallBanner";

const DAY = 86_400_000;
const state = vi.hoisted(() => ({ notes: [] as { createdAt: number; updatedAt: number }[] }));
const device = vi.hoisted(() => ({ ios: false }));
vi.mock("@/hooks/NotesProvider", () => ({ useNotesContext: () => state }));
vi.mock("@/hooks/usePwaInstall", () => ({
  usePwaInstall: () => ({ canInstall: true, hasNativePrompt: false, isInstalled: false, isIos: device.ios, isAndroid: !device.ios, install: vi.fn() }),
}));

const daysAgo = (...ago: number[]) => ago.map((d) => ({ createdAt: Date.now() - d * DAY, updatedAt: Date.now() - d * DAY }));
const button = () => screen.queryByRole("button", { name: /^Zainstaluj NOTKI/ });

beforeEach(() => { localStorage.clear(); device.ios = false; });
afterEach(cleanup);

describe("baner instalacji (2.2)", () => {
  it("pojawia się dopiero po trzech dniach używania", () => {
    state.notes = daysAgo(0, 1, 2);
    const { unmount } = render(<InstallBanner ready />);
    expect(button()).toBeNull();
    unmount();
    state.notes = daysAgo(1, 2, 3);
    render(<InstallBanner ready />);
    expect(button()).not.toBeNull();
  });

  it("ukryty zostaje ukryty po ponownym otwarciu", () => {
    state.notes = daysAgo(1, 2, 3);
    const { unmount } = render(<InstallBanner ready />);
    fireEvent.click(screen.getByRole("button", { name: "Ukryj baner instalacji" }));
    unmount();
    render(<InstallBanner ready />);
    expect(button()).toBeNull();
  });

  it("iPhone: od pierwszej notatki, z ostrzeżeniem i kopią przed instalacją (4.2)", async () => {
    device.ios = true;
    state.notes = [];
    const { unmount } = render(<InstallBanner ready={false} />);
    expect(screen.queryByRole("button", { name: /Nie strać notatek/ })).toBeNull();
    unmount();
    state.notes = daysAgo(0);
    render(<InstallBanner ready={false} />);
    fireEvent.click(screen.getByRole("button", { name: /Nie strać notatek/ }));
    expect(await screen.findByTestId("install-ios-backup")).toHaveTextContent("Najpierw zrób kopię");
    expect(screen.getByRole("button", { name: "Zrób kopię" })).toBeInTheDocument();
  });
});
