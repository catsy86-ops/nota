import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { toast, Toaster } from "sonner";
import type { PipeRoute } from "@/lib/plans/model";
import { createPlan, removePlanEntity, savePlanEntity, usePlan, usePlans } from "@/lib/plans/plansStore";
import { yjsStore } from "@/lib/yjsStore";
import { PlanEditor } from "./PlanEditor";

// Całe okno renderuje się w jsdom kilka sekund, gdy komputer liczy coś obok; to górna granica, nie czekanie.
vi.setConfig({ testTimeout: 20_000 });

/**
 * Edytor na prawdziwym magazynie analiz (dokument Yjs w pamięci). Obrazu planu nie ma na „urządzeniu” (jsdom nie dekoduje
 * bitmap), więc płótno pokazuje komunikat, a nakładki i narzędzia działają jak zwykle. Rysowanie podkładu, OCR, wykrywanie
 * tras i eksport sprawdza `e2e/plans*.spec.ts`.
 */

/** Okno płótna: z marginesem 16 px plan 1600 × 1200 mieści się w skali dokładnie 0,5, więc stuknięcia trafiają co do piksela. */
const OKNO = { w: 832, h: 632 };
let pid = "";

/** jsdom 20 nie ma `PointerEvent`, przechwytywania wskaźnika ani `ImageBitmap` (edytor sprawdza nim, czy podkład jest gotowy). */
beforeAll(() => {
  globalThis.ImageBitmap ??= class {} as unknown as typeof ImageBitmap;
  if (typeof window.PointerEvent !== "function") {
    window.PointerEvent = class extends MouseEvent {
      pointerId: number;
      pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        // jsdom zaokrągla współrzędne myszy do całości, przeglądarka podaje ułamki.
        Object.defineProperties(this, { clientX: { value: init.clientX ?? 0 }, clientY: { value: init.clientY ?? 0 } });
        this.pointerId = init.pointerId ?? 1;
        this.pointerType = init.pointerType ?? "mouse";
      }
    } as unknown as typeof PointerEvent;
  }
});

function Edytor({ onBack }: { onBack: () => void }) {
  const plan = usePlan(pid);
  usePlans();
  return <>{plan && <PlanEditor plan={plan} onBack={onBack} />}<Toaster /></>;
}

function otworz() {
  const onBack = vi.fn();
  render(<Edytor onBack={onBack} />);
  return onBack;
}

/** Bieżąca analiza z magazynu. */
const plan = () => renderHook(() => usePlan(pid)).result.current!;

const plotno = () => screen.getByRole("application", { name: /^Plan / });
/** Stuknięcie w punkt planu podany w pikselach obrazu (przeliczony przez bieżący widok płótna). */
function stuknij(x: number, y: number) {
  const { scale, tx, ty } = plotno().dataset;
  const at = { clientX: x * Number(scale) + Number(tx), clientY: y * Number(scale) + Number(ty), pointerId: 1, pointerType: "mouse", button: 0 };
  fireEvent.pointerDown(plotno(), at);
  fireEvent.pointerUp(plotno(), at);
}
function przeciagnij([x1, y1]: [number, number], [x2, y2]: [number, number]) {
  const { scale, tx, ty } = plotno().dataset;
  const at = (x: number, y: number) => ({ clientX: x * Number(scale) + Number(tx), clientY: y * Number(scale) + Number(ty), pointerId: 1, pointerType: "mouse", button: 0 });
  fireEvent.pointerDown(plotno(), at(x1, y1));
  fireEvent.pointerMove(plotno(), at(x2, y2));
  fireEvent.pointerUp(plotno(), at(x2, y2));
}
const narzedzie = (name: string) => within(screen.getByRole("radiogroup", { name: "Narzędzie" })).getByRole("radio", { name });
const przycisk = (name: string | RegExp) => screen.getByRole("button", { name });
const trasa = (id: string, pts: number[], patch: Partial<PipeRoute> = {}): PipeRoute => ({ id, system: "cold", pts, source: "manual", verified: true, at: 1, ...patch });

beforeEach(async () => {
  await yjsStore.resetForTests();
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(OKNO.w);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(OKNO.h);
  HTMLElement.prototype.setPointerCapture = () => {};
  HTMLElement.prototype.scrollIntoView = () => {};
  pid = createPlan("Parter", { ref: "a".repeat(64), type: "image/png", size: 1000, w: 1600, h: 1200 })!.id;
});
afterEach(async () => {
  toast.dismiss();
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  await yjsStore.resetForTests();
});

