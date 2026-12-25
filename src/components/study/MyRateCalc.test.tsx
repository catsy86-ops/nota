import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toastMock = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));

import { MyRateCalc } from "./MyRateCalc";
import { DEFAULT_RATE_INPUT, rateInputStore } from "@/lib/study/myRate";
import { addPricingItem } from "@/lib/pricing";
import { getPricing, setPricing } from "@/lib/study/pricingStore";
import { saveSiteCard } from "@/lib/study/store";
import { getStudy, siteDirectoryOf } from "@/lib/study/studyProjection";
import type { SiteInfo } from "@/lib/study/sites";
import { yjsStore } from "@/lib/yjsStore";

const field = (name: RegExp) => screen.getByLabelText(name) as HTMLInputElement;
const type = (name: RegExp, value: string) => fireEvent.change(field(name), { target: { value } });
const result = () => screen.getByTestId("my-rate-result");

beforeEach(async () => {
  await yjsStore.resetForTests();
  act(() => rateInputStore.set(DEFAULT_RATE_INPUT));
  toastMock.mockClear();
});
afterEach(cleanup);

describe("MyRateCalc", () => {
  it("średnia z GUS wchodzi dopiero po stuknięciu i mówi, kogo dotyczy", () => {
    render(<MyRateCalc trade="elektryk" />);
    expect(field(/Twój zarobek/).value).toBe("");
    expect(result()).toHaveTextContent("—");
    expect(screen.getByText(/GUS, październik 2024: elektrycy budowlani.*nie cena usługi/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("my-rate-gus"));
    expect(field(/Twój zarobek/).value).toBe("45,05");
    expect(result()).toHaveTextContent("Sam koszt godziny54,28");
    expect(screen.getByText(/Nie obejmuje kosztów firmy ani czasu/)).toBeInTheDocument();
  });

  it("pełny rachunek pokazuje kroki, zapamiętuje pola i dopisuje do cennika jedną pozycję zł/h", () => {
    const { unmount } = render(<MyRateCalc trade="hydraulik" />);
    type(/Twój zarobek/, "45");
    type(/Koszty firmy/, "2000");
    type(/Praca w miesiącu/, "160");
    type(/Z tego płaci klient/, "120");
    expect(result()).toHaveTextContent("Stawka dla klienta88,95");
    expect(screen.getByTestId("my-rate-steps")).toHaveTextContent("120 z 160");
    fireEvent.click(screen.getByRole("button", { name: "Dodaj do cennika" }));
    expect(getPricing().items).toEqual([expect.objectContaining({ name: "Robocizna", price: 88.95, unit: "h" })]);
    unmount();

    render(<MyRateCalc trade="hydraulik" />);
    expect(field(/Koszty firmy/).value).toBe("2000");
    type(/Twój zarobek/, "50");
    fireEvent.click(screen.getByRole("button", { name: "Dodaj do cennika" }));
    expect(getPricing().items).toHaveLength(1);
    expect(getPricing().items[0].price).toBe(96.99);
  });

  it("kwota ponad limit cennika nie nadpisuje dobrej pozycji", () => {
    render(<MyRateCalc trade="hydraulik" />);
    type(/Twój zarobek/, "45");
    fireEvent.click(screen.getByRole("button", { name: "Dodaj do cennika" }));
    type(/Koszty firmy/, "9000000");
    type(/Praca w miesiącu/, "700");
    type(/Z tego płaci klient/, "0,5");
    fireEvent.click(screen.getByRole("button", { name: "Dodaj do cennika" }));
    expect(toastMock.error).toHaveBeenCalledWith(expect.stringMatching(/najwyżej/));
    expect(getPricing().items).toEqual([expect.objectContaining({ price: 54.22 })]);
  });

  it("„Cofnij” zdejmuje tylko własną pozycję — ta dodana w międzyczasie na drugim urządzeniu zostaje", () => {
    render(<MyRateCalc trade="hydraulik" />);
    type(/Twój zarobek/, "45");
    fireEvent.click(screen.getByRole("button", { name: "Dodaj do cennika" }));
    act(() => setPricing(addPricingItem(getPricing(), "Malowanie", 25, "ogólny", "m²")));
    const undo = toastMock.mock.calls.at(-1)![1].action.onClick as () => void;
    act(() => undo());
    expect(getPricing().items.map((i) => i.name)).toEqual(["Malowanie"]);
  });

  it("literówka i więcej płatnych godzin niż przepracowanych wstrzymują wynik zamiast liczyć z reszty", () => {
    render(<MyRateCalc trade="hydraulik" />);
    type(/Twój zarobek/, "45");
    type(/Koszty firmy/, "2k");
    expect(field(/Koszty firmy/)).toHaveAttribute("aria-invalid", "true");
    expect(result()).toHaveTextContent("—");
    type(/Koszty firmy/, "");
    type(/Praca w miesiącu/, "100");
    type(/Z tego płaci klient/, "120");
    expect(result()).toHaveTextContent("—");
    expect(screen.getByRole("note")).toHaveTextContent("za więcej godzin");
    expect(screen.getByTestId("my-rate-use")).toBeDisabled();
  });

  it("w rozliczeniu ustawia stawkę tej budowy", () => {
    act(() => { saveSiteCard("s1", { name: "Lipowa 5", address: "", investor: "" }); });
    const saved = () => siteDirectoryOf(getStudy()).find((s) => s.id === "s1") as SiteInfo;
    render(<MyRateCalc trade="hydraulik" site={saved()} />);
    type(/Twój zarobek/, "45");
    fireEvent.click(screen.getByRole("button", { name: "Ustaw jako stawkę budowy" }));
    expect(saved().rate).toBe(54.22);
    expect(getPricing().items).toEqual([]);
  });
});
