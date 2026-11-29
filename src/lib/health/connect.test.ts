import { beforeEach, describe, expect, it, vi } from "vitest";

const { Health } = vi.hoisted(() => ({
  Health: {
    isAvailable: vi.fn(),
    checkAuthorization: vi.fn(),
    requestAuthorization: vi.fn(),
    queryAggregated: vi.fn(),
    openHealthConnectSettings: vi.fn(),
  },
}));
vi.mock("@capgo/capacitor-health", () => ({ Health }));

import { healthAccess, readHealthDays, requestHealthAccess } from "./connect";

describe("odczyt z Health Connect (C5.1)", () => {
  beforeEach(() => { for (const f of Object.values(Health)) f.mockReset(); });

  it("prosi tylko o odczyt kroków i tętna", async () => {
    Health.isAvailable.mockResolvedValue({ available: true });
    Health.requestAuthorization.mockResolvedValue({ readAuthorized: ["steps"], readDenied: ["heartRate"], writeAuthorized: [], writeDenied: [] });
    expect(await requestHealthAccess()).toBe("granted");
    expect(Health.requestAuthorization).toHaveBeenCalledWith({ read: ["steps", "heartRate"] });
  });

  it("brak Health Connect to „unavailable”, wyjątek wtyczki to „error”, odmowa to „denied”", async () => {
    Health.isAvailable.mockResolvedValue({ available: false });
    expect(await healthAccess()).toBe("unavailable");
    Health.isAvailable.mockRejectedValue(new Error("brak"));
    expect(await healthAccess()).toBe("error");
    Health.isAvailable.mockResolvedValue({ available: true });
    Health.checkAuthorization.mockResolvedValue({ readAuthorized: [], readDenied: ["steps", "heartRate"], writeAuthorized: [], writeDenied: [] });
    expect(await healthAccess()).toBe("denied");
    Health.requestAuthorization.mockResolvedValue({ readAuthorized: [], readDenied: ["steps", "heartRate"], writeAuthorized: [], writeDenied: [] });
    expect(await requestHealthAccess()).toBe("denied");
  });

  it("składa dni z sumy kroków i średniej tętna, odrzuca wartości spoza zakresu", async () => {
    const day = (d: number) => new Date(2026, 10, d, 0, 0, 0).toISOString();
    Health.queryAggregated.mockImplementation(async ({ dataType }: { dataType: string }) => ({
      samples: dataType === "steps"
        ? [{ startDate: day(13), endDate: day(14), value: 6000, values: {} }, { startDate: day(14), endDate: day(15), value: 9e9, values: {} }]
        : [{ startDate: day(13), endDate: day(14), value: 71.6, values: {} }, { startDate: day(14), endDate: day(15), value: 70, values: {} }],
    }));
    const days = await readHealthDays(new Date(2026, 10, 14, 12));
    expect(days).toEqual([{ day: "2026-11-13", steps: 6000, avgHr: 72 }, { day: "2026-11-14", avgHr: 70 }]);
    expect(Health.queryAggregated).toHaveBeenCalledWith(expect.objectContaining({ dataType: "steps", bucket: "day", aggregation: "sum" }));
    expect(Health.queryAggregated).toHaveBeenCalledWith(expect.objectContaining({ dataType: "heartRate", bucket: "day", aggregation: "average" }));
  });

  it("gdy obie kwerendy padną, odczyt rzuca (nie udaje „braku danych”)", async () => {
    Health.queryAggregated.mockRejectedValue(new Error("brak zgody"));
    await expect(readHealthDays(new Date(2026, 10, 14, 12))).rejects.toThrow();
  });

  it("jedna z dwóch kwerend może paść — druga wciąż daje wynik", async () => {
    Health.queryAggregated.mockImplementation(async ({ dataType }: { dataType: string }) => {
      if (dataType === "heartRate") throw new Error("brak zgody");
      return { samples: [{ startDate: new Date(2026, 10, 14).toISOString(), endDate: new Date(2026, 10, 15).toISOString(), value: 5000, values: {} }] };
    });
    expect(await readHealthDays(new Date(2026, 10, 14, 12))).toEqual([{ day: "2026-11-14", steps: 5000 }]);
  });
});