describe("PlanEditor — okno analizy", () => {
  it("bez bajtów obrazu mówi, że plan nie dotarł, i nie pozwala eksportować", async () => {
    otworz();
    expect(await screen.findByText(/Obraz planu jeszcze nie dotarł na to urządzenie/)).toBeInTheDocument();
    const eksport = screen.getByRole("region", { name: "Eksport planu" });
    expect(within(eksport).getByRole("button", { name: "PNG" })).toBeDisabled();
    expect(within(eksport).getByRole("button", { name: "PDF" })).toBeDisabled();
  });

  it("„Analizy” wraca do listy", () => {
    const onBack = otworz();
    fireEvent.click(przycisk("Analizy: wróć do listy"));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("nazwa: Enter zapisuje, Esc i pusta nazwa zostawiają starą", () => {
    otworz();
    const zmien = (value: string, key: string) => {
      fireEvent.click(przycisk("Zmień nazwę analizy"));
      const pole = screen.getByRole("textbox", { name: "Nazwa analizy" });
      fireEvent.change(pole, { target: { value } });
      if (key === "Escape") fireEvent.keyDown(pole, { key });
      else fireEvent.blur(pole);
    };
    zmien("Piętro", "Enter");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Piętro");
    expect(plan().project.name).toBe("Piętro");
    zmien("Strych", "Escape");
    zmien("   ", "Enter");
    expect(plan().project.name).toBe("Piętro");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Piętro");
  });

  it("jasność papieru zostaje po ponownym otwarciu", () => {
    otworz();
    const [w_pasku] = screen.getAllByRole("button", { name: "Odwróć jasność planu" });
    expect(w_pasku).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(w_pasku);
    cleanup();
    otworz();
    expect(screen.getAllByRole("button", { name: "Odwróć jasność planu" })[0]).toHaveAttribute("aria-pressed", "true");
  });
});

describe("PlanEditor — wybór narzędzia", () => {
  it("narzędzie zmienia podpowiedź i panel; litery działają jak przyciski", () => {
    otworz();
    expect(narzedzie("Zaznacz")).toBeChecked();
    fireEvent.click(narzedzie("Trasa"));
    expect(screen.getByRole("region", { name: "Nowa trasa" })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "m" });
    expect(narzedzie("Pomiar")).toBeChecked();
    expect(screen.getByRole("region", { name: "Pomiar" })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "V" });
    expect(narzedzie("Zaznacz")).toBeChecked();
  });

  it("litera wpisywana w pole tekstowe nie zmienia narzędzia", () => {
    otworz();
    fireEvent.click(przycisk("Zmień nazwę analizy"));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Nazwa analizy" }), { key: "r" });
    expect(narzedzie("Zaznacz")).toBeChecked();
  });

  it("„Zestawienie” zastępuje panel, a wybór narzędzia do niego wraca", () => {
    otworz();
    fireEvent.click(przycisk("Zestawienie"));
    expect(przycisk("Zestawienie")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("region", { name: "Trasy" })).toBeNull();
    fireEvent.click(narzedzie("Trasa"));
    expect(przycisk("Zestawienie")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("region", { name: "Nowa trasa" })).toBeInTheDocument();
  });
});

