import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { PlanDay, TrainingEntry } from "@/lib/training/model";
import { localDayKey } from "@/lib/dayDone";
import { setRestSeconds } from "@/lib/training/restPrefs";
import { saveSession } from "@/lib/training/sessionDraft";
import { loadLogDraft, saveLogDraft } from "@/lib/training/logDraft";
import { addDaysToKey } from "@/lib/week";

const { fixture, addEntryMock, setReminderMock, setEquipmentMock, notesMock } = vi.hoisted(() => ({
  fixture: { entries: [] as TrainingEntry[], plans: [] as PlanDay[], reminder: null as { time: string; noteId?: string } | null, equipment: {} as { dumbbellMaxKg?: number } },
  addEntryMock: vi.fn(),
  setReminderMock: vi.fn(),
  setEquipmentMock: vi.fn(),
  notesMock: { notes: [] as { id: string }[], archivedNotes: [] as { id: string }[], trashedNotes: [] as { id: string }[], addNote: vi.fn(() => "note-1"), updateNote: vi.fn(), trashNote: vi.fn(), restoreFromTrash: vi.fn() },
}));
vi.mock("@/hooks/NotesProvider", () => ({ useNotesContext: () => notesMock }));
vi.mock("@/lib/training/store", () => ({
  useTrainingEntries: () => fixture.entries,
  useCustomExercises: () => [],
  addCustomExercise: () => null,
  removeCustomExercise: () => false,
  useTrainingPlans: () => fixture.plans,
  useTrainingReminder: () => fixture.reminder,
  setTrainingReminder: (r: unknown) => setReminderMock(r),
  useTrainingEquipment: () => fixture.equipment,
  setTrainingEquipment: (e: unknown) => setEquipmentMock(e),
  addTrainingEntry: (input: unknown) => addEntryMock(input),
  removeTrainingEntry: vi.fn(() => null),
  restoreTrainingEntry: vi.fn(),
  addPlanDay: vi.fn(() => null),
  removePlanDay: vi.fn(() => null),
  restorePlanDay: vi.fn(),
}));

const { hapticMock } = vi.hoisted(() => ({ hapticMock: vi.fn() }));
vi.mock("@/lib/haptics", () => ({ haptic: (kind: string) => hapticMock(kind) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() }) }));

import { act } from "@testing-library/react";
import { TrainingSection } from "./TrainingSection";

afterEach(() => {
  cleanup();
  saveSession(null);
  saveLogDraft(null);
  fixture.entries = [];
  fixture.plans = [];
  fixture.reminder = null;
  fixture.equipment = {};
  setEquipmentMock.mockReset();
  addEntryMock.mockReset();
  hapticMock.mockClear();
  setReminderMock.mockReset();
  notesMock.notes = [];
  notesMock.addNote.mockClear();
  notesMock.updateNote.mockClear();
  notesMock.trashNote.mockClear();
});

