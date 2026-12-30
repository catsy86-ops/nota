import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { favoriteId, type DietGoals, type Meal, type MealFavorite } from "@/lib/diet/model";
import { localDayKey } from "@/lib/dayDone";
import { addDaysToKey } from "@/lib/week";
import { setFeature } from "@/lib/featureFlags";

// Magazyn diety podmieniamy atrapą: test sprawdza sekcję, nie Yjs.
const { fixture, addMealMock, setGoalsMock, removeMock, pinMock, unpinMock, editMock } = vi.hoisted(() => ({
  editMock: vi.fn((_id?: unknown, _t?: unknown): (() => void) | null => () => {}),
  fixture: { meals: [] as Meal[], goals: {} as DietGoals, weights: [] as { day: string; kg: number; created: number }[], favorites: [] as MealFavorite[] },
  pinMock: vi.fn((_t?: unknown) => ({})),
  unpinMock: vi.fn((_id?: unknown) => null),
  addMealMock: vi.fn(),
  setGoalsMock: vi.fn(),
  removeMock: vi.fn((_id?: unknown) => null),
}));
vi.mock("@/lib/diet/store", () => ({
  useMeals: () => fixture.meals,
  useDietGoals: () => fixture.goals,
  addMeal: (input: unknown) => addMealMock(input),
  removeMeal: (id: unknown) => removeMock(id),
  restoreMeal: vi.fn(),
  setDietGoals: (g: unknown) => setGoalsMock(g),
  useMealFavorites: () => fixture.favorites,
  pinMeal: (t: unknown) => pinMock(t),
  unpinMeal: (id: unknown) => unpinMock(id),
  repinMeal: vi.fn(),
  editFavorite: (id: unknown, t: unknown) => editMock(id, t),
}));

vi.mock("@/lib/weight/store", () => ({ useWeights: () => fixture.weights }));

import { DietSection } from "./DietSection";

afterEach(() => {
  cleanup();
  fixture.meals = [];
  fixture.goals = {};
  fixture.weights = [];
  fixture.favorites = [];
  pinMock.mockClear();
  unpinMock.mockClear();
  addMealMock.mockReset();
  setGoalsMock.mockReset();
});

const today = () => localDayKey();
const meal = (id: string, over: Partial<Meal> = {}): Meal => ({ id, day: today(), text: id, created: 1, ...over });

