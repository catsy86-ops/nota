import { describe, expect, it } from "vitest";
import { VIEW_ORDER } from "./indexViews";
import type { View } from "@/lib/types/view";

// Kolejność widoków wyznacza kierunek przejścia (`useViewShell`): brakujący widok dawałby zawsze „wstecz”.
const ALL: Record<View, true> = {
  notes: true, today: true, week: true, archive: true, label: true, reminders: true, calendar: true, shifts: true,
  study: true, debts: true, cwiczenia: true, plans: true, folder: true, widget: true, trash: true, inbox: true, canvas: true,
};

describe("VIEW_ORDER", () => {
  it("zawiera każdy widok dokładnie raz, Notatki pierwsze", () => {
    expect(new Set(VIEW_ORDER).size).toBe(VIEW_ORDER.length);
    expect([...VIEW_ORDER].sort()).toEqual(Object.keys(ALL).sort());
    expect(VIEW_ORDER[0]).toBe("notes");
  });
});
