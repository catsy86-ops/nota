import { beforeEach, describe, expect, it } from "vitest";
import { bottomSlotStore } from "@/lib/bottomSlot";
import { startViewStore } from "@/lib/startView";
import { setOpenInWork, setWorkInBottomBar } from "./workSetup";

// W0.1: przełączniki karty „Ustaw Pracę pod robotę” — wyłączenie wraca do wcześniejszego wyboru.
describe("workSetup", () => {
  beforeEach(() => { localStorage.clear(); bottomSlotStore.set("reminders"); startViewStore.set("notes"); });

  it("Praca w pasku: włączenie i wyłączenie wraca do Kalendarza, nie do domyślnych Terminów", () => {
    bottomSlotStore.set("calendar");
    setWorkInBottomBar(true);
    expect(bottomSlotStore.get()).toBe("study");
    setWorkInBottomBar(false);
    expect(bottomSlotStore.get()).toBe("calendar");
  });

  it("Otwieraj w Pracy: wyłączenie wraca do „Ostatni widok”", () => {
    startViewStore.set("last");
    setOpenInWork(true);
    expect(startViewStore.get()).toBe("study");
    setOpenInWork(false);
    expect(startViewStore.get()).toBe("last");
  });
});
