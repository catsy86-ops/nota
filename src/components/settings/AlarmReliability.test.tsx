import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AlarmReliability } from "./AlarmReliability";

const native = vi.hoisted(() => ({
  readReliability: vi.fn(),
  openReliability: vi.fn(async () => {}),
}));
vi.mock("@/lib/reminders/reliabilityNative", () => native);

describe("AlarmReliability — niezawodność alarmów (A2 planu powiadomień)", () => {
  it("brakujące ustawienia mają przycisk do ekranu telefonu, producent ma wskazówkę", async () => {
    native.readReliability.mockResolvedValue({ notifications: true, exact: true, battery: false, manufacturer: "Xiaomi" });
    render(<AlarmReliability />);
    expect(await screen.findByText("Niezawodność: telefon może zatrzymać alarmy.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Włącz powiadomienia" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Wyłącz oszczędzanie" }));
    await waitFor(() => expect(native.openReliability).toHaveBeenCalledWith("battery"));
    expect(screen.getByText(/Autostart/)).toBeInTheDocument();
  });

  it("wszystko w porządku: bez przycisków naprawy", async () => {
    native.readReliability.mockResolvedValue({ notifications: true, exact: true, battery: true, manufacturer: "Google" });
    render(<AlarmReliability />);
    expect(await screen.findByText("Niezawodność: telefon nie blokuje alarmów.")).toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("starsze APK bez wtyczki: sekcji nie ma", async () => {
    native.readReliability.mockRejectedValue(new Error("not implemented"));
    const { container } = render(<AlarmReliability />);
    await new Promise((r) => setTimeout(r, 20));
    expect(container).toBeEmptyDOMElement();
  });
});
