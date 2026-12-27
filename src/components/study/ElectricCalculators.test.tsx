import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { BoardModulesCalc, CableLengthCalc, CableSizeCalc, HomePowerCalc, LoopCalc, VoltageDropCalc } from "./ElectricCalculators";

const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

afterEach(() => {
  cleanup();
});

describe("VoltageDropCalc — spadek napięcia", () => {
  const open = () => {
    render(<VoltageDropCalc />);
    return within(screen.getByRole("region", { name: "Spadek napięcia" }));
  };

  it("puste pola dają „—”, a granica i założenia są widoczne od razu", () => {
    const calc = open();
    expect(calc.getByTestId("calc-vdrop-volts")).toHaveTextContent("—");
    expect(calc.getByTestId("calc-vdrop-percent")).toHaveTextContent("—");
    expect(calc.getByText(/3% oświetlenie, 5% pozostałe/)).toBeInTheDocument();
    expect(calc.getByText(/0,0225 Ω·mm²\/m.*20 °C.*44,4/)).toBeInTheDocument();
    expect(calc.getByText(/załącznik G/)).toBeInTheDocument();
  });

  it("moc, długość i przekrój dają spadek w V i %", () => {
    const calc = open();
    type(calc.getByRole("textbox", { name: "Moc [W]" }), "2300");
    type(calc.getByRole("textbox", { name: "Długość trasy [m]" }), "20");
    // 2300 W / 230 V = 10 A; 2 × 0,0225 × 20 × 10 / 2,5 = 3,6 V = 1,57%
    expect(calc.getByTestId("calc-vdrop-volts")).toHaveTextContent("3,6V");
    expect(calc.getByTestId("calc-vdrop-percent")).toHaveTextContent("1,57%");
    expect(calc.queryByRole("note")).toBeNull();
  });

  it("aluminium zmienia wynik i pokazaną przewodność", () => {
    const calc = open();
    type(calc.getByRole("textbox", { name: "Moc [W]" }), "2300");
    type(calc.getByRole("textbox", { name: "Długość trasy [m]" }), "20");
    type(calc.getByRole("combobox", { name: "Żyła" }), "al");
    // 2 × 0,036 × 20 × 10 / 2,5 = 5,76 V
    expect(calc.getByTestId("calc-vdrop-volts")).toHaveTextContent("5,76V");
    expect(calc.getByText(/0,036 Ω·mm²\/m.*27,8/)).toBeInTheDocument();
  });

  it("z prądu, 3-faz: osobne pole, spadek między fazami względem 400 V", () => {
    const calc = open();
    type(calc.getByRole("textbox", { name: "Moc [W]" }), "2300");
    fireEvent.click(calc.getByRole("button", { name: "Z prądu" }));
    fireEvent.click(calc.getByRole("button", { name: "3-faz 400 V" }));
    // Moc nie przechodzi do pola prądu.
    expect(calc.getByRole("textbox", { name: "Prąd [A]" })).toHaveValue("");
    type(calc.getByRole("textbox", { name: "Prąd [A]" }), "16");
    type(calc.getByRole("textbox", { name: "Długość trasy [m]" }), "30");
    type(calc.getByRole("combobox", { name: "Przekrój [mm²]" }), "4");
    // √3 × 0,0225 × 30 × 16 / 4 = 4,68 V; / 400 V = 1,17%
    expect(calc.getByTestId("calc-vdrop-volts")).toHaveTextContent("Spadek między fazami4,68V");
    expect(calc.getByTestId("calc-vdrop-percent")).toHaveTextContent("Spadek względem 400 V1,17%");
  });

  it("powyżej 3% i powyżej 5% pojawia się podpowiedź", () => {
    const calc = open();
    type(calc.getByRole("textbox", { name: "Moc [W]" }), "2300");
    // 2 × 0,0225 × 40 × 10 / 2,5 = 7,2 V = 3,13%
    type(calc.getByRole("textbox", { name: "Długość trasy [m]" }), "40");
    expect(calc.getByRole("note")).toHaveTextContent("Więcej niż zalecane 3% dla oświetlenia");
    // 2 × 0,0225 × 70 × 10 / 2,5 = 12,6 V = 5,48%
    type(calc.getByRole("textbox", { name: "Długość trasy [m]" }), "70");
    expect(calc.getByRole("note")).toHaveTextContent("Więcej niż zalecane 5%");
    // Pusta linia zasilająca nie chowa ostrzeżenia o samym obwodzie.
    fireEvent.click(calc.getByRole("button", { name: "Linia zasilająca" }));
    expect(calc.getByRole("note")).toHaveTextContent("Więcej niż zalecane 5%");
  });

  it("linia zasilająca dolicza się w procentach, a bez jej danych suma to „—”", () => {
    const calc = open();
    type(calc.getByRole("textbox", { name: "Moc [W]" }), "2300");
    type(calc.getByRole("textbox", { name: "Długość trasy [m]" }), "20");
    fireEvent.click(calc.getByRole("button", { name: "Linia zasilająca" }));
    expect(calc.getByTestId("calc-vdrop-total")).toHaveTextContent("—");
    type(calc.getByRole("textbox", { name: "Linia zasilająca: Moc [W]" }), "20000");
    type(calc.getByRole("textbox", { name: "Linia zasilająca: Długość trasy [m]" }), "50");
    // 20 000 / (√3 × 400) = 28,87 A; √3 × 0,0225 × 50 × 28,87 / 10 = 5,625 V = 1,41%; razem 1,565 + 1,406 = 2,97%
    expect(calc.getByTestId("calc-vdrop-feeder")).toHaveTextContent("1,41%");
    expect(calc.getByTestId("calc-vdrop-total")).toHaveTextContent("2,97%");
    type(calc.getByRole("textbox", { name: "Linia zasilająca: Długość trasy [m]" }), "60");
    expect(calc.getByRole("note")).toHaveTextContent("3% dla oświetlenia");
    fireEvent.click(calc.getByRole("button", { name: "Usuń linię zasilającą" }));
    expect(calc.queryByTestId("calc-vdrop-total")).toBeNull();
    expect(calc.queryByRole("note")).toBeNull();
  });
});