describe("TrainingSection", () => {
  it("bez planu mówi to wprost", () => {
    render(<TrainingSection />);
    expect(screen.getByText("Nie masz jeszcze planu dni")).toBeTruthy();
  });

  it("pole „Dzień”: „Wczoraj” zapisuje trening na wczorajszy dzień bez godziny i wraca do „Dziś” (2.5)", () => {
    addEntryMock.mockReturnValue({ id: "t1" });
    render(<TrainingSection />);
    fireEvent.change(screen.getByLabelText("Powtórki, seria 1"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Wczoraj" }));
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    const arg = addEntryMock.mock.calls[0][0] as { day?: string; time?: string };
    expect(arg.day).toBe(addDaysToKey(localDayKey(), -1));
    expect(arg.time).toBeUndefined();
    expect(screen.getByRole("button", { name: "Dziś" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("czas przerwy (1.2): wybór z listy jest zapamiętany, a po zapisie serii startuje licznik na wybrany czas", () => {
    addEntryMock.mockReturnValue({ id: "t1" });
    render(<TrainingSection />);
    fireEvent.click(screen.getByRole("radio", { name: "3 min" }));
    expect(screen.getByRole("radio", { name: "3 min" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.change(screen.getByLabelText("Powtórki, seria 1"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(screen.getByTestId("rest-timer").textContent).toMatch(/3:00|2:5\d/);
    setRestSeconds(90);
  });

  it("B2.11: przerwa startuje już po serii „Zrobione”, bez zapisu całego ćwiczenia", () => {
    addEntryMock.mockClear();
    render(<TrainingSection />);
    expect(screen.queryByTestId("rest-timer")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Zrobione/ }));
    expect(screen.getByTestId("rest-timer")).toBeTruthy();
    expect(addEntryMock).not.toHaveBeenCalled();
  });

  it("przerwa (4.4): „+30 s” wydłuża licznik, „Pomiń” go zamyka", () => {
    addEntryMock.mockReturnValue({ id: "t1" });
    render(<TrainingSection />);
    fireEvent.change(screen.getByLabelText("Powtórki, seria 1"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(screen.getByTestId("rest-timer").textContent).toMatch(/1:30|1:29/);
    fireEvent.click(screen.getByRole("button", { name: "+30 s" }));
    expect(screen.getByTestId("rest-timer").textContent).toMatch(/2:00|1:59/);
    fireEvent.click(screen.getByRole("button", { name: "Pomiń" }));
    expect(screen.queryByTestId("rest-timer")).toBeNull();
  });

  it("zapis serii wysyła ćwiczenie i wartości; pusty wiersz jest pomijany", () => {
    addEntryMock.mockReturnValue({ id: "t1" });
    render(<TrainingSection />);
    fireEvent.change(screen.getByLabelText("Powtórki, seria 1"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Ciężar kg, seria 1"), { target: { value: "12,5" } });
    fireEvent.change(screen.getByLabelText("Powtórki, seria 2"), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(addEntryMock).toHaveBeenCalledWith(expect.objectContaining({
      exerciseId: "klatka-hantle-plasko",
      sets: [{ reps: 10, kg: 12.5 }, { reps: 8 }],
    }));
  });

  it("cięższy ciężar niż dotychczas = nowy rekord; pierwszy zapis ćwiczenia nim nie jest (3.3)", async () => {
    const { toast } = await import("sonner");
    fixture.entries = [{ id: "old", day: "2026-10-01", exerciseId: "klatka-hantle-plasko", sets: [{ reps: 8, kg: 20 }], note: "", created: 1 }];
    addEntryMock.mockReturnValue({ id: "t2" });
    render(<TrainingSection />);
    fireEvent.change(screen.getByLabelText("Powtórki, seria 1"), { target: { value: "8" } });
    fireEvent.change(screen.getByLabelText("Ciężar kg, seria 1"), { target: { value: "22,5" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(vi.mocked(toast.success)).toHaveBeenCalledWith(expect.stringMatching(/^Nowy rekord: .* — 22,5 kg$/), { description: expect.stringContaining("szacowane maksimum") });
  });

  it("lżejsza seria albo pierwsze ćwiczenie — bez komunikatu o rekordzie", async () => {
    const { toast } = await import("sonner");
    vi.mocked(toast.success).mockClear();
    fixture.entries = [{ id: "old", day: "2026-10-01", exerciseId: "klatka-hantle-plasko", sets: [{ reps: 8, kg: 20 }], note: "", created: 1 }];
    addEntryMock.mockReturnValue({ id: "t3" });
    render(<TrainingSection />);
    fireEvent.change(screen.getByLabelText("Powtórki, seria 1"), { target: { value: "8" } });
    fireEvent.change(screen.getByLabelText("Ciężar kg, seria 1"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(vi.mocked(toast.success).mock.calls.filter(([m]) => String(m).startsWith("Nowy rekord"))).toEqual([]);
  });

  it("powtórki ułamkowe blokują zapis", () => {
    render(<TrainingSection />);
    fireEvent.change(screen.getByLabelText("Powtórki, seria 1"), { target: { value: "8,5" } });
    expect((screen.getByRole("button", { name: "Zapisz serie" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByLabelText("Powtórki, seria 1").getAttribute("aria-invalid")).toBe("true");
  });

  it("„Użyj ostatnich” przepisuje serie z ostatniej sesji tego ćwiczenia", () => {
    fixture.entries = [{
      id: "old", day: "2026-10-18", exerciseId: "klatka-hantle-plasko", note: "", created: 1,
      sets: [{ reps: 10, kg: 20 }, { reps: 8, kg: 22 }],
    }];
    render(<TrainingSection />);
    expect(screen.getByText(/Ostatnio \(18\.10\): 10×20 kg, 8×22 kg/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Użyj ostatnich" }));
    expect((screen.getByLabelText("Powtórki, seria 2") as HTMLInputElement).value).toBe("8");
    expect((screen.getByLabelText("Ciężar kg, seria 2") as HTMLInputElement).value).toBe("22");
  });

  it("CW3: „Użyj ostatnich” bierze liczbę serii z planu i przenosi zapas", () => {
    const id = "klatka-hantle-plasko";
    fixture.plans = [{ id: "p", name: "A", exerciseIds: [id], targetSets: 3, targetReps: 10, created: 1 }];
    fixture.entries = [{ id: "old", day: "2026-10-18", exerciseId: id, note: "", created: 1, sets: [{ reps: 10, kg: 20 }, { reps: 8, kg: 22.5, rir: 2 }] }];
    addEntryMock.mockReturnValue({ id: "t9" });
    render(<TrainingSection />);
    fireEvent.click(screen.getByRole("button", { name: "Użyj ostatnich" }));
    expect((screen.getByLabelText("Ciężar kg, seria 3") as HTMLInputElement).value).toBe("22,5");
    expect(screen.queryByLabelText("Ciężar kg, seria 4")).toBeNull();
    expect(screen.getByRole("button", { name: "Zapas 2 powtórzeń" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(addEntryMock.mock.calls[0][0].sets).toEqual([{ reps: 10, kg: 20 }, { reps: 8, kg: 22.5 }, { reps: 8, kg: 22.5, rir: 2 }]);
  });

  it("CW2: jeden dymek z najważniejszym rekordem, reszta w opisie", async () => {
    const { toast } = await import("sonner");
    fixture.entries = [{ id: "old", day: "2026-10-01", exerciseId: "klatka-hantle-plasko", sets: [{ reps: 8, kg: 20 }], note: "", created: 1 }];
    addEntryMock.mockReturnValue({ id: "t2" });
    render(<TrainingSection />);
    fireEvent.change(screen.getByLabelText("Powtórki, seria 1"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Ciężar kg, seria 1"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(vi.mocked(toast.success)).toHaveBeenLastCalledWith(expect.stringMatching(/^Nowy rekord: .* — szacowane maksimum 26,5 kg$/), { description: "Także: powtórzenia 10 × 20 kg, objętość 200 kg" });
  });

  it("CW1: historia ćwiczenia ma wykres z osią dat i przełącznik miary", () => {
    const at = (n: number) => addDaysToKey(localDayKey(), -n);
    fixture.entries = [
      { id: "a", day: at(20), exerciseId: "klatka-hantle-plasko", note: "", created: 1, sets: [{ reps: 10, kg: 20 }] },
      { id: "b", day: at(3), exerciseId: "klatka-hantle-plasko", note: "", created: 2, sets: [{ reps: 5, kg: 24 }] },
    ];
    render(<TrainingSection />);
    fireEvent.click(screen.getByRole("button", { name: /^Historia:/ }));
    expect(screen.getByRole("img", { name: /Najcięższa seria, ostatnie 90 dni: 2 treningi od 20\.0 kg do 24\.0 kg/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Szacowane maksimum" }));
    fireEvent.click(screen.getByRole("button", { name: "Rok" }));
    expect(screen.getByRole("img", { name: /Szacowane maksimum na 1 powtórzenie, ostatnie 365 dni/ })).toBeTruthy();
  });

  it("przypomnienie o 18:00 tworzy notatkę z dziennym powtarzaniem i zapisuje jej id", () => {
    render(<TrainingSection />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Przypominaj o treningu/ }));
    expect(notesMock.addNote).toHaveBeenCalledWith("Trening — 18:00–20:00", expect.any(String), "default", ["ćwiczenia"], expect.any(Number));
    expect(notesMock.updateNote).toHaveBeenCalledWith("note-1", { reminderRepeat: "daily" });
    expect(setReminderMock).toHaveBeenCalledWith({ time: "18:00", noteId: "note-1" });
  });

  it("wyłączenie przypomnienia sprząta jego notatkę", () => {
    fixture.reminder = { time: "18:00", noteId: "old-note" };
    notesMock.notes = [{ id: "old-note" }];
    render(<TrainingSection />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Przypominaj o treningu/ }));
    expect(notesMock.trashNote).toHaveBeenCalledWith("old-note");
    expect(setReminderMock).toHaveBeenCalledWith(null);
  });

  it("po zapisie serii pokazuje się przerwa 1:30", () => {
    addEntryMock.mockReturnValue({ id: "t1" });
    render(<TrainingSection />);
    fireEvent.change(screen.getByLabelText("Powtórki, seria 1"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(screen.getByTestId("rest-timer").textContent).toContain("1:30");
    fireEvent.click(screen.getByRole("button", { name: "Pomiń" }));
    expect(screen.queryByTestId("rest-timer")).toBeNull();
  });

  it("sprzęt: zapis największego ciężaru hantli", () => {
    render(<TrainingSection />);
    fireEvent.change(screen.getByLabelText("Największy ciężar hantli (kg)"), { target: { value: "24" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz sprzęt" }));
    expect(setEquipmentMock).toHaveBeenCalledWith({ dumbbellMaxKg: 24 });
  });

  it("ciężar ponad hantle pokazuje ostrzeżenie, ale zapis nadal jest możliwy", () => {
    fixture.equipment = { dumbbellMaxKg: 20 };
    render(<TrainingSection />);
    fireEvent.change(screen.getByLabelText("Ciężar kg, seria 1"), { target: { value: "26" } });
    fireEvent.change(screen.getByLabelText("Powtórki, seria 1"), { target: { value: "8" } });
    expect(screen.getAllByRole("status").some((el) => el.textContent?.includes("powyżej Twoich hantli (20 kg)"))).toBe(true);
    expect((screen.getByRole("button", { name: "Zapisz serie" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("progres z co najmniej dwiema sesjami pokazuje wykres rekordów", () => {
    fixture.entries = [
      { id: "a", day: "2026-10-10", exerciseId: "klatka-hantle-plasko", note: "", created: 1, sets: [{ reps: 10, kg: 20 }] },
      { id: "b", day: "2026-10-15", exerciseId: "klatka-hantle-plasko", note: "", created: 2, sets: [{ reps: 10, kg: 22 }] },
    ];
    render(<TrainingSection />);
    expect(screen.getByRole("img", { name: "Rekordy kolejnych sesji: 20, 22 kg" })).toBeTruthy();
    // 4.3: ostatnia wartość jest podpisana, a gdy jest też rekordem — dopisek „rekord”.
    expect(screen.getByTestId("training-progress").textContent).toContain("22 kg · rekord");
  });

  it("3.4: stuknięcie w ćwiczenie w Progresie pokazuje sesje od najnowszej i szacowany 1RM", () => {
    fixture.entries = [
      { id: "a", day: "2026-10-10", exerciseId: "klatka-hantle-plasko", note: "", created: 1, sets: [{ reps: 10, kg: 20 }] },
      { id: "b", day: "2026-10-15", exerciseId: "klatka-hantle-plasko", note: "", created: 2, sets: [{ reps: 5, kg: 24 }, { reps: 5, kg: 24 }] },
    ];
    render(<TrainingSection />);
    expect(screen.queryByTestId("exercise-history")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Historia:/ }));
    const h = screen.getByTestId("exercise-history");
    const rows = h.querySelectorAll("li");
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("15.10");
    expect(rows[0].textContent).toContain("240 kg");
    // 24 kg × 5 → 24 × (1 + 5/30) = 28 kg; 20 × 10 → 26,7 — wygrywa 28.
    expect(h.textContent).toContain("28 kg");
    fireEvent.click(screen.getByRole("button", { name: /^Historia:/ }));
    expect(screen.queryByTestId("exercise-history")).toBeNull();
  });

  it("4.3: gdy rekord był wcześniej, podpis ostatniej wartości nie mówi „rekord”", () => {
    fixture.entries = [
      { id: "a", day: "2026-10-10", exerciseId: "klatka-hantle-plasko", note: "", created: 1, sets: [{ reps: 10, kg: 24 }] },
      { id: "b", day: "2026-10-15", exerciseId: "klatka-hantle-plasko", note: "", created: 2, sets: [{ reps: 10, kg: 20 }] },
    ];
    render(<TrainingSection />);
    const text = screen.getByTestId("training-progress").textContent ?? "";
    expect(text).toContain("20 kg");
    expect(text).not.toContain("20 kg · rekord");
  });

  it("koniec przerwy wibruje i zamyka licznik", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    try {
      addEntryMock.mockReturnValue({ id: "t2" });
      render(<TrainingSection />);
      fireEvent.change(screen.getByLabelText("Powtórki, seria 1"), { target: { value: "10" } });
      fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
      expect(hapticMock).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(91_000); });
      expect(hapticMock).toHaveBeenCalledWith("success");
      expect(screen.queryByTestId("rest-timer")).toBeNull();
    } finally {
      vi.useRealTimers();
      hapticMock.mockClear();
    }
  });

  it("wybór dnia planu ustawia ćwiczenie i liczbę serii", () => {
    fixture.plans = [{ id: "p1", name: "Ramiona", exerciseIds: ["biceps-mlotkowe"], targetSets: 2, targetReps: 12, created: 1 }];
    render(<TrainingSection />);
    fireEvent.change(screen.getByRole("combobox", { name: "Dzień planu" }), { target: { value: "p1" } });
    expect((screen.getByRole("combobox", { name: "Ćwiczenie" }) as HTMLSelectElement).value).toBe("biceps-mlotkowe");
    // Cel planu to podpowiedź w polu; wpisane są tylko serie zrobione.
    expect((screen.getByLabelText("Powtórki, seria 2") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Powtórki, seria 2") as HTMLInputElement).placeholder).toBe("cel 12");
    expect(screen.queryByLabelText("Powtórki, seria 3")).toBeNull();
  });

  it("seria na czas (2.7): deska domyślnie liczy sekundy, zapis ma reps 1 i seconds; przełącznik wraca do powtórzeń", () => {
    addEntryMock.mockReturnValue({ id: "t1" });
    render(<TrainingSection />);
    expect(screen.getByLabelText("Powtórki, seria 1")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Ćwiczenie" }), { target: { value: "brzuch-deska" } });
    expect(screen.getByRole("radio", { name: "Na czas" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.change(screen.getByLabelText("Sekundy, seria 1"), { target: { value: "45" } });
    fireEvent.change(screen.getByLabelText("Ciężar kg, seria 1"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(addEntryMock).toHaveBeenCalledWith(expect.objectContaining({ exerciseId: "brzuch-deska", sets: [{ reps: 1, seconds: 45, kg: 5 }] }));
    fireEvent.click(screen.getByRole("radio", { name: "Powtórzenia" }));
    expect(screen.getByLabelText("Powtórki, seria 1")).toBeTruthy();
  });

  it("prowadzony trening (2.1): zapis przesuwa na następne ćwiczenie, pominięcie kończy plan podsumowaniem", () => {
    addEntryMock.mockReturnValue({ id: "t1" });
    fixture.plans = [{ id: "p1", name: "Ramiona", exerciseIds: ["biceps-mlotkowe", "klatka-hantle-plasko"], targetSets: 2, targetReps: 10, created: 1 }];
    render(<TrainingSection />);
    fireEvent.change(screen.getByRole("combobox", { name: "Dzień planu" }), { target: { value: "p1" } });
    expect(screen.getByTestId("session-banner").textContent).toContain("1/2");
    fireEvent.change(screen.getByLabelText("Powtórki, seria 1"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Ciężar kg, seria 1"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(addEntryMock).toHaveBeenCalledWith(expect.objectContaining({ exerciseId: "biceps-mlotkowe" }));
    expect(screen.getByTestId("session-banner").textContent).toContain("2/2");
    expect((screen.getByRole("combobox", { name: "Ćwiczenie" }) as HTMLSelectElement).value).toBe("klatka-hantle-plasko");
    fireEvent.click(screen.getByRole("button", { name: "Pomiń ćwiczenie" }));
    const sum = screen.getByTestId("session-summary").textContent ?? "";
    expect(sum).toContain("1 z 2 ćwiczeń");
    expect(sum).toContain("objętość 120 kg");
    fireEvent.click(screen.getByRole("button", { name: "Zamknij" }));
    expect(screen.queryByTestId("session-summary")).toBeNull();
  });

  it("prowadzony trening: „Zrobione” wypełnia zaplanowane serie, nie dopisuje nowych", () => {
    addEntryMock.mockReturnValue({ id: "t1" });
    fixture.plans = [{ id: "p1", name: "Ramiona", exerciseIds: ["biceps-mlotkowe"], targetSets: 3, targetReps: 10, created: 1 }];
    render(<TrainingSection />);
    fireEvent.change(screen.getByRole("combobox", { name: "Dzień planu" }), { target: { value: "p1" } });
    // Plan pokazuje cel, ale niczego nie wpisuje: bez zrobionej serii nie ma czego zapisać.
    expect((screen.getByLabelText("Powtórki, seria 3") as HTMLInputElement).placeholder).toBe("cel 10");
    expect((screen.getByRole("button", { name: "Zapisz serie" }) as HTMLButtonElement).disabled).toBe(true);
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole("button", { name: /^Zrobione:/ }));
    expect(screen.queryByLabelText("Powtórki, seria 4")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(addEntryMock).toHaveBeenCalledWith(expect.objectContaining({ sets: [{ reps: 10 }, { reps: 10 }, { reps: 10 }] }));
  });

  it("prowadzony trening wraca po ubiciu aplikacji: miejsce w planie i ćwiczenie (Fala 1, 1.10)", () => {
    addEntryMock.mockReturnValue({ id: "t1" });
    fixture.plans = [{ id: "p1", name: "Ramiona", exerciseIds: ["biceps-mlotkowe", "klatka-hantle-plasko"], targetSets: 2, targetReps: 10, created: 1 }];
    const first = render(<TrainingSection />);
    fireEvent.change(screen.getByRole("combobox", { name: "Dzień planu" }), { target: { value: "p1" } });
    fireEvent.change(screen.getByLabelText("Powtórki, seria 1"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Ciężar kg, seria 1"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(screen.getByTestId("session-banner").textContent).toContain("2/2");
    first.unmount();

    render(<TrainingSection />);
    expect(screen.getByTestId("session-banner").textContent).toContain("2/2");
    expect((screen.getByRole("combobox", { name: "Ćwiczenie" }) as HTMLSelectElement).value).toBe("klatka-hantle-plasko");
    expect(screen.getByLabelText("Ciężar kg, seria 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pomiń ćwiczenie" }));
    fireEvent.click(screen.getByRole("button", { name: "Zamknij" }));
    cleanup();
    render(<TrainingSection />);
    expect(screen.queryByTestId("session-banner")).toBeNull();
  });

  const pole = (name: string) => (screen.getByLabelText(name) as HTMLInputElement).value;
  const wpisz = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

  it("niezapisane serie wracają po ubiciu aplikacji, a po zapisie szkic znika", () => {
    addEntryMock.mockReturnValue({ id: "t1" });
    const first = render(<TrainingSection />);
    fireEvent.change(screen.getByRole("combobox", { name: "Ćwiczenie" }), { target: { value: "biceps-mlotkowe" } });
    wpisz("Powtórki, seria 1", "12");
    wpisz("Ciężar kg, seria 1", "22,");
    wpisz("Uwagi do treningu", "lewy łokieć");
    expect(screen.queryByTestId("log-draft-restored")).toBeNull();
    first.unmount();

    const second = render(<TrainingSection />);
    expect(screen.getByTestId("log-draft-restored")).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "Ćwiczenie" }) as HTMLSelectElement).value).toBe("biceps-mlotkowe");
    expect([pole("Powtórki, seria 1"), pole("Ciężar kg, seria 1"), pole("Uwagi do treningu")]).toEqual(["12", "22,", "lewy łokieć"]);
    wpisz("Ciężar kg, seria 1", "22");
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(addEntryMock).toHaveBeenCalledTimes(1);
    expect(loadLogDraft()).toBeNull();
    expect(screen.queryByTestId("log-draft-restored")).toBeNull();
    second.unmount();
    render(<TrainingSection />);
    expect(pole("Powtórki, seria 1")).toBe("");
  });

  it("odrzucony zapis zostawia serie i szkic", () => {
    addEntryMock.mockReturnValue(null);
    render(<TrainingSection />);
    wpisz("Powtórki, seria 1", "12");
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect(loadLogDraft()?.rows[0].reps).toBe("12");
  });

  it("„Odrzuć” czyści przywrócone serie, a „Cofnij” je oddaje", async () => {
    const { toast } = await import("sonner");
    vi.mocked(toast).mockClear();
    const first = render(<TrainingSection />);
    fireEvent.click(screen.getByRole("radio", { name: "Na czas" }));
    wpisz("Sekundy, seria 1", "45");
    first.unmount();
    render(<TrainingSection />);
    expect(pole("Sekundy, seria 1")).toBe("45");
    fireEvent.click(screen.getByRole("button", { name: "Odrzuć" }));
    expect(loadLogDraft()).toBeNull();
    expect(pole("Powtórki, seria 1")).toBe("");
    const opts = vi.mocked(toast).mock.calls.at(-1)?.[1] as unknown as { action: { onClick: () => void } };
    act(() => opts.action.onClick());
    expect(pole("Sekundy, seria 1")).toBe("45");
    expect(loadLogDraft()?.timed).toBe(true);
  });

  it("serie z wczoraj, przywrócone dziś, zapisują się na wczoraj", () => {
    addEntryMock.mockReturnValue({ id: "t1" });
    const yesterday = addDaysToKey(localDayKey(), -1);
    saveLogDraft({ exerciseId: "biceps-mlotkowe", rows: [{ reps: "8", kg: "" }], note: "", timed: false }, yesterday);
    render(<TrainingSection />);
    expect(screen.getByRole("button", { name: "Wczoraj" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect((addEntryMock.mock.calls[0][0] as { day?: string }).day).toBe(yesterday);
  });

  it("szkic usuniętego ćwiczenia zapisuje serie na istniejące, nie po cichu donikąd", () => {
    addEntryMock.mockReturnValue({ id: "t1" });
    saveLogDraft({ exerciseId: "wlasne-usuniete", rows: [{ reps: "8", kg: "" }], note: "", timed: false });
    render(<TrainingSection />);
    fireEvent.click(screen.getByRole("button", { name: "Zapisz serie" }));
    expect((addEntryMock.mock.calls[0][0] as { exerciseId: string }).exerciseId).not.toBe("wlasne-usuniete");
  });

  it("pusty formularz w drugiej karcie nie kasuje szkicu z pierwszej", () => {
    render(<TrainingSection />);
    saveLogDraft({ exerciseId: "biceps-mlotkowe", rows: [{ reps: "8", kg: "" }], note: "", timed: false });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj serię" }));
    expect(loadLogDraft()?.rows[0].reps).toBe("8");
  });

  it("dzisiejsze wpisy są na liście, a progres pokazuje rekord", () => {
    fixture.entries = [{
      id: "today", day: localDayKey(), exerciseId: "biceps-mlotkowe", note: "", created: 1, time: "19:00",
      sets: [{ reps: 10, kg: 14 }],
    }];
    render(<TrainingSection />);
    expect(screen.getByTestId("training-today").textContent).toContain("Uginanie młotkowe");
    expect(screen.getByTestId("training-progress").textContent).toContain("rekord 14 kg");
  });
});

describe("TrainingSection — C2.1 podpowiedź progresji", () => {
  it("cel z planu osiągnięty w ostatniej sesji → „Dołóż”, a „Wpisz” wypełnia serie", async () => {
    const { EXERCISES } = await import("@/lib/training/catalog");
    const id = EXERCISES[0].id;
    fixture.plans = [{ id: "p", name: "A", exerciseIds: [id], targetSets: 2, targetReps: 10, created: 1 }];
    fixture.entries = [{ id: "e1", day: "2026-11-20", exerciseId: id, sets: [{ reps: 10, kg: 40 }, { reps: 10, kg: 40 }], note: "", created: 1 }];
    render(<TrainingSection />);
    const hint = screen.getByTestId("progression-hint");
    expect(hint.textContent).toContain("Dołóż: 41 kg × 10");
    fireEvent.click(screen.getByRole("button", { name: "Wpisz" }));
    expect((screen.getByLabelText("Ciężar kg, seria 1") as HTMLInputElement).value).toBe("41");
    expect((screen.getByLabelText("Powtórki, seria 2") as HTMLInputElement).value).toBe("10");
  });

  it("C2.4: przed pierwszym ćwiczeniem dnia rozgrzewka z ciężaru z podpowiedzi; po treningu dziś — bez niej", async () => {
    const { EXERCISES } = await import("@/lib/training/catalog");
    const id = EXERCISES[0].id;
    fixture.plans = [{ id: "p", name: "A", exerciseIds: [id], targetSets: 2, targetReps: 10, created: 1 }];
    fixture.entries = [{ id: "e1", day: "2026-11-20", exerciseId: id, sets: [{ reps: 10, kg: 40 }, { reps: 10, kg: 40 }], note: "", created: 1 }];
    render(<TrainingSection />);
    expect(screen.getByTestId("warmup-hint").textContent).toContain("Rozgrzewka: 20,5 kg × 8, 30,5 kg × 5");
    cleanup();
    fixture.entries = [...fixture.entries, { id: "e2", day: localDayKey(), exerciseId: id, sets: [{ reps: 5, kg: 20 }], note: "", created: 2 }];
    render(<TrainingSection />);
    expect(screen.queryByTestId("warmup-hint")).toBeNull();
  });

  it("bez planu i sesji nie ma celu — podpowiedzi nie ma", async () => {
    const { EXERCISES } = await import("@/lib/training/catalog");
    fixture.entries = [{ id: "e1", day: "2026-11-20", exerciseId: EXERCISES[0].id, sets: [{ reps: 10, kg: 40 }], note: "", created: 1 }];
    render(<TrainingSection />);
    expect(screen.queryByTestId("progression-hint")).toBeNull();
  });
});

describe("TrainingSection — C2.5 tydzień lżej", () => {
  it("po 6 pełnych tygodniach z rzędu podpowiedź; „Nie teraz” chowa ją na ten tydzień", async () => {
    const { EXERCISES } = await import("@/lib/training/catalog");
    const today = localDayKey();
    fixture.entries = [1, 2, 3, 4, 5, 6].map((w) => ({ id: `w${w}`, day: addDaysToKey(today, -7 * w), exerciseId: EXERCISES[0].id, sets: [{ reps: 5, kg: 20 }], note: "", created: w }));
    render(<TrainingSection />);
    expect(screen.getByTestId("deload-hint").textContent).toContain("6 tygodni treningu z rzędu");
    fireEvent.click(screen.getByRole("button", { name: "Nie teraz" }));
    expect(screen.queryByTestId("deload-hint")).toBeNull();
    localStorage.removeItem("kaczy.training.deloadDismissed.v1");
  });

  it("5 tygodni — jeszcze bez podpowiedzi", async () => {
    const { EXERCISES } = await import("@/lib/training/catalog");
    const today = localDayKey();
    fixture.entries = [1, 2, 3, 4, 5].map((w) => ({ id: `w${w}`, day: addDaysToKey(today, -7 * w), exerciseId: EXERCISES[0].id, sets: [{ reps: 5, kg: 20 }], note: "", created: w }));
    render(<TrainingSection />);
    expect(screen.queryByTestId("deload-hint")).toBeNull();
  });
});

describe("TrainingSection — zapis serii jednym stuknięciem (C2.2)", () => {
  it("„Zrobione” wpisuje serię do kolejnych pustych wierszy, −/+ zmieniają wartości", () => {
    fixture.entries = [{ id: "a", day: "2026-10-10", exerciseId: "klatka-hantle-plasko", note: "", created: 1, sets: [{ reps: 8, kg: 20 }] }];
    render(<TrainingSection />);
    fireEvent.change(screen.getAllByRole("combobox").find((el) => (el as HTMLSelectElement).querySelector("option[value='klatka-hantle-plasko']"))!, { target: { value: "klatka-hantle-plasko" } });
    const done = () => screen.getByRole("button", { name: /^Zrobione:/ });
    expect(done().textContent).toBe("Zrobione: 8 × 20 kg");
    fireEvent.click(done());
    expect((screen.getByLabelText("Powtórki, seria 1") as HTMLInputElement).value).toBe("8");
    expect((screen.getByLabelText("Ciężar kg, seria 1") as HTMLInputElement).value).toBe("20");
    fireEvent.click(screen.getByRole("button", { name: "Powtórzenia: mniej" }));
    fireEvent.click(screen.getByRole("button", { name: "Ciężar: więcej" }));
    expect(done().textContent).toBe("Zrobione: 7 × 21 kg");
    fireEvent.click(done());
    expect((screen.getByLabelText("Powtórki, seria 2") as HTMLInputElement).value).toBe("7");
    expect((screen.getByLabelText("Ciężar kg, seria 2") as HTMLInputElement).value).toBe("21");
    expect(screen.getByText(/Wpisanych serii: 2/)).toBeTruthy();
  });
});
