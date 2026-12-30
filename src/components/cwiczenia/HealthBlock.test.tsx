import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { localDayKey } from "@/lib/dayDone";

const { native, access, readDays, requestAccess } = vi.hoisted(() => ({
  native: { on: true, store: false },
  access: { value: "denied" as "unavailable" | "denied" | "granted" },
  readDays: vi.fn(async () => [] as { day: string; steps?: number; avgHr?: number }[]),
  requestAccess: vi.fn(async () => "granted" as const),
}));
vi.mock("@/lib/native/platform", () => ({ isNativeShell: () => native.on, isStoreBuild: () => native.store }));
vi.mock("@/lib/health/connect", () => ({
  healthAccess: async () => access.value,
  requestHealthAccess: () => requestAccess(),
  readHealthDays: () => readDays(),
  openHealthSettings: vi.fn(),
}));

import { HealthBlock } from "./HealthBlock";
import { getHealth } from "@/lib/health/store";

describe("HealthBlock (C5.1)", () => {
  beforeEach(() => { localStorage.clear(); native.on = true; native.store = false; access.value = "denied"; readDays.mockClear(); requestAccess.mockClear(); });
  afterEach(cleanup);

  it("poza APK nic nie renderuje", () => {
    native.on = false;
    const { container } = render(<HealthBlock />);
    expect(container.innerHTML).toBe("");
  });

  it("w wersji z Google Play nic nie renderuje", () => {
    native.store = true;
    const { container } = render(<HealthBlock />);
    expect(container.innerHTML).toBe("");
  });

  it("bez Health Connect pokazuje podpowiedź instalacji", async () => {
    access.value = "unavailable";
    render(<HealthBlock />);
    expect(await screen.findByText(/nie ma Health Connect/)).toBeTruthy();
  });

  it("bez zgody pokazuje „Połącz”, po zgodzie odczytuje i zapisuje lokalnie", async () => {
    const today = localDayKey();
    readDays.mockResolvedValueOnce([{ day: today, steps: 8123, avgHr: 72 }]);
    render(<HealthBlock />);
    fireEvent.click(await screen.findByRole("button", { name: "Połącz z Health Connect" }));
    await waitFor(() => expect(screen.getByTestId("health-summary").textContent).toContain("8"));
    expect(screen.getByTestId("health-hr").textContent).toContain("72");
    expect(getHealth().days).toEqual([{ day: today, steps: 8123, avgHr: 72 }]);
  });

  it("„Zapomnij dane” kasuje zapis z urządzenia", async () => {
    access.value = "granted";
    readDays.mockResolvedValue([{ day: localDayKey(), steps: 100 }]);
    render(<HealthBlock />);
    fireEvent.click(await screen.findByRole("button", { name: "Zapomnij dane" }));
    expect(getHealth()).toEqual({ days: [] });
  });
  it("po cofnięciu zgody zapisane dane można nadal usunąć (przegląd bezpieczeństwa M-1)", async () => {
    localStorage.setItem("kaczy.health.v1", JSON.stringify({ days: [{ day: localDayKey(), steps: 100 }] }));
    access.value = "denied";
    render(<HealthBlock />);
    fireEvent.click(await screen.findByRole("button", { name: "Zapomnij dane" }));
    expect(getHealth()).toEqual({ days: [] });
  });
});
