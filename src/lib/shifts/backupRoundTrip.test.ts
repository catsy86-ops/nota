import { beforeEach, describe, expect, it } from "vitest";
import { buildFullBackup } from "@/lib/backup/build";
import { restoreFullBackup } from "@/lib/backup/merge";
import { clearAllStorage } from "@/lib/notesStore";
import { yjsStore } from "@/lib/yjsStore";
import { MAIN_SCHEDULE_ID } from "./yShifts";
import { createSchedule, mainShiftData, removeSchedule, scheduleDump, setActiveSchedule, setAlarmBeforeMin, setPaidGross } from "./store";

/** Kopia zawiera kwoty z paska wypłaty i alarm przed zmianą — przywrócenie ma je oddać w każdym grafiku. */
const SHIFTS_ONLY = { versions: false, settings: false, achievements: false, shifts: true, study: false };

beforeEach(async () => {
  setActiveSchedule(MAIN_SCHEDULE_ID);
  localStorage.clear();
  await clearAllStorage();
  await yjsStore.resetForTests();
});

describe("kopia Grafiku tam i z powrotem: kwoty z paska i drugi grafik", () => {
  it("oddaje kwoty i alarm w grafiku głównym i w dodatkowym", async () => {
    setPaidGross("2026-10", 6740);
    setAlarmBeforeMin(45);
    const second = createSchedule("Dorobek")!;
    setActiveSchedule(second.id);
    setPaidGross("2026-10", 1250.5);
    setAlarmBeforeMin(30);
    expect(mainShiftData().paidGross).toEqual({ "2026-10": 6740 });
    const backup = await buildFullBackup();

    // Po kopii: w głównym inna kwota i nowy miesiąc, a dodatkowy grafik usunięty.
    setActiveSchedule(MAIN_SCHEDULE_ID);
    setPaidGross("2026-10", 1);
    setPaidGross("2026-11", 2);
    setAlarmBeforeMin(0);
    expect(removeSchedule(second.id)).toBe(true);

    const result = await restoreFullBackup(backup, SHIFTS_ONLY);
    expect(result.schedulesSkipped).toBe(0);
    expect(mainShiftData().paidGross).toEqual({ "2026-10": 6740 });
    expect(mainShiftData().alarmBeforeMin).toBe(45);
    expect(scheduleDump(second.id).paidGross).toEqual({ "2026-10": 1250.5 });
    expect(scheduleDump(second.id).alarmBeforeMin).toBe(30);
  });

  it("dodatkowy grafik, który nadal jest na urządzeniu, zachowuje swoją kwotę", async () => {
    const second = createSchedule("Dorobek")!;
    setActiveSchedule(second.id);
    setPaidGross("2026-10", 1000);
    const backup = await buildFullBackup();
    setPaidGross("2026-10", 2000);

    await restoreFullBackup(backup, SHIFTS_ONLY);
    expect(scheduleDump(second.id).paidGross).toEqual({ "2026-10": 2000 });
  });

  it("niepoprawny miesiąc nie zapisuje kwoty", () => {
    setPaidGross("2026-13", 100);
    setPaidGross("październik", 100);
    expect(mainShiftData().paidGross).toEqual({});
  });
});
