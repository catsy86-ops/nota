import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast, Toaster } from "sonner";
import { applyPatternToStore, patternOverlapInStore, savePattern, saveShiftType, setDayEntry, shiftStore, useShifts, type ShiftType } from "@/lib/shifts";
import { yjsStore } from "@/lib/yjsStore";
import { PatternDialog } from "./PatternDialog";

const DZIEN: ShiftType = { id: "d", name: "Dzień", short: "D", color: "#fb923c", start: "06:00", end: "14:00", breakMin: 0, kind: "work" };
const NOC: ShiftType = { id: "n", name: "Noc", short: "N", color: "#4f46e5", start: "22:00", end: "06:00", breakMin: 0, kind: "work" };
/** Poniedziałek; do końca czerwca 2030 zostaje 7 dni. */
const START = "2030-06-24";

/** Okno podpięte do magazynu Grafiku tak jak w widoku (nakładanie i licznik nakładających się dni). */
function Okno({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const { types, patterns } = useShifts();
  return (
    <>
      <PatternDialog open onOpenChange={onOpenChange} types={types} patterns={patterns} defaultStart={START}
        onApply={(steps, start, length, anchor, skip) => { applyPatternToStore(steps, start, length, anchor, skip); }}
        overlapOf={patternOverlapInStore} />
      <Toaster />
    </>
  );
}

function otworz() {
  const onOpenChange = vi.fn();
  render(<Okno onOpenChange={onOpenChange} />);
  return onOpenChange;
}

const dodaj = (name: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`dodaj do cyklu: ${name}$`) }));
const naloz = () => fireEvent.click(screen.getByRole("button", { name: "Nałóż cykl" }));
/** Rodzaje zmian od `from` przez `n` dni czerwca („–” = dzień wolny). */
const dni = (from: number, n: number) => Array.from({ length: n }, (_, i) => shiftStore.get().days[`2030-06-${String(from + i).padStart(2, "0")}`]?.type ?? "–").join("");

beforeEach(async () => {
  await yjsStore.resetForTests();
  saveShiftType(DZIEN);
  saveShiftType(NOC);
});
afterEach(async () => {
  toast.dismiss();
  cleanup();
  await yjsStore.resetForTests();
});