describe("PlanEditor — trasy", () => {
  it("stuknięcia rysują trasę; po „Zakończ” jest zapisana i zaznaczona", () => {
    otworz();
    fireEvent.click(narzedzie("Trasa"));
    fireEvent.change(screen.getByLabelText("Instalacja"), { target: { value: "hot" } });
    stuknij(200, 300);
    expect(przycisk("Zakończ trasę")).toBeDisabled();
    stuknij(700, 300);
    stuknij(900, 900);
    fireEvent.click(przycisk("Cofnij punkt"));
    fireEvent.click(przycisk("Zakończ trasę"));
    expect(plan().routes).toEqual([expect.objectContaining({ system: "hot", pts: [200, 300, 700, 300], source: "manual" })]);
    expect(narzedzie("Zaznacz")).toBeChecked();
    expect(przycisk("Usuń trasę")).toBeInTheDocument();
  });

  it("Esc na planie porzuca szkic bez zapisu", () => {
    otworz();
    fireEvent.click(narzedzie("Trasa"));
    stuknij(200, 300);
    stuknij(700, 300);
    fireEvent.keyDown(plotno(), { key: "Escape" });
    expect(narzedzie("Zaznacz")).toBeChecked();
    fireEvent.click(narzedzie("Trasa"));
    expect(screen.getByText(/Stuknij początek rury/)).toBeInTheDocument();
    expect(plan().routes).toEqual([]);
  });

  it("stuknięcie w linię zaznacza trasę, w puste miejsce odznacza", () => {
    savePlanEntity("r", pid, trasa("r1", [200, 300, 700, 300], { label: "Pion" }));
    otworz();
    stuknij(450, 302);
    expect(przycisk(/^Pion/)).toHaveAttribute("aria-pressed", "true");
    stuknij(1200, 1000);
    expect(przycisk(/^Pion/)).toHaveAttribute("aria-pressed", "false");
  });

  it("przewód wpisany bez Entera zapisuje się przy swojej trasie, gdy stukniesz następną", () => {
    savePlanEntity("r", pid, trasa("r1", [200, 300, 700, 300], { system: "power" }));
    savePlanEntity("r", pid, trasa("r2", [200, 800, 700, 800], { system: "power", at: 2 }));
    otworz();
    stuknij(450, 300);
    const pole = screen.getByLabelText("Przewód");
    pole.focus();
    fireEvent.change(pole, { target: { value: "Przewód YDYp 5×2,5" } });
    stuknij(450, 800);
    expect(plan().routes.map((r) => r.cable)).toEqual(["Przewód YDYp 5×2,5", undefined]);
    expect(screen.getByLabelText("Przewód")).toHaveValue("");
  });

  it("przeciągnięty punkt zapisuje nowy przebieg; punkt da się wstawić i usunąć w panelu", () => {
    savePlanEntity("r", pid, trasa("r1", [200, 300, 700, 300]));
    otworz();
    stuknij(450, 300);
    przeciagnij([700, 300], [700, 500]);
    expect(plan().routes[0].pts).toEqual([200, 300, 700, 500]);
    fireEvent.click(przycisk("Wstaw punkt obok"));
    expect(plan().routes[0].pts).toHaveLength(6);
    fireEvent.click(przycisk("Usuń punkt"));
    expect(plan().routes[0].pts).toHaveLength(4);
    expect(przycisk("Usuń punkt")).toBeDisabled();
  });

  it("Delete usuwa zaznaczoną trasę, a „Cofnij” w dymku ją przywraca", async () => {
    savePlanEntity("r", pid, trasa("r1", [200, 300, 700, 300]));
    otworz();
    stuknij(450, 300);
    fireEvent.keyDown(plotno(), { key: "Delete" });
    expect(plan().routes).toEqual([]);
    expect(screen.getByText(/Brak tras/)).toBeInTheDocument();
    const dymek = (await screen.findByText("Usunięto trasę")).closest("li")!;
    fireEvent.click(within(dymek).getByRole("button", { name: "Cofnij" }));
    await waitFor(() => expect(plan().routes).toHaveLength(1));
  });

  it("trasa usunięta na innym urządzeniu znika razem z panelem zaznaczenia", () => {
    savePlanEntity("r", pid, trasa("r1", [200, 300, 700, 300]));
    otworz();
    stuknij(450, 300);
    expect(przycisk("Usuń trasę")).toBeInTheDocument();
    act(() => { removePlanEntity("r", pid, "r1"); });
    expect(screen.queryByRole("button", { name: "Usuń trasę" })).toBeNull();
  });
});

describe("PlanEditor — „Cofnij” i „Ponów”", () => {
  it("nie cofa tego, co było przed otwarciem; przyciski i Ctrl+Z / Ctrl+Y chodzą po zmianach z edytora", () => {
    savePlanEntity("r", pid, trasa("r1", [200, 300, 700, 300]));
    otworz();
    expect(przycisk("Cofnij")).toBeDisabled();
    expect(przycisk("Ponów")).toBeDisabled();

    fireEvent.click(narzedzie("Symbol"));
    stuknij(400, 800);
    expect(plan().symbols).toHaveLength(1);
    fireEvent.click(przycisk("Cofnij"));
    expect(plan().symbols).toHaveLength(0);
    expect(plan().routes).toHaveLength(1);
    fireEvent.click(przycisk("Ponów"));
    expect(plan().symbols).toHaveLength(1);
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(plan().symbols).toHaveLength(0);
    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    expect(plan().symbols).toHaveLength(1);
  });
});

describe("PlanEditor — skala", () => {
  it("dwa punkty i długość dają metry; „Usuń” wraca do pikseli z „Cofnij”", async () => {
    savePlanEntity("r", pid, trasa("r1", [200, 300, 700, 300]));
    otworz();
    fireEvent.click(przycisk("Ustaw skalę"));
    stuknij(200, 600);
    stuknij(700, 600);
    fireEvent.change(screen.getByLabelText(/Długość w metrach/), { target: { value: "2,5" } });
    fireEvent.click(przycisk("Zapisz skalę"));
    expect(plan().calibration).toMatchObject({ meters: 2.5, a: { x: 200, y: 600 }, b: { x: 700, y: 600 } });
    expect(narzedzie("Zaznacz")).toBeChecked();
    expect(within(screen.getByRole("region", { name: "Trasy" })).getByRole("button")).toHaveTextContent("2,50 m");

    fireEvent.click(within(screen.getByRole("region", { name: "Skala" })).getByRole("button", { name: "Usuń" }));
    expect(plan().calibration).toBeNull();
    const dymek = (await screen.findByText(/Usunięto skalę/)).closest("li")!;
    fireEvent.click(within(dymek).getByRole("button", { name: "Cofnij" }));
    await waitFor(() => expect(plan().calibration?.meters).toBe(2.5));
  });

  it("trzecie stuknięcie zaczyna odcinek od nowa", () => {
    otworz();
    fireEvent.click(narzedzie("Skala"));
    stuknij(200, 600);
    stuknij(700, 600);
    expect(screen.getByText(/Odcinek ma 500 px/)).toBeInTheDocument();
    stuknij(300, 300);
    expect(screen.getByText("Stuknij koniec tego odcinka.")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Długość w metrach/)).toBeNull();
  });
});

