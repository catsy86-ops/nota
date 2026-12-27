import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const toastMock = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));
const pdf = vi.hoisted(() => ({ built: [] as { rows: string[][]; person: string }[], shared: vi.fn(async () => "shared"), saved: vi.fn(async () => "saved") }));
vi.mock("@/lib/study/pdfWriter", () => ({ sharePdf: pdf.shared, signatureDataUrl: async () => undefined, blobToDataUrl: async () => "data:", skippedPhotosNote: (n: number) => (n ? `Pominięto: ${n}` : undefined) }));
vi.mock("@/lib/study/measurePdf", () => ({ buildMeasurePdf: async (p: { rows: string[][]; person: string }) => { pdf.built.push(p); return new Blob(["%PDF"]); }, measurePdfName: () => "protokol.pdf" }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: pdf.saved }));

const { SiteMeasurePanel } = await import("./SiteMeasurePanel");
const { addCircuit, getSiteMeasure, patchCircuit, patchMeasureHead, removeCircuit } = await import("@/lib/study/measureStore");
const { addPoint, addRoom, getSitePoints } = await import("@/lib/study/pointsStore");
const { MEASURE_NOTICE, measurePrint } = await import("@/lib/study/measure");
const { yjsStore } = await import("@/lib/yjsStore");
const { saveSiteCard } = await import("@/lib/study/siteActions");
const { siteDirectoryOf, useStudy } = await import("@/lib/study/store");
import type { SiteInfo } from "@/lib/study/sites";