describe("CableSizeCalc — przekrój i zabezpieczenie", () => {
  const open = () => {
    render(<CableSizeCalc />);
    return within(screen.getByRole("region", { name: "Przekrój i zabezpieczenie" }));
  };
  const warning = /nie uwzględnia temperatury innej niż 30 °C, spadku napięcia ani pętli zwarcia/;

  it("puste pole mocy daje „—”, a zastrzeżenie jest widoczne zawsze", () => {
    const calc = open();
    for (const id of ["calc-cable-ib", "calc-cable-breaker", "calc-cable-area", "calc-cable-iz"]) {
      expect(calc.getByTestId(id)).toHaveTextContent("—");
    }
    expect(calc.getByText(warning)).toHaveTextContent(/projekt albo elektryk z uprawnieniami/);
    type(calc.getByRole("textbox", { name: "Moc [W]" }), "3500");
    expect(calc.getByText(warning)).toBeInTheDocument();
  });

  it("3500 W, 1-faz: 16 A i 1,5 mm² w tynku, 2,5 mm² w izolacji ściany", () => {
    const calc = open();
    type(calc.getByRole("textbox", { name: "Moc [W]" }), "3500");
    // 3500 / 230 = 15,22 A → 16 A → C, 2 żyły: 1,5 mm² (19,5 A)
    expect(calc.getByTestId("calc-cable-ib")).toHaveTextContent("15,22A");
    expect(calc.getByTestId("calc-cable-breaker")).toHaveTextContent("16A");
    expect(calc.getByTestId("calc-cable-area")).toHaveTextContent("1,5mm²");
    expect(calc.getByTestId("calc-cable-iz")).toHaveTextContent("(C, 2 żyły obciążone)19,5A");
    // A2, 2 żyły: 1,5 mm² ma 14 A < 16 A → 2,5 mm² (18,5 A)
    fireEvent.click(calc.getByRole("button", { name: /w izolacji ściany/ }));
    expect(calc.getByTestId("calc-cable-area")).toHaveTextContent("2,5mm²");
    expect(calc.getByTestId("calc-cable-iz")).toHaveTextContent("18,5A");
  });

  it("3-faz liczy 3 żyły obciążone, a cos φ podnosi prąd", () => {
    const calc = open();
    fireEvent.click(calc.getByRole("button", { name: "3-faz 400 V" }));
    type(calc.getByRole("textbox", { name: "Moc [W]" }), "11000");
    // 11 000 / (√3 × 400) = 15,88 A → 16 A → C, 3 żyły: 1,5 mm² (17,5 A)
    expect(calc.getByTestId("calc-cable-ib")).toHaveTextContent("15,88A");
    expect(calc.getByTestId("calc-cable-iz")).toHaveTextContent("(C, 3 żyły obciążone)17,5A");
    // 15,877 / 0,8 = 19,85 A → 20 A → 2,5 mm² (24 A)
    type(calc.getByRole("textbox", { name: /Cos φ/ }), "0,8");
    expect(calc.getByTestId("calc-cable-ib")).toHaveTextContent("19,85A");
    expect(calc.getByTestId("calc-cable-breaker")).toHaveTextContent("20A");
    expect(calc.getByTestId("calc-cable-area")).toHaveTextContent("2,5mm²");
  });

  it("obwody razem zmniejszają obciążalność; wybór ułożenia tylko na ścianie", () => {
    const calc = open();
    type(calc.getByRole("textbox", { name: "Moc [W]" }), "3500");
    type(calc.getByRole("combobox", { name: "Obwody ułożone razem" }), "3");
    expect(calc.getByTestId("calc-cable-area")).toHaveTextContent("2,5mm²");
    expect(calc.getByTestId("calc-cable-iz")).toHaveTextContent("18,9A");
    expect(calc.getByTestId("calc-cable-k")).toHaveTextContent("przez 0,7, bo obwodów razem jest 3");
    fireEvent.click(calc.getByRole("button", { name: "W rurze na ścianie (B2)" }));
    expect(calc.queryByRole("group", { name: "Jak leżą razem" })).toBeNull();
  });

  it("powyżej 63 A mówi, że to poza zakresem", () => {
    const calc = open();
    type(calc.getByRole("textbox", { name: "Moc [W]" }), "15000");
    // 15 000 / 230 = 65,2 A
    expect(calc.getByTestId("calc-cable-breaker")).toHaveTextContent("—");
    expect(calc.getByTestId("calc-cable-area")).toHaveTextContent("—");
    expect(calc.getByRole("note")).toHaveTextContent("Prąd powyżej 63 A");
  });
});

