import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { CableLengthCalc, CableSizeCalc, VoltageDropCalc } from "./ElectricCalculators";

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
  });
});

describe("CableSizeCalc — przekrój i zabezpieczenie", () => {
  const open = () => {
    render(<CableSizeCalc />);
    return within(screen.getByRole("region", { name: "Przekrój i zabezpieczenie" }));
  };
  const warning = /nie uwzględnia wiązek przewodów, temperatury innej niż 30 °C, spadku napięcia ani pętli zwarcia/;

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