const site = { id: "s1", name: "Lipowa 5", address: "", investor: "", created: 1, stored: true, count: 0, open: 0, first: null, last: null } as SiteInfo;
const circuits = () => getSiteMeasure("s1").circuits;
const show = () => render(<SiteMeasurePanel site={site} />);
const row = (n: number) => within(screen.getAllByTestId("measure-circuit")[n]);
/** Rozwijany nagłówek pierwszego obwodu (obok jest menu o podobnej nazwie). */
const toggle = () => row(0).getByRole("button", { name: /^1\./ });
const type = (el: HTMLElement, value: string) => { act(() => el.focus()); fireEvent.change(el, { target: { value } }); fireEvent.blur(el); };
const menu = async (name: string, item: string) => {
  fireEvent.keyDown(screen.getByRole("button", { name: `Opcje obwodu: ${name}` }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
};

beforeEach(async () => {
  localStorage.clear();
  vi.clearAllMocks();
  pdf.built = [];
  await yjsStore.resetForTests();
});
afterEach(() => cleanup());

describe("SiteMeasurePanel", () => {
  it("pusty: zdanie o ocenie, brak PDF; sama nazwa zakłada obwód, a pole zostaje do następnej", () => {
    show();
    expect(screen.getByTestId("site-measure-notice")).toHaveTextContent(MEASURE_NOTICE);
    expect(screen.queryByRole("button", { name: "Zapisz PDF" })).toBeNull();
    const input = screen.getByLabelText("Nazwa nowego obwodu");
    for (const name of ["Gniazda", "Światło"]) {
      fireEvent.change(input, { target: { value: name } });
      fireEvent.submit(input.closest("form")!);
    }
    expect(circuits().map((c) => c.name)).toEqual(["Gniazda", "Światło"]);
    expect(input).toHaveValue("");
    expect(screen.getByTestId("site-measure-summary")).toHaveTextContent("2 obwody");
    expect(row(0).getByText("bez wyników")).toBeInTheDocument();
  });

  it("wyniki w miejscu: przecinek, „>500”, przycisk „>”, wybory człowieka i ich cofnięcie", () => {
    addCircuit("s1", "Gniazda");
    show();
    fireEvent.click(toggle());
    type(screen.getByLabelText("Ciągłość PE"), "0,35");
    type(screen.getByLabelText("Izolacja"), ">500");
    expect(circuits()[0]).toMatchObject({ pe: 0.35, iso: 500, isoOver: true });
    fireEvent.click(screen.getByRole("button", { name: "Wynik izolacji ponad zakres miernika" }));
    expect(circuits()[0]).not.toHaveProperty("isoOver");
    expect(circuits()[0]).not.toHaveProperty("verdict");
    fireEvent.click(screen.getByRole("button", { name: "Negatywna" }));
    fireEvent.click(screen.getByRole("button", { name: "Zgodna" }));
    expect(circuits()[0]).toMatchObject({ verdict: "bad", polarity: true });
    fireEvent.click(screen.getByRole("button", { name: "Negatywna" }));
    expect(circuits()[0]).not.toHaveProperty("verdict");
    type(screen.getByLabelText("Ciągłość PE"), "");
    expect(circuits()[0]).not.toHaveProperty("pe");
  });

  it("„>” wybrane przed liczbą dotyczy wpisanego potem wyniku", () => {
    addCircuit("s1", "Gniazda");
    show();
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole("button", { name: "Wynik izolacji ponad zakres miernika" }));
    type(screen.getByLabelText("Izolacja"), "1000");
    expect(circuits()[0]).toMatchObject({ iso: 1000, isoOver: true });
  });

  it("poprawiona liczba nie dziedziczy „>” po poprzedniej, a przycisk odskakuje już przy pisaniu", () => {
    patchCircuit("s1", addCircuit("s1", "Gniazda")!.id, { iso: 500, isoOver: true });
    show();
    fireEvent.click(toggle());
    const field = screen.getByLabelText("Izolacja");
    const over = () => screen.getByRole("button", { name: "Wynik izolacji ponad zakres miernika" });
    expect(over()).toHaveAttribute("aria-pressed", "true");
    fireEvent.input(field, { target: { value: "0,3" } });
    expect(over()).toHaveAttribute("aria-pressed", "false");
    // Powrót do zapisanej liczby niczego nie zmienia.
    fireEvent.input(field, { target: { value: "500" } });
    expect(over()).toHaveAttribute("aria-pressed", "true");
    fireEvent.input(field, { target: { value: "0,3" } });
    fireEvent.blur(field);
    expect(circuits()[0].iso).toBe(0.3);
    expect(circuits()[0]).not.toHaveProperty("isoOver");
    // „>” wciśnięte w trakcie pisania dotyczy nowej liczby.
    fireEvent.input(field, { target: { value: "1000" } });
    fireEvent.click(over());
    fireEvent.blur(field);
    expect(circuits()[0]).toMatchObject({ iso: 1000, isoOver: true });
  });

  it("zła liczba zostaje w polu z błędem, dane bez zmian, a PDF i zwinięcie czekają na poprawkę", async () => {
    patchCircuit("s1", addCircuit("s1", "Gniazda")!.id, { pe: 0.1 });
    show();
    const head = toggle();
    fireEvent.click(head);
    const pe = screen.getByLabelText("Ciągłość PE");
    type(pe, "0,3a");
    expect(pe).toHaveValue("0,3a");
    expect(screen.getByRole("alert")).toHaveTextContent("Wpisz liczbę, np. 0,35");
    expect(circuits()[0].pe).toBe(0.1);
    fireEvent.click(screen.getByRole("button", { name: "Zapisz PDF" }));
    fireEvent.click(head);
    expect(pdf.built).toHaveLength(0);
    expect(pe).toHaveFocus();
    expect(head).toHaveAttribute("aria-expanded", "true");
  });

  it("wartość bez wyjścia z pola trafia do PDF i do danych przy zamknięciu karty", async () => {
    addCircuit("s1", "Gniazda");
    const { unmount } = show();
    fireEvent.click(toggle());
    const pe = screen.getByLabelText("Ciągłość PE");
    act(() => pe.focus());
    fireEvent.change(pe, { target: { value: "0,2" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz PDF" }));
    await waitFor(() => expect(pdf.saved).toHaveBeenCalledTimes(1));
    expect(pdf.built[0].rows[0][3]).toBe("0,2");
    fireEvent.change(screen.getByLabelText("Miernik"), { target: { value: "MPI-530" } });
    unmount();
    expect(getSiteMeasure("s1").head).toEqual({ meter: "MPI-530" });
  });

  it("„Udostępnij” wysyła ten sam protokół", async () => {
    addCircuit("s1", "Gniazda");
    show();
    fireEvent.click(screen.getByRole("button", { name: "Udostępnij" }));
    await waitFor(() => expect(pdf.shared).toHaveBeenCalledTimes(1));
    expect(pdf.saved).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Udostępnij" })).toBeEnabled());
  });

  it("kopia bez wyników, usunięcie z „Cofnij”", async () => {
    patchCircuit("s1", addCircuit("s1", "Gniazda")!.id, { protection: "B16", pe: 0.35 });
    show();
    await menu("Gniazda", "Kopiuj obwód");
    expect(circuits().map((c) => [c.name, c.protection, c.pe])).toEqual([["Gniazda", "B16", 0.35], ["Gniazda 2", "B16", undefined]]);
    await menu("Gniazda", "Usuń obwód");
    expect(circuits().map((c) => c.name)).toEqual(["Gniazda 2"]);
    act(() => (toastMock.mock.calls.at(-1)![1] as { action: { onClick: () => void } }).action.onClick());
    expect(circuits().map((c) => [c.name, c.pe])).toEqual([["Gniazda", 0.35], ["Gniazda 2", undefined]]);
  });

  it("osoba, uprawnienia i miernik z poprzedniej budowy jednym stuknięciem", () => {
    patchMeasureHead("s0", { date: "2026-12-01", person: "Jan Kowalski", license: "E/123", meter: "MPI-530" });
    addCircuit("s1", "Gniazda");
    show();
    fireEvent.click(screen.getByTestId("site-measure-suggest"));
    expect(getSiteMeasure("s1").head).toEqual({ person: "Jan Kowalski", license: "E/123", meter: "MPI-530" });
    expect(screen.queryByTestId("site-measure-suggest")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Dziś" }));
    expect(getSiteMeasure("s1").head.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("zmiana wyniku po podpisie jest widoczna przy podpisie", () => {
    const c = addCircuit("s1", "Gniazda")!;
    patchMeasureHead("s1", { signature: { image: "a".repeat(64), name: "Jan", at: new Date(2026, 11, 24, 12).getTime(), print: measurePrint(getSiteMeasure("s1")) } });
    show();
    const line = screen.getByTestId("site-measure-signature");
    expect(line).toHaveTextContent("Jan, 24.12.2026");
    expect(line).not.toHaveTextContent("treść zmieniono po podpisie");
    act(() => { patchCircuit("s1", c.id, { pe: 0.4 }); });
    expect(line).toHaveTextContent("treść zmieniono po podpisie");
    expect(screen.getByRole("button", { name: "Podpisz ponownie" })).toBeInTheDocument();
  });

  it("kolejność z menu: „Wyżej” i „Niżej”, skrajne są nieczynne", async () => {
    for (const n of ["A", "B", "C"]) addCircuit("s1", n);
    show();
    await menu("C", "Wyżej");
    expect(circuits().map((c) => c.name)).toEqual(["A", "C", "B"]);
    await menu("A", "Niżej");
    expect(circuits().map((c) => c.name)).toEqual(["C", "A", "B"]);
    fireEvent.keyDown(screen.getByRole("button", { name: "Opcje obwodu: C" }), { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Wyżej" })).toHaveAttribute("aria-disabled", "true");
  });

  it("obwody z punktów jednym przyciskiem, z punktami w wierszu i „Cofnij”", () => {
    const room = addRoom("s1", "Kuchnia")!;
    for (const t of ["el-gniazdo", "el-gniazdo", "el-plyta"]) addPoint("s1", room.id, t);
    show();
    fireEvent.click(screen.getByRole("button", { name: "Utwórz z punktów: 2 obwody" }));
    expect(circuits().map((c) => c.name)).toEqual(["Gniazda Kuchnia", "Płyta Kuchnia"]);
    expect(row(0).getByTestId("circuit-points")).toHaveTextContent("Kuchnia: Gniazdo ×2");
    expect(screen.queryByTestId("site-measure-from-points")).toBeNull();
    act(() => (toastMock.mock.calls.at(-1)![1] as { action: { onClick: () => void } }).action.onClick());
    expect(circuits()).toEqual([]);
  });

  it("usunięcie obwodów w trybie „Wpisuj po kolei” oddaje przycisk „Utwórz z punktów”", () => {
    const made = ["A", "B"].map((n) => addCircuit("s1", n)!);
    addPoint("s1", addRoom("s1", "Kuchnia")!.id, "el-gniazdo");
    show();
    fireEvent.click(screen.getByRole("button", { name: "Wpisuj po kolei" }));
    expect(screen.queryByRole("button", { name: /Utwórz z punktów/ })).toBeNull();
    act(() => { for (const c of made) removeCircuit("s1", c.id); });
    expect(screen.getByRole("button", { name: /Utwórz z punktów/ })).toBeInTheDocument();
  });

  it("wpisywanie po kolei: licznik, Enter do następnego obwodu, zła liczba nie puszcza do innego wyniku", () => {
    for (const n of ["Gniazda", "Światło"]) addCircuit("s1", n);
    show();
    expect(screen.getByTestId("site-measure-progress")).toHaveTextContent("Zmierzone 0 z 2");
    fireEvent.click(screen.getByRole("button", { name: "Wpisuj po kolei" }));
    const first = screen.getByLabelText("1. Gniazda"), second = screen.getByLabelText("2. Światło");
    act(() => first.focus());
    fireEvent.change(first, { target: { value: "0,35" } });
    fireEvent.keyDown(first, { key: "Enter" });
    expect(second).toHaveFocus();
    expect(circuits()[0].pe).toBe(0.35);
    expect(screen.getByTestId("site-measure-progress")).toHaveTextContent("Zmierzone 1 z 2");
    fireEvent.change(second, { target: { value: "0,3a" } });
    fireEvent.click(screen.getByRole("button", { name: /^Izolacja/ }));
    expect(screen.getByLabelText("2. Światło")).toHaveValue("0,3a");
    type(second, "0,4");
    fireEvent.click(screen.getByRole("button", { name: /^Izolacja/ }));
    type(screen.getByLabelText("1. Gniazda"), ">500");
    expect(circuits().map((c) => [c.pe, c.iso, c.isoOver])).toEqual([[0.35, 500, true], [0.4, undefined, undefined]]);
  });

  describe("po podpisie", () => {
    const undo = () => act(() => (toastMock.mock.calls.at(-1)![1] as { action: { onClick: () => void } }).action.onClick());
    const sign = () => {
      patchCircuit("s1", addCircuit("s1", "Gniazda")!.id, { protection: "B16", pe: 0.35 });
      patchMeasureHead("s1", { date: "2026-12-27", person: "Jan" });
      patchMeasureHead("s1", { signature: { image: "a".repeat(64), name: "Jan", at: 1, print: measurePrint(getSiteMeasure("s1")) } });
    };
    /** Panel z prawdziwą kartą budowy — zgłoszenia serwisu wracają do niego ze sklepu. */
    let service: SiteInfo["service"];
    function Live() {
      const s = siteDirectoryOf(useStudy()).find((x) => x.id === "s1")!;
      service = s.service;
      return <SiteMeasurePanel site={s} />;
    }

    it("przegląd: nic bez stuknięcia, potem jeden wpis w serwisie, zmiana terminu i „Cofnij”", () => {
      saveSiteCard("s1", { name: "Lipowa 5", address: "", investor: "" });
      sign();
      render(<Live />);
      const field = screen.getByLabelText("Termin przeglądu");
      expect(field).toHaveValue("2031-12-27");
      expect(screen.getByTestId("next-inspection")).toHaveTextContent("art. 62 ust. 1 pkt 2 Prawa budowlanego");
      expect(service ?? []).toEqual([]);
      const add = screen.getByRole("button", { name: "Dodaj przegląd" });
      fireEvent.click(add);
      fireEvent.click(add);
      expect(service).toMatchObject([{ text: "Przegląd instalacji elektrycznej", due: "2031-12-27" }]);
      expect(screen.getByTestId("next-inspection-state")).toHaveTextContent("Zaplanowany na 27.12.2031");
      expect(screen.queryByRole("button", { name: /Dodaj przegląd|Zmień termin/ })).toBeNull();
      fireEvent.change(field, { target: { value: "2026-01-01" } });
      expect(screen.getByRole("button", { name: "Zmień termin" })).toBeDisabled();
      fireEvent.change(field, { target: { value: "2030-06-01" } });
      fireEvent.click(screen.getByRole("button", { name: "Zmień termin" }));
      expect(service?.map((c) => c.due)).toEqual(["2030-06-01"]);
      undo();
      expect(service?.map((c) => c.due)).toEqual(["2031-12-27"]);
    });

    it("nowy protokół: okno mówi o skutku i zapisuje PDF, „Anuluj” nic nie zmienia, „Cofnij” oddaje podpis", async () => {
      sign();
      const before = getSiteMeasure("s1");
      show();
      const open = () => fireEvent.click(screen.getByRole("button", { name: "Zrób nowy protokół z tych samych obwodów" }));
      open();
      const dialog = within(screen.getByTestId("new-protocol"));
      // Nieudany zapis (pełna pamięć telefonu) nie może wyglądać jak zapisany PDF.
      pdf.saved.mockResolvedValueOnce("failed");
      fireEvent.click(dialog.getByRole("button", { name: "Zapisz PDF" }));
      await waitFor(() => expect(pdf.built).toHaveLength(1));
      await waitFor(() => expect(dialog.getByRole("button", { name: "Zapisz PDF" })).toBeEnabled());
      expect(dialog.getByRole("status")).toBeEmptyDOMElement();
      fireEvent.click(dialog.getByRole("button", { name: "Zapisz PDF" }));
      await waitFor(() => expect(dialog.getByRole("status")).toHaveTextContent("jest zapisany"));
      expect(pdf.built[0].rows[0][3]).toBe("0,35");
      fireEvent.click(dialog.getByRole("button", { name: "Anuluj" }));
      expect(getSiteMeasure("s1")).toEqual(before);
      open();
      fireEvent.click(within(screen.getByTestId("new-protocol")).getByRole("button", { name: "Zrób nowy protokół" }));
      expect(circuits()).toEqual([{ id: before.circuits[0].id, order: before.circuits[0].order, name: "Gniazda", protection: "B16" }]);
      expect(getSiteMeasure("s1").head).toEqual({ person: "Jan" });
      expect(screen.queryByTestId("next-inspection")).toBeNull();
      await waitFor(() => expect(screen.getByTestId("site-measure")).toHaveFocus());
      undo();
      expect(getSiteMeasure("s1")).toEqual(before);
      expect(screen.getByTestId("site-measure-signature")).not.toHaveTextContent("treść zmieniono po podpisie");
    });

    it("bez podpisu i na budowie innej branży nie ma propozycji", () => {
      addCircuit("s1", "Gniazda");
      const { unmount } = show();
      expect(screen.queryByTestId("next-inspection")).toBeNull();
      unmount();
      sign();
      render(<SiteMeasurePanel site={site} onlyWithData />);
      expect(screen.getByTestId("site-measure")).toBeInTheDocument();
      expect(screen.queryByTestId("next-inspection")).toBeNull();
    });
  });

  it("budowa innej branży: panel pojawia się dopiero z punktem elektrycznym", () => {
    render(<SiteMeasurePanel site={site} onlyWithData />);
    expect(screen.queryByTestId("site-measure")).toBeNull();
    act(() => { const room = addRoom("s1", "Łazienka")!; addPoint("s1", room.id, "umywalka"); });
    expect(screen.queryByTestId("site-measure")).toBeNull();
    act(() => { addPoint("s1", getSitePoints("s1").rooms[0].id, "el-gniazdo"); });
    expect(screen.getByRole("button", { name: "Utwórz z punktów: 1 obwód" })).toBeInTheDocument();
  });
});
