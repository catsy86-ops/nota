import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { format } from "date-fns";
import { readEveningNudgeTime, setDayShift, setHourlyRate, shiftStore, useShifts, writeEveningNudgeTime } from "@/lib/shifts";
import { yjsStore } from "@/lib/yjsStore";
import { ShiftSettingsDialog } from "./ShiftSettingsDialog";

function Okno() {
  return <ShiftSettingsDialog open onOpenChange={() => {}} settings={useShifts()} />;
}

const wpisz = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const wybierz = (label: string, option: string) => {
  const pole = screen.getByLabelText<HTMLSelectElement>(label);
  const o = Array.from(pole.options).find((x) => x.textContent === option);
  if (!o) throw new Error(`Brak opcji „${option}” w „${label}”`);
  fireEvent.change(pole, { target: { value: o.value } });
};

beforeEach(async () => { await yjsStore.resetForTests(); });
afterEach(async () => {
  cleanup();
  writeEveningNudgeTime(null);
  await yjsStore.resetForTests();
});

describe("ShiftSettingsDialog — ustawienia zapisują się od razu", () => {
  it("stawka przyjmuje przecinek; błędny tekst zostawia poprzednią i mówi, co wpisać", () => {
    render(<Okno />);
    const pole = screen.getByLabelText(/^Stawka za godzinę/);
    fireEvent.focus(pole);
    wpisz(/^Stawka za godzinę/, "32,50");
    expect(shiftStore.get().hourlyRate).toBe(32.5);
    wpisz(/^Stawka za godzinę/, "trzydzieści");
    expect(shiftStore.get().hourlyRate).toBe(32.5);
    expect(pole).toBeInvalid();
    expect(pole).toHaveAccessibleDescription("Wpisz kwotę, np. 32,50");
  });

  it("podwyżka zostawia minione miesiące ze starą stawką, a jej koniec można przesunąć", () => {
    const now = new Date();
    const month = (back: number) => format(new Date(now.getFullYear(), now.getMonth() - back, 1), "yyyy-MM");
    for (const back of [0, 1, 2]) setDayShift(`${month(back)}-10`, "e");
    setHourlyRate(30);
    render(<Okno />);
    expect(screen.queryByTestId("past-rates")).toBeNull();
    fireEvent.focus(screen.getByLabelText(/^Stawka za godzinę/));
    for (const v of ["3", "", "4", "40"]) wpisz(/^Stawka za godzinę/, v);
    expect(shiftStore.get()).toMatchObject({ hourlyRate: 40, rateUntil: { [month(1)]: 30 } });
    fireEvent.change(screen.getByLabelText(/^Do kiedy stawka 30/), { target: { value: month(2) } });
    expect(shiftStore.get().rateUntil).toEqual({ [month(2)]: 30 });
    fireEvent.click(screen.getByRole("button", { name: /^Usuń stawkę 30/ }));
    expect(shiftStore.get().rateUntil).toBeUndefined();
  });

  it("pierwsza stawka nie zostawia w minionych miesiącach samej pierwszej cyfry", () => {
    const now = new Date();
    setDayShift(format(new Date(now.getFullYear(), now.getMonth() - 1, 10), "yyyy-MM-dd"), "e");
    setHourlyRate(0);
    render(<Okno />);
    fireEvent.focus(screen.getByLabelText(/^Stawka za godzinę/));
    for (const v of ["4", "45"]) wpisz(/^Stawka za godzinę/, v);
    expect(shiftStore.get().hourlyRate).toBe(45);
    expect(shiftStore.get().rateUntil).toBeUndefined();
  });

  it("dodatek nocny to osobna kwota", () => {
    render(<Okno />);
    fireEvent.focus(screen.getByLabelText(/^Dodatek nocny/));
    wpisz(/^Dodatek nocny/, "8");
    expect(shiftStore.get()).toMatchObject({ nightRate: 8, hourlyRate: 0 });
  });

  it("niepełny etat odsłania granicę nadgodzin", () => {
    render(<Okno />);
    expect(screen.queryByLabelText("Nadgodziny ponad")).toBeNull();
    fireEvent.change(screen.getByLabelText("Wymiar etatu"), { target: { value: "0.5" } });
    expect(shiftStore.get().fte).toBe(0.5);
    expect(screen.getByLabelText("Nadgodziny ponad")).toBeInTheDocument();
  });

  it("okres dłuższy niż miesiąc pyta, od którego miesiąca się zaczyna", () => {
    render(<Okno />);
    expect(screen.queryByLabelText("Okresy zaczynają się od")).toBeNull();
    fireEvent.change(screen.getByLabelText("Okres rozliczeniowy"), { target: { value: "3" } });
    wybierz("Okresy zaczynają się od", "luty");
    expect(shiftStore.get()).toMatchObject({ settlementMonths: 3, settlementStart: 1 });
  });

  it("urlop: skróty 20 i 26 dni albo własna liczba; pusta i trzycyfrowa nie nadpisują", () => {
    render(<Okno />);
    fireEvent.click(screen.getByRole("button", { name: "26" }));
    expect(shiftStore.get().leaveDays).toBe(26);
    expect(screen.getByRole("button", { name: "26" })).toHaveAttribute("aria-pressed", "true");
    const pole = screen.getByLabelText(/Roczny wymiar urlopu/);
    fireEvent.focus(pole);
    fireEvent.change(pole, { target: { value: "13" } });
    expect(shiftStore.get().leaveDays).toBe(13);
    fireEvent.change(pole, { target: { value: "" } });
    fireEvent.change(pole, { target: { value: "130" } });
    expect(shiftStore.get().leaveDays).toBe(13);
    fireEvent.blur(pole);
    expect(pole).toHaveValue(13);
  });

  it("alarm da się wyłączyć, a wieczorne przypomnienie zapisuje się na tym urządzeniu", () => {
    render(<Okno />);
    wybierz("Alarm przed zmianą", "Wyłączony");
    expect(shiftStore.get().alarmBeforeMin).toBe(0);
    const pole = screen.getByLabelText<HTMLSelectElement>("Przypomnienie o jutrzejszej zmianie");
    const godzina = pole.options[1].value;
    fireEvent.change(pole, { target: { value: godzina } });
    expect(readEveningNudgeTime()).toBe(godzina);
    wybierz("Przypomnienie o jutrzejszej zmianie", "Wyłączone");
    expect(readEveningNudgeTime()).toBeNull();
  });
});