describe("PatternDialog — układanie i nakładanie cyklu", () => {
  it("bez kroków nie da się nałożyć; kroki dodaje się po kolei i cofa od końca", () => {
    otworz();
    expect(screen.getByRole("button", { name: "Nałóż cykl" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Usuń ostatni dzień cyklu" })).toBeDisabled();
    dodaj("Dzień");
    dodaj("Noc");
    expect(screen.getByRole("group", { name: "Kolejne dni cyklu (2)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Usuń ostatni dzień cyklu" }));
    expect(screen.getByRole("group", { name: "Kolejne dni cyklu (1)" })).toBeInTheDocument();
  });

  it("do cyklu nie wchodzą nieobecności (urlop, L4)", () => {
    otworz();
    expect(screen.queryByRole("button", { name: /dodaj do cyklu: Urlop/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /dodaj do cyklu: L4/ })).toBeNull();
  });

  it("cykl powtarza się do końca miesiąca i zamyka okno", () => {
    const onOpenChange = otworz();
    dodaj("Dzień");
    dodaj("Noc");
    dodaj("wolne");
    expect(screen.getByText(/razem 7 dni/)).toBeInTheDocument();
    naloz();
    expect(dni(24, 7)).toBe("dn–dn–d");
    expect(Object.keys(shiftStore.get().days).every((k) => k.startsWith("2030-06"))).toBe(true);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("dłuższy okres pokazuje liczbę dni i sięga końca ostatniego miesiąca", () => {
    otworz();
    dodaj("Dzień");
    fireEvent.change(screen.getByLabelText("Na okres"), { target: { value: screen.getByRole<HTMLOptionElement>("option", { name: "3 miesiące" }).value } });
    // 7 dni czerwca + lipiec + sierpień.
    expect(screen.getByText(/razem 69 dni/)).toBeInTheDocument();
    naloz();
    expect(shiftStore.get().days["2030-08-31"]?.type).toBe("d");
    expect(shiftStore.get().days["2030-09-01"]).toBeUndefined();
  });

  it("kotwica trzyma rytm: nakładanie od środka cyklu zaczyna od właściwego kroku", () => {
    otworz();
    dodaj("Dzień");
    dodaj("Noc");
    dodaj("wolne");
    fireEvent.change(screen.getByLabelText("Kotwica: pierwszy dzień cyklu", { exact: false }), { target: { value: "2030-06-23" } });
    naloz();
    expect(dni(24, 7)).toBe("n–dn–dn");
  });

  it("wyczyszczona data początku albo kotwicy blokuje nałożenie", () => {
    otworz();
    dodaj("Dzień");
    fireEvent.change(screen.getByLabelText("Od dnia"), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Nałóż cykl" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Od dnia"), { target: { value: START } });
    expect(screen.getByRole("button", { name: "Nałóż cykl" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Kotwica: pierwszy dzień cyklu", { exact: false }), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Nałóż cykl" })).toBeDisabled();
  });

  it("urlop i dzień z notatką domyślnie zostają, a okno mówi, ile ich pominie", () => {
    setDayEntry("2030-06-25", { type: "u" });
    setDayEntry("2030-06-26", { type: "n", note: "szkolenie" });
    otworz();
    dodaj("Dzień");
    expect(screen.getByText("Pominie: 1 dzień urlopu, 1 notatka.")).toBeInTheDocument();
    naloz();
    expect(dni(24, 4)).toBe("dund");
    expect(shiftStore.get().days["2030-06-26"]?.note).toBe("szkolenie");
  });

  it("nadpisanie urlopu trzeba włączyć świadomie", () => {
    setDayEntry("2030-06-25", { type: "u" });
    otworz();
    dodaj("Dzień");
    fireEvent.click(screen.getByRole("checkbox", { name: "Pomiń dni z nieobecnością i notatką" }));
    expect(screen.getByText("Zastąpi: 1 dzień urlopu.")).toBeInTheDocument();
    naloz();
    expect(dni(24, 3)).toBe("ddd");
  });
});

describe("PatternDialog — zapisane cykle", () => {
  it("nazwany cykl zapisuje się z kotwicą i ostatnim nałożonym dniem", () => {
    otworz();
    dodaj("Dzień");
    dodaj("wolne");
    fireEvent.change(screen.getByLabelText(/Zapisz cykl jako/), { target: { value: " Dzień wolny " } });
    naloz();
    expect(shiftStore.get().patterns).toEqual([
      expect.objectContaining({ name: "Dzień wolny", steps: ["d", null], anchor: START, appliedUntil: "2030-06-30" }),
    ]);
  });

  it("„Przedłuż cykl” zaczyna od dnia po ostatnim nałożonym i nie gubi rytmu", () => {
    savePattern({ id: "c1", name: "Dwójka", steps: ["d", "n"], anchor: "2030-06-24", appliedUntil: "2030-06-26" });
    otworz();
    expect(screen.queryByRole("button", { name: /Przedłuż cykl/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Dwójka/ }));
    fireEvent.click(screen.getByRole("button", { name: "Przedłuż cykl od 27 cze" }));
    expect(dni(24, 7)).toBe("–––ndnd");
    expect(shiftStore.get().patterns[0].appliedUntil).toBe("2030-06-30");
  });

  it("usunięcie zapisanego cyklu nie rusza układanych kroków, a „Cofnij” go przywraca", async () => {
    savePattern({ id: "c1", name: "Dwójka", steps: ["d", "n"] });
    otworz();
    dodaj("Dzień");
    expect(screen.getByRole("group", { name: "Kolejne dni cyklu (3)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Usuń cykl Dwójka" }));
    expect(screen.queryByRole("button", { name: /^Dwójka/ })).toBeNull();
    expect(screen.getByRole("group", { name: "Kolejne dni cyklu (3)" })).toBeInTheDocument();
    // Dymek leży poza oknem modalnym, więc jest `aria-hidden` — stąd `hidden: true`.
    fireEvent.click(await screen.findByRole("button", { name: "Cofnij", hidden: true }));
    await waitFor(() => expect(screen.getByRole("button", { name: /^Dwójka/ })).toBeInTheDocument());
  });
});
