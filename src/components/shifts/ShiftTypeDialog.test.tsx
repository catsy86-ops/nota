import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast, Toaster } from "sonner";
import { saveShiftType, setDayEntry, shiftStore, type ShiftType } from "@/lib/shifts";
import { yjsStore } from "@/lib/yjsStore";
import { ShiftTypeDialog } from "./ShiftTypeDialog";

const RANNA: ShiftType = { id: "s-ranna", name: "Ranna", short: "R", color: "#fb923c", start: "06:00", end: "14:00", breakMin: 15, kind: "work" };

function otworz(type: ShiftType | null = null) {
  const props = { onOpenChange: vi.fn(), onSaved: vi.fn(), onDeleted: vi.fn() };
  render(<><ShiftTypeDialog open type={type} {...props} /><Toaster /></>);
  return props;
}

const wpisz = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const zapisz = () => screen.getByRole("button", { name: "Zapisz rodzaj" });
const wMagazynie = (name: string) => shiftStore.get().types.find((t) => t.name === name);

beforeEach(async () => { await yjsStore.resetForTests(); });
afterEach(async () => {
  toast.dismiss();
  cleanup();
  await yjsStore.resetForTests();
});

describe("ShiftTypeDialog — nowy rodzaj zmiany", () => {
  it("bez nazwy nie da się zapisać i widać dlaczego", () => {
    otworz();
    expect(zapisz()).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Podaj nazwę rodzaju zmiany.");
  });

  it("zapisuje rodzaj z przerwą i stawką po przecinku; pusty skrót to pierwsza litera nazwy", () => {
    const { onSaved, onOpenChange } = otworz();
    wpisz("Nazwa", " serwis ");
    wpisz("Od", "07:30");
    wpisz("Do", "15:30");
    wpisz("Przerwa", "30");
    wpisz(/Stawka za godzinę/, "42,50");
    expect(screen.getByText("7 h 30 min")).toBeInTheDocument();
    fireEvent.click(zapisz());
    expect(wMagazynie("serwis")).toMatchObject({ short: "S", start: "07:30", end: "15:30", breakMin: 30, kind: "work", rate: 42.5 });
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ name: "serwis" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("ta sama godzina początku i końca blokuje zapis", () => {
    otworz();
    wpisz("Nazwa", "Doba");
    wpisz("Do", "08:00");
    expect(zapisz()).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/muszą się różnić/);
  });

  it("nocna zmiana mówi „+1 dzień”, a ponad 16 h ostrzega", () => {
    otworz();
    wpisz("Od", "22:00");
    wpisz("Do", "06:00");
    expect(screen.getByText(/koniec następnego dnia/)).toBeInTheDocument();
    wpisz("Do", "21:00");
    expect(screen.getByText(/Zmiana dłuższa niż 16 h/)).toBeInTheDocument();
  });

  it("przerwa z godziną spoza zmiany jest błędem i blokuje zapis", () => {
    otworz();
    wpisz("Nazwa", "Ranna");
    wpisz("Przerwa", "30");
    wpisz(/Przerwa od/, "20:00");
    expect(screen.getByText("Przerwa musi się zmieścić w godzinach zmiany.")).toBeInTheDocument();
    expect(zapisz()).toBeDisabled();
    wpisz(/Przerwa od/, "12:00");
    fireEvent.click(zapisz());
    expect(wMagazynie("Ranna")).toMatchObject({ breakMin: 30, breakAt: "12:00" });
  });

  it("nazwa „Wolne” podpowiada dzień wolny; po wybraniu znikają godziny i stawka", () => {
    otworz();
    wpisz("Nazwa", "Wolne za sobotę");
    expect(screen.getByText(/To dzień wolny\? Wybierz „Wolne”/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Wolne" }));
    expect(screen.queryByLabelText("Od")).toBeNull();
    expect(screen.queryByLabelText(/Stawka za godzinę/)).toBeNull();
    fireEvent.click(zapisz());
    expect(wMagazynie("Wolne za sobotę")).toMatchObject({ dayOff: true });
  });

  it("nieobecność zapisuje się z rodzajem (L4), bez stawki wpisanej wcześniej", () => {
    otworz();
    wpisz("Nazwa", "Chorobowe");
    wpisz(/Stawka za godzinę/, "50");
    fireEvent.click(screen.getByRole("radio", { name: "Nieobecność" }));
    fireEvent.click(screen.getByRole("radio", { name: "L4" }));
    fireEvent.click(zapisz());
    expect(wMagazynie("Chorobowe")).toMatchObject({ kind: "absence", absenceKind: "sick" });
    expect(wMagazynie("Chorobowe")?.rate).toBeUndefined();
  });
});

describe("ShiftTypeDialog — edycja i usuwanie", () => {
  it("nowe godziny obowiązują od dziś: przeszłe dni zachowują stare", () => {
    saveShiftType(RANNA);
    setDayEntry("2020-01-07", { type: RANNA.id });
    otworz(shiftStore.get().types.find((t) => t.id === RANNA.id)!);
    expect(screen.getByRole("dialog", { name: "Edytuj rodzaj zmiany" })).toBeInTheDocument();
    wpisz("Od", "07:00");
    expect(screen.getByText(/Nowe godziny od dziś/)).toBeInTheDocument();
    fireEvent.click(zapisz());
    expect(wMagazynie("Ranna")?.start).toBe("07:00");
    expect(shiftStore.get().days["2020-01-07"].hours).toMatchObject({ start: "06:00", end: "14:00" });
  });

  it("nieużywany rodzaj usuwa się od razu", () => {
    saveShiftType(RANNA);
    const { onDeleted } = otworz(RANNA);
    fireEvent.click(screen.getByRole("button", { name: "Usuń rodzaj" }));
    expect(wMagazynie("Ranna")).toBeUndefined();
    expect(onDeleted).toHaveBeenCalledOnce();
  });

  it("rodzaj użyty w grafiku pyta drugi raz, a „Cofnij” przywraca go razem z dniami", async () => {
    saveShiftType(RANNA);
    setDayEntry("2030-06-03", { type: RANNA.id });
    setDayEntry("2030-06-04", { type: RANNA.id, note: "z Kasią" });
    otworz(RANNA);
    fireEvent.click(screen.getByRole("button", { name: "Usuń rodzaj" }));
    expect(wMagazynie("Ranna")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Usunąć z 2 dniami?" }));
    expect(wMagazynie("Ranna")).toBeUndefined();
    expect(shiftStore.get().days).toEqual({});

    fireEvent.click(await screen.findByRole("button", { name: "Cofnij", hidden: true }));
    await waitFor(() => expect(wMagazynie("Ranna")).toBeDefined());
    expect(shiftStore.get().days["2030-06-04"]).toMatchObject({ type: RANNA.id, note: "z Kasią" });
  });
});