describe("CableLengthCalc — długość kabla z zapasem", () => {
  const open = () => {
    render(<CableLengthCalc />);
    return within(screen.getByRole("region", { name: "Długość kabla z zapasem" }));
  };

  it("sumuje odcinki, dolicza końce i procent, podaje krążki", () => {
    const calc = open();
    expect(calc.getByTestId("calc-cable-length-total")).toHaveTextContent("—");
    type(calc.getByRole("textbox", { name: "Odcinek 1 [m]" }), "12");
    type(calc.getByRole("textbox", { name: "Odcinek 1: ile razy" }), "3");
    fireEvent.click(calc.getByRole("button", { name: /Kolejny odcinek/ }));
    // Nowy, pusty wiersz nie kasuje wyniku: 12 × 3 = 36 m.
    expect(calc.getByTestId("calc-cable-length-total")).toHaveTextContent("36m");
    type(calc.getByRole("textbox", { name: "Odcinek 2 [m]" }), "40,5");
    type(calc.getByRole("textbox", { name: "Odcinek 2: ile razy" }), "2");
    type(calc.getByRole("textbox", { name: "Zapas na koniec [cm]" }), "20");
    type(calc.getByRole("textbox", { name: "Zapas [%]" }), "10");
    // 36 + 81 = 117 m; 5 odcinków × 2 × 0,2 m = 2 m; 119 × 1,1 = 130,9 m → 2 krążki
    expect(calc.getByTestId("calc-cable-length-total")).toHaveTextContent("130,9m");
    expect(calc.getByTestId("calc-cable-length-coils")).toHaveTextContent("2szt.");
  });

  it("błąd w wierszu albo puste pole zapasu daje „—”, nie zaniżoną sumę", () => {
    const calc = open();
    type(calc.getByRole("textbox", { name: "Odcinek 1 [m]" }), "12");
    expect(calc.getByTestId("calc-cable-length-total")).toHaveTextContent("12m");
    type(calc.getByRole("textbox", { name: "Odcinek 1: ile razy" }), "");
    expect(calc.getByTestId("calc-cable-length-total")).toHaveTextContent("—");
    type(calc.getByRole("textbox", { name: "Odcinek 1: ile razy" }), "2");
    type(calc.getByRole("textbox", { name: "Zapas [%]" }), "");
    expect(calc.getByTestId("calc-cable-length-total")).toHaveTextContent("—");
  });

  it("usuwa odcinek, ale ostatni zostaje", () => {
    const calc = open();
    expect(calc.getByRole("button", { name: "Usuń odcinek 1" })).toBeDisabled();
    fireEvent.click(calc.getByRole("button", { name: /Kolejny odcinek/ }));
    fireEvent.click(calc.getByRole("button", { name: "Usuń odcinek 2" }));
    expect(calc.queryByRole("textbox", { name: "Odcinek 2 [m]" })).toBeNull();
  });
});