describe("PlanEditor — symbole, pomiary i znaczniki", () => {
  it("symbol: postawiony, zaznaczony stuknięciem, przeciągnięty, usunięty klawiszem", () => {
    otworz();
    fireEvent.click(narzedzie("Symbol"));
    fireEvent.click(screen.getByRole("radio", { name: /zawór/i }));
    stuknij(400, 800);
    expect(plan().symbols).toEqual([expect.objectContaining({ type: "valve", x: 400, y: 800, manual: true })]);
    fireEvent.click(narzedzie("Zaznacz"));
    stuknij(400, 800);
    expect(screen.getByRole("region", { name: "Zaznaczony symbol" })).toBeInTheDocument();
    przeciagnij([400, 800], [600, 700]);
    expect(plan().symbols[0]).toMatchObject({ x: 600, y: 700 });
    fireEvent.keyDown(plotno(), { key: "Backspace" });
    expect(plan().symbols).toEqual([]);
  });

  it("pomiar bez przyciągania zapisuje się na listę i kasuje szkic", () => {
    otworz();
    fireEvent.click(narzedzie("Pomiar"));
    fireEvent.click(screen.getByRole("checkbox", { name: /Przyciągaj do rysunku/ }));
    stuknij(200, 200);
    expect(przycisk("Zapisz pomiar")).toBeDisabled();
    stuknij(600, 500);
    fireEvent.click(przycisk("Zapisz pomiar"));
    expect(plan().marks).toEqual([expect.objectContaining({ type: "measure", shape: "length", pts: [200, 200, 600, 500] })]);
    expect(screen.getByRole("heading", { name: "Zapisane pomiary" })).toBeInTheDocument();
    expect(przycisk("Zapisz pomiar")).toBeDisabled();
  });

  it("pinezka: stuknięcie stawia, opis zapisuje się po Enter, ponowne stuknięcie zaznacza zamiast dublować", () => {
    otworz();
    fireEvent.click(narzedzie("Oznacz"));
    stuknij(500, 500);
    const panel = () => screen.getByRole("region", { name: "Zaznaczony znacznik: Pinezka" });
    fireEvent.change(within(panel()).getByLabelText("Opis"), { target: { value: "przeciek" } });
    fireEvent.keyDown(within(panel()).getByLabelText("Opis"), { key: "Enter" });
    expect(plan().marks).toEqual([expect.objectContaining({ type: "pin", pts: [500, 500], text: "przeciek" })]);
    fireEvent.click(narzedzie("Zaznacz"));
    stuknij(1300, 1000);
    expect(screen.queryByRole("region", { name: /Zaznaczony znacznik/ })).toBeNull();
    fireEvent.click(narzedzie("Oznacz"));
    stuknij(500, 500);
    expect(panel()).toBeInTheDocument();
    expect(plan().marks).toHaveLength(1);
  });

  it("tekst na planie wymaga treści", () => {
    otworz();
    fireEvent.click(narzedzie("Oznacz"));
    fireEvent.click(screen.getByRole("radio", { name: "Tekst" }));
    stuknij(500, 500);
    expect(plan().marks).toEqual([]);
    expect(przycisk("Dodaj tekst")).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Tekst" }), { target: { value: "zmiana pionu" } });
    fireEvent.click(przycisk("Dodaj tekst"));
    expect(plan().marks).toEqual([expect.objectContaining({ type: "text", text: "zmiana pionu" })]);
  });

  it("ukrytych znaczników nie da się zaznaczyć stuknięciem", () => {
    savePlanEntity("a", pid, { id: "m1", type: "pin", pts: [500, 500], color: "primary", at: 1 });
    otworz();
    fireEvent.click(screen.getAllByRole("button", { name: "Pokaż znaczniki" })[0]);
    stuknij(500, 500);
    expect(screen.queryByRole("region", { name: /Zaznaczony znacznik/ })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Pokaż znaczniki" })[0]);
    // Stuknięcie gdzie indziej, żeby następne nie było podwójnym (przybliżenie).
    stuknij(1300, 1000);
    stuknij(500, 500);
    expect(screen.getByRole("region", { name: "Zaznaczony znacznik: Pinezka" })).toBeInTheDocument();
  });
});
