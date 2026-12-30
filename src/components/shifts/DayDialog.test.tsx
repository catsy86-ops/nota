import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { secondShiftKey, setDayEntry, shiftStore, useShifts, type DayEntry, type ShiftType } from "@/lib/shifts";
import { toastWithUndo } from "@/lib/undoToast";
import { yjsStore } from "@/lib/yjsStore";
import { DayDialog } from "./DayDialog";

vi.mock("@/lib/undoToast", () => ({ toastWithUndo: vi.fn() }));

const TYPES: ShiftType[] = [
  { id: "e", name: "Dniówka", short: "8", color: "#ec4899", start: "08:00", end: "16:00", breakMin: 0, kind: "work" },
  { id: "b", name: "Budowa", short: "B", color: "#14b8a6", start: "07:00", end: "17:00", breakMin: 0, kind: "work" },
  { id: "u", name: "Urlop", short: "U", color: "#10b981", start: "08:00", end: "16:00", breakMin: 0, kind: "absence" },
];
const PONIEDZIALEK = "2030-06-03";
const NIEDZIELA = "2030-06-02";
const BOZE_NARODZENIE = "2030-12-25";

/** Okno na prawdziwym magazynie Grafiku — tak jak w widoku: wpis dnia przychodzi z `useShifts`. */
function Okno({ day, onOpenChange }: { day: string | null; onOpenChange: (open: boolean) => void }) {
  const { days, second } = useShifts();
  return <DayDialog dayKey={day} entry={day ? days[day] : undefined} second={day ? second?.[day] : undefined} types={TYPES} onOpenChange={onOpenChange} />;
}

function otworz(day: string, entry?: DayEntry) {
  if (entry) setDayEntry(day, entry);
  const onOpenChange = vi.fn();
  render(<Okno day={day} onOpenChange={onOpenChange} />);
  return onOpenChange;
}

const zapisany = (day: string) => shiftStore.get().days[day];
const wybierz = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const zapisz = () => fireEvent.click(screen.getByRole("button", { name: "Zapisz dzień" }));

beforeEach(async () => { await yjsStore.resetForTests(); });
afterEach(async () => {
  cleanup();
  await yjsStore.resetForTests();
});