describe("nowe kalkulatory (E6)", () => {
  it("pętla zwarcia: granica i zapas 2/3, bez słowa o bezpieczeństwie", () => {
    const { container } = render(<LoopCalc />);
    expect(screen.getByTestId("calc-loop-max")).toHaveTextContent("2,87Ω");
    expect(screen.getByTestId("calc-loop-cold")).toHaveTextContent("1,91Ω");
    fireEvent.click(screen.getByRole("button", { name: "C" }));
    expect(screen.getByTestId("calc-loop-max")).toHaveTextContent("1,43Ω");
    expect(container).not.toHaveTextContent(/bezpieczn[aey]\b/i);
  });

  it("moc mieszkania: warianty, brakujący wiersz tablicy i zakres", () => {
    render(<HomePowerCalc />);
    expect(screen.getByTestId("calc-home-power")).toHaveTextContent("30kVA");
    const homes = screen.getByRole("textbox", { name: /Ile mieszkań/ });
    type(homes, "11");
    expect(screen.getByText(/z wiersza 12/)).toBeInTheDocument();
    type(homes, "40");
    expect(screen.getByTestId("calc-home-power")).toHaveTextContent("—");
    expect(screen.getByRole("note")).toHaveTextContent("Powyżej 30");
  });

  it("rozdzielnica: suma, zapas, rzędy; błąd w polu daje „—”", () => {
    render(<BoardModulesCalc />);
    const mcb = screen.getByRole("textbox", { name: "Wyłącznik 1-faz (B16): ile sztuk" });
    type(mcb, "10");
    type(screen.getByRole("textbox", { name: "RCD 1-faz (2P): ile sztuk" }), "2");
    type(screen.getByRole("textbox", { name: "Zapas miejsca [%]" }), "20");
    // 14 × 1,2 = 16,8 → 17 modułów → 2 rzędy po 12, 1 rząd po 18
    expect(screen.getByTestId("calc-board-total")).toHaveTextContent("17mod.");
    expect(screen.getByTestId("calc-board-rows")).toHaveTextContent("Rzędy po 122");
    fireEvent.click(screen.getByRole("button", { name: "Rząd 18" }));
    expect(screen.getByTestId("calc-board-rows")).toHaveTextContent("Rzędy po 181");
    type(mcb, "1o");
    expect(screen.getByTestId("calc-board-used")).toHaveTextContent("—");
  });
});