describe("DietSection", () => {
  it("bez posiłków mówi to wprost", () => {
    render(<DietSection />);
    expect(screen.getByText("Dziś bez posiłków. Dodaj pierwszy poniżej.")).toBeTruthy();
  });

  it("sumuje dzień i pokazuje, ile posiłków nie ma kalorii", () => {
    fixture.meals = [meal("Owsianka", { time: "08:00", kcal: 450, protein: 15 }), meal("Kefir", { time: "10:00", protein: 10 })];
    fixture.goals = { kcal: 2400 };
    render(<DietSection />);
    const summary = screen.getByTestId("diet-summary");
    expect(within(summary).getByText("450 kcal", { exact: false })).toBeTruthy();
    expect(within(summary).getByText("z 2400 kcal", { exact: false })).toBeTruthy();
    expect(within(summary).getByText("1 posiłek bez kalorii")).toBeTruthy();
    expect(within(summary).getByText("25 g", { exact: false })).toBeTruthy();
  });

  it("dodawanie posiłku wysyła opis i liczby", () => {
    addMealMock.mockReturnValue({ id: "m1" });
    render(<DietSection />);
    fireEvent.change(screen.getByRole("textbox", { name: "Co zjedzono" }), { target: { value: "Kurczak z ryżem" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Kalorie (kcal)" }), { target: { value: "600" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Białko (g)" }), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj posiłek" }));
    expect(addMealMock).toHaveBeenCalledWith(expect.objectContaining({ text: "Kurczak z ryżem", kcal: 600, protein: 45 }));
  });

  it("pole „Dzień”: domyślnie dziś, „Wczoraj” zapisuje na wczorajszy dzień i wraca do „Dziś” (2.5)", () => {
    addMealMock.mockReturnValue({ id: "m1" });
    render(<DietSection />);
    const dayGroup = screen.getByRole("group", { name: "Dzień posiłku" });
    expect(within(dayGroup).getByRole("button", { name: "Dziś" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.change(screen.getByRole("textbox", { name: "Co zjedzono" }), { target: { value: "Kolacja" } });
    fireEvent.click(within(dayGroup).getByRole("button", { name: "Wczoraj" }));
    fireEvent.click(screen.getByRole("button", { name: "Dodaj posiłek" }));
    expect(addMealMock).toHaveBeenCalledWith(expect.objectContaining({ text: "Kolacja", day: addDaysToKey(today(), -1) }));
    expect(within(dayGroup).getByRole("button", { name: "Dziś" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("nie-liczba w polu kalorii blokuje zapis", () => {
    render(<DietSection />);
    fireEvent.change(screen.getByRole("textbox", { name: "Co zjedzono" }), { target: { value: "Coś" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Kalorie (kcal)" }), { target: { value: "dużo" } });
    expect((screen.getByRole("button", { name: "Dodaj posiłek" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("textbox", { name: "Kalorie (kcal)" }).getAttribute("aria-invalid")).toBe("true");
  });

  it("zapis celów wysyła liczby, puste pole to brak celu", () => {
    render(<DietSection />);
    fireEvent.change(screen.getByRole("textbox", { name: "Cel kalorii (kcal)" }), { target: { value: "2200" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz cele" }));
    expect(setGoalsMock).toHaveBeenCalledWith({ kcal: 2200, protein: undefined });
  });
  it("O6: nietknięty cel zapisuje się bieżący, także zmieniony w tym czasie na drugim urządzeniu", () => {
    fixture.goals = { kcal: 2000, protein: 100 };
    const { rerender } = render(<DietSection />);
    fixture.goals = { kcal: 2000, protein: 150 };
    rerender(<DietSection />);
    fireEvent.change(screen.getByRole("textbox", { name: "Cel kalorii (kcal)" }), { target: { value: "2200" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz cele" }));
    expect(setGoalsMock).toHaveBeenCalledWith({ kcal: 2200, protein: 150 });
  });

  it("O9: posiłek dostaje godzinę zapisu, nie otwarcia ekranu; wybrana ręcznie zostaje", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      addMealMock.mockReturnValue({ id: "m1" });
      vi.setSystemTime(new Date(2026, 9, 14, 7, 0));
      render(<DietSection />);
      const add = () => {
        fireEvent.change(screen.getByRole("textbox", { name: "Co zjedzono" }), { target: { value: "Obiad" } });
        fireEvent.click(screen.getByRole("button", { name: "Dodaj posiłek" }));
      };
      vi.setSystemTime(new Date(2026, 9, 14, 13, 30));
      add();
      expect(addMealMock).toHaveBeenLastCalledWith(expect.objectContaining({ time: "13:30" }));
      fireEvent.change(screen.getByLabelText("Godzina posiłku"), { target: { value: "12:15" } });
      add();
      expect(addMealMock).toHaveBeenLastCalledWith(expect.objectContaining({ time: "12:15" }));
    } finally { vi.useRealTimers(); }
  });

  it("pigułka ostatniego posiłku wypełnia opis, kcal i białko (2.4)", () => {
    fixture.meals = [meal("Owsianka", { kcal: 450, protein: 15, created: 2 }), meal("Kefir", { created: 1 })];
    render(<DietSection />);
    const recent = screen.getByTestId("diet-recent");
    fireEvent.click(within(recent).getByRole("button", { name: /Owsianka/ }));
    expect((screen.getByLabelText("Co zjedzono") as HTMLInputElement).value).toBe("Owsianka");
    expect((screen.getByLabelText("Kalorie (kcal)") as HTMLInputElement).value).toBe("450");
    expect((screen.getByLabelText("Białko (g)") as HTMLInputElement).value).toBe("15");
    expect(addMealMock).not.toHaveBeenCalled();
  });

  it("„Powtórz wczoraj” dodaje wczorajsze posiłki na dziś z ich godzinami (2.4)", () => {
    const yesterday = addDaysToKey(today(), -1);
    fixture.meals = [meal("Jajecznica", { day: yesterday, time: "08:00", kcal: 300 }), meal("Zupa", { day: yesterday, time: "14:00" })];
    addMealMock.mockImplementation((input: { text: string }) => ({ id: `new-${input.text}`, day: today(), text: input.text, created: 9 }));
    render(<DietSection />);
    fireEvent.click(screen.getByRole("button", { name: /Powtórz wczoraj · 2 posiłki/ }));
    expect(addMealMock).toHaveBeenCalledTimes(2);
    expect(addMealMock).toHaveBeenNthCalledWith(1, { text: "Jajecznica", day: today(), time: "08:00", kcal: 300 });
    expect(addMealMock).toHaveBeenNthCalledWith(2, { text: "Zupa", day: today(), time: "14:00" });
  });

  it("CW5: „Powtórz wczoraj” liczy i dodaje tylko brakujące, a gdy nic nie brakuje — znika", () => {
    const yesterday = addDaysToKey(today(), -1);
    fixture.meals = [meal("a", { day: yesterday, text: "Kawa" }), meal("b", { day: yesterday, text: "Zupa" }), meal("c", { text: "kawa " })];
    const { rerender } = render(<DietSection />);
    fireEvent.click(screen.getByRole("button", { name: /Powtórz wczoraj · 1 posiłek/ }));
    expect(addMealMock.mock.calls).toEqual([[{ text: "Zupa", day: today() }]]);
    fixture.meals = [...fixture.meals, meal("d", { text: "Zupa" })];
    rerender(<DietSection />);
    expect(screen.queryByRole("button", { name: /Powtórz wczoraj/ })).toBeNull();
  });

  it("CW5: „Popraw ulubione” otwiera poprawkę zamiast zapisywać posiłek", () => {
    fixture.favorites = [{ id: "f-1", text: "Owsianka", kcal: 350, protein: 12.5, created: 1 }];
    render(<DietSection />);
    fireEvent.click(screen.getByRole("button", { name: "Popraw ulubione" }));
    fireEvent.click(screen.getByRole("button", { name: "Popraw Owsianka" }));
    expect(addMealMock).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Białko ulubionego (g)") as HTMLInputElement).value).toBe("12,5");
    fireEvent.change(screen.getByLabelText("Kalorie ulubionego (kcal)"), { target: { value: "400" } });
    fireEvent.keyDown(screen.getByLabelText("Kalorie ulubionego (kcal)"), { key: "Enter" });
    expect(editMock).toHaveBeenCalledWith("f-1", { text: "Owsianka", kcal: 400, protein: 12.5 });
    expect(screen.queryByTestId("favorite-edit")).toBeNull();
  });

  it("bez wczorajszych posiłków nie ma „Powtórz wczoraj”", () => {
    fixture.meals = [meal("Dzisiejszy")];
    render(<DietSection />);
    expect(screen.queryByRole("button", { name: /Powtórz wczoraj/ })).toBeNull();
  });
});

describe("DietSection — C4.4 średnia i C4.3 białko z masy", () => {
  it("średnia z dni z wpisami wobec celu, nad listą 7 dni", () => {
    fixture.meals = [meal("a", { kcal: 2000, protein: 100 }), meal("b", { day: addDaysToKey(today(), -2), kcal: 2400, protein: 140 })];
    fixture.goals = { kcal: 2400, protein: 150 };
    render(<DietSection />);
    expect(screen.getByTestId("diet-average").textContent).toBe("Średnio 2200 kcal, cel 2400 · 120 g białka, cel 150 g — z 2 dni z wpisami");
  });

  it("zakres białka z ostatniego ważenia i „Przyjmij” zapisuje środek jako cel", () => {
    fixture.weights = [{ day: "2026-11-01", kg: 90, created: 1 }, { day: "2026-11-20", kg: 80, created: 2 }];
    fixture.goals = { kcal: 2400 };
    render(<DietSection />);
    expect(screen.getByTestId("protein-from-weight").textContent).toContain("Przy masie 80 kg: 128–176 g białka dziennie");
    fireEvent.click(screen.getByRole("button", { name: "Przyjmij 144 g" }));
    expect(setGoalsMock).toHaveBeenCalledWith({ kcal: 2400, protein: 144 });
  });

  it("bez ważenia nie ma podpowiedzi białka", () => {
    render(<DietSection />);
    expect(screen.queryByTestId("protein-from-weight")).toBeNull();
  });
});

describe("DietSection — ulubione (C4.1)", () => {
  it("gwiazdka przy posiłku przypina opis z wartościami", () => {
    fixture.meals = [meal("Kefir", { kcal: 120, protein: 10 })];
    render(<DietSection />);
    const star = screen.getByRole("button", { name: "Ulubiony: Kefir" });
    expect(star.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(star);
    expect(pinMock).toHaveBeenCalledWith({ text: "Kefir", kcal: 120, protein: 10 });
  });

  it("przypięty: gwiazdka wciśnięta, drugi klik odpina; pigułka zapisuje od razu i znika z ostatnich", () => {
    fixture.meals = [meal("Kefir", { kcal: 120 })];
    fixture.favorites = [{ id: favoriteId("Kefir"), text: "Kefir", kcal: 120, created: 1 }];
    addMealMock.mockReturnValue({ id: "m-new", text: "Kefir", day: today(), created: 2 });
    render(<DietSection />);
    const star = screen.getByRole("button", { name: "Ulubiony: Kefir" });
    expect(star.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByTestId("diet-recent")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Zapisz Kefir" }));
    expect(addMealMock).toHaveBeenCalledWith(expect.objectContaining({ text: "Kefir", kcal: 120 }));
    fireEvent.click(star);
    expect(unpinMock).toHaveBeenCalledWith(favoriteId("Kefir"));
  });

  it("× przy pigułce odpina", () => {
    fixture.favorites = [{ id: "f-1", text: "Owsianka", created: 1 }];
    render(<DietSection />);
    fireEvent.click(within(screen.getByTestId("diet-favorites")).getByRole("button", { name: "Odepnij: Owsianka" }));
    expect(unpinMock).toHaveBeenCalledWith("f-1");
  });
});

describe("C4.5 etykieta ze zdjęcia", () => {
  afterEach(() => setFeature("labelOcr", false));

  it("przycisk jest tylko przy włączonej fladze", () => {
    const { unmount } = render(<DietSection />);
    expect(screen.queryByRole("button", { name: "Etykieta ze zdjęcia" })).toBeNull();
    unmount();
    setFeature("labelOcr", true);
    render(<DietSection />);
    expect(screen.getByRole("button", { name: "Etykieta ze zdjęcia" })).toBeTruthy();
  });
});