describe("DayDialog — okno dnia w Grafiku", () => {
  it("bez wybranego dnia nie ma okna", () => {
    render(<Okno day={null} onOpenChange={() => {}} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("notatka dopisana do urlopu nie gubi godzin zmiany, którą urlop zastąpił", () => {
    otworz(PONIEDZIALEK, { type: "u", plannedMin: 600 });
    fireEvent.change(screen.getByLabelText("Notatka"), { target: { value: "wniosek wysłany" } });
    zapisz();
    expect(zapisany(PONIEDZIALEK)).toEqual({ type: "u", plannedMin: 600, note: "wniosek wysłany" });
  });

  it("pusty dzień startuje od „Wolne”; wybrana zmiana i notatka zapisują się, a okno się zamyka", () => {
    const onOpenChange = otworz(PONIEDZIALEK);
    expect(screen.getByRole("dialog", { name: "poniedziałek, 3 czerwca" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Wolne" })).toBeChecked();

    wybierz("Dniówka");
    fireEvent.change(screen.getByLabelText("Notatka"), { target: { value: "  zastępstwo  " } });
    zapisz();

    expect(zapisany(PONIEDZIALEK)).toEqual({ type: "e", note: "zastępstwo" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("„Wolne” usuwa wpis dnia razem z notatką", () => {
    otworz(PONIEDZIALEK, { type: "e", note: "stara" });
    wybierz("Wolne");
    zapisz();
    expect(zapisany(PONIEDZIALEK)).toBeUndefined();
  });

  it("strzałki przechodzą po rodzajach zmian i zawijają na końcu listy", () => {
    otworz(PONIEDZIALEK);
    fireEvent.keyDown(screen.getByRole("radio", { name: "Wolne" }), { key: "ArrowLeft" });
    expect(screen.getByRole("radio", { name: "Urlop" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Urlop" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("radio", { name: "Urlop" }), { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: "Wolne" })).toBeChecked();
  });

  it("odchylenie od planu zmienia pokazany czas i zapisuje się w minutach", () => {
    otworz(PONIEDZIALEK, { type: "e" });
    expect(screen.getByText("zgodnie z planem")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj 15 minut" }));
    fireEvent.click(screen.getByRole("button", { name: "Dodaj 15 minut" }));
    expect(screen.getByText("+30 min")).toBeInTheDocument();
    expect(screen.getByText("8 h 30 min")).toBeInTheDocument();
    zapisz();
    expect(zapisany(PONIEDZIALEK)).toEqual({ type: "e", extraMin: 30 });
  });

  it("odchylenie nie zostaje przy nieobecności", () => {
    otworz(PONIEDZIALEK, { type: "e", extraMin: 45 });
    wybierz("Urlop");
    zapisz();
    expect(zapisany(PONIEDZIALEK)).toEqual({ type: "u" });
  });

  it("własne godziny: takie same blokują zapis, przejście przez północ jest nazwane, zapis trzyma godziny dnia", () => {
    otworz(PONIEDZIALEK, { type: "e" });
    fireEvent.change(screen.getByLabelText("Od"), { target: { value: "16:00" } });
    expect(screen.getByText("Początek i koniec muszą się różnić.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz dzień" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Od"), { target: { value: "22:00" } });
    fireEvent.change(screen.getByLabelText("Do"), { target: { value: "06:00" } });
    fireEvent.change(screen.getByLabelText("Przerwa (min)"), { target: { value: "20" } });
    expect(screen.getByText("Koniec następnego dnia (+1 dzień).")).toBeInTheDocument();
    zapisz();
    expect(zapisany(PONIEDZIALEK)).toEqual({ type: "e", hours: { start: "22:00", end: "06:00", breakMin: 20 }, customHours: true });
  });

  it("zmiana dłuższa niż 16 h ostrzega, ale da się zapisać", () => {
    otworz(PONIEDZIALEK, { type: "e" });
    fireEvent.change(screen.getByLabelText("Do"), { target: { value: "07:00" } });
    expect(screen.getByText(/Zmiana dłuższa niż 16 h/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz dzień" })).toBeEnabled();
  });

  it("„Przywróć godziny zmiany” i inny rodzaj zmiany zdejmują ręczne godziny", () => {
    otworz(PONIEDZIALEK, { type: "e", hours: { start: "09:00", end: "15:00", breakMin: 0 }, customHours: true });
    expect(screen.getByLabelText("Od")).toHaveValue("09:00");
    fireEvent.click(screen.getByRole("button", { name: "Przywróć godziny zmiany" }));
    expect(screen.getByLabelText("Od")).toHaveValue("08:00");

    fireEvent.change(screen.getByLabelText("Od"), { target: { value: "10:00" } });
    wybierz("Budowa");
    expect(screen.getByLabelText("Od")).toHaveValue("07:00");
    zapisz();
    expect(zapisany(PONIEDZIALEK)).toEqual({ type: "b" });
  });

  it("godziny zapamiętane z dnia (rodzaj zmienił je później) przeżywają dopisanie notatki", () => {
    otworz(PONIEDZIALEK, { type: "e", hours: { start: "06:00", end: "14:00", breakMin: 0 } });
    expect(screen.getByLabelText("Od")).toHaveValue("06:00");
    fireEvent.change(screen.getByLabelText("Notatka"), { target: { value: "ok" } });
    zapisz();
    expect(zapisany(PONIEDZIALEK)).toEqual({ type: "e", note: "ok", hours: { start: "06:00", end: "14:00", breakMin: 0 } });
  });

  it.each([
    ["niedziela", NIEDZIELA],
    ["święto", BOZE_NARODZENIE],
  ])("%s: pyta o pracę „Poza grafikiem”, nie o dzień wolny w zamian", (_nazwa, day) => {
    otworz(day, { type: "e" });
    expect(screen.queryByRole("checkbox", { name: "W dzień wolny za niedzielę lub święto" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Poza grafikiem" }));
    zapisz();
    expect(zapisany(day)).toEqual({ type: "e", offSchedule: true });
  });

  it("święto jest podpisane pod datą", () => {
    otworz(BOZE_NARODZENIE);
    expect(screen.getByText(/dzień ustawowo wolny/)).toBeInTheDocument();
  });

  it("dzień roboczy: pyta o pracę w dzień wolny za niedzielę", () => {
    otworz(PONIEDZIALEK, { type: "e" });
    expect(screen.queryByRole("checkbox", { name: "Poza grafikiem" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "W dzień wolny za niedzielę lub święto" }));
    zapisz();
    expect(zapisany(PONIEDZIALEK)).toEqual({ type: "e", inLieu: true });
  });

  it("nieobecność: bez pól godzin, z odbiorem nadgodzin i przelicznikiem", () => {
    otworz(PONIEDZIALEK, { type: "u" });
    expect(screen.queryByLabelText("Od")).toBeNull();
    expect(screen.queryByLabelText("Przelicznik")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Odbiór nadgodzin" }));
    fireEvent.change(screen.getByLabelText("Przelicznik"), { target: { value: "1.5" } });
    zapisz();
    expect(zapisany(PONIEDZIALEK)).toEqual({ type: "u", timeOff: 1.5 });
  });

  it("zmiana dnia z innego urządzenia nie kasuje pisanej notatki", () => {
    otworz(PONIEDZIALEK, { type: "e" });
    fireEvent.change(screen.getByLabelText("Notatka"), { target: { value: "piszę" } });
    act(() => setDayEntry(PONIEDZIALEK, { type: "e", note: "zdalna" }));
    expect(screen.getByLabelText("Notatka")).toHaveValue("piszę");
  });
});

describe("DayDialog — druga zmiana", () => {
  const druga = () => within(screen.getByRole("region", { name: "Druga zmiana" }));
  const drugaZapisana = () => shiftStore.get().second?.[PONIEDZIALEK];
  const dodaj = () => fireEvent.click(screen.getByRole("button", { name: "Dodaj drugą zmianę" }));

  it("wolny dzień nie ma przycisku; po wybraniu zmiany można dodać drugą i zapisać obie", () => {
    otworz(PONIEDZIALEK);
    expect(screen.queryByRole("button", { name: "Dodaj drugą zmianę" })).toBeNull();
    wybierz("Dniówka");
    dodaj();
    // Tylko rodzaje pracy, a fokus przechodzi do nowych pól.
    expect(druga().queryByRole("radio", { name: "Urlop" })).toBeNull();
    expect(druga().getByRole("radio", { checked: true })).toHaveFocus();
    fireEvent.change(druga().getByLabelText("Od"), { target: { value: "17:00" } });
    fireEvent.change(druga().getByLabelText("Do"), { target: { value: "20:00" } });
    fireEvent.change(druga().getByLabelText("Notatka do drugiej zmiany"), { target: { value: "zlecenie" } });
    expect(screen.queryByText(/Zmiany nakładają się/)).toBeNull();
    expect(screen.getByText("11 h")).toBeInTheDocument();
    zapisz();
    expect(zapisany(PONIEDZIALEK)).toEqual({ type: "e" });
    expect(drugaZapisana()).toEqual({ type: "b", note: "zlecenie", hours: { start: "17:00", end: "20:00", breakMin: 0 }, customHours: true });
    expect(screen.queryByRole("button", { name: "Dodaj drugą zmianę" })).toBeNull();
  });

  it("nakładające się godziny ostrzegają, ale dają się zapisać", () => {
    otworz(PONIEDZIALEK, { type: "e" });
    dodaj();
    expect(screen.getByText(/Zmiany nakładają się w godzinach 0?8:00–16:00/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz dzień" })).toBeEnabled();
    zapisz();
    expect(drugaZapisana()).toEqual({ type: "b" });
  });

  it("usunięcie zapisuje się od razu, a „Cofnij” oddaje drugą zmianę i jej pola", () => {
    setDayEntry(PONIEDZIALEK, { type: "e" }, { type: "b", note: "zlecenie" });
    otworz(PONIEDZIALEK);
    fireEvent.click(screen.getByRole("button", { name: "Usuń drugą zmianę" }));
    expect(drugaZapisana()).toBeUndefined();
    expect(zapisany(PONIEDZIALEK)).toEqual({ type: "e" });
    expect(screen.queryByRole("region", { name: "Druga zmiana" })).toBeNull();
    expect(screen.getByRole("button", { name: "Dodaj drugą zmianę" })).toHaveFocus();
    act(() => vi.mocked(toastWithUndo).mock.lastCall![1]());
    expect(drugaZapisana()).toEqual({ type: "b", note: "zlecenie" });
    expect(druga().getByLabelText("Notatka do drugiej zmiany")).toHaveValue("zlecenie");
  });

  it("zapis okna otwartego bez drugiej zmiany nie kasuje tej, która doszła z innego urządzenia", () => {
    otworz(PONIEDZIALEK, { type: "e" });
    act(() => setDayEntry(secondShiftKey(PONIEDZIALEK), { type: "b" }));
    fireEvent.change(screen.getByLabelText("Notatka"), { target: { value: "ok" } });
    zapisz();
    expect(zapisany(PONIEDZIALEK)).toEqual({ type: "e", note: "ok" });
    expect(drugaZapisana()).toEqual({ type: "b" });
  });

  it("„Wolne” przy pierwszej zostawia drugą jako jedyną zmianę dnia", () => {
    setDayEntry(PONIEDZIALEK, { type: "e" }, { type: "b" });
    otworz(PONIEDZIALEK);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Zmiana" })).getByRole("radio", { name: "Wolne" }));
    zapisz();
    expect(zapisany(PONIEDZIALEK)).toEqual({ type: "b" });
    expect(drugaZapisana()).toBeUndefined();
  });
});
