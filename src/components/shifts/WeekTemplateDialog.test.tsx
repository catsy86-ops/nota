import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast, Toaster } from "sonner";
import { applyPatternToStore, savePattern, setDayEntry, shiftStore, useShifts } from "@/lib/shifts";
import { yjsStore } from "@/lib/yjsStore";
import { WeekTemplateDialog } from "./WeekTemplateDialog";

const TYDZIEN = { label: "ten tydzień", startKey: "2030-06-03", length: 7 };
/** Pn–Pt dniówka („e”), sobota budowa („b”), niedziela wolna — rodzaje startowe Grafiku. */
const KROKI = ["e", "e", "e", "e", "e", "b", null];

function Okno({ weekSteps, target, onOpenChange }: { weekSteps: (string | null)[] | null; target: typeof TYDZIEN; onOpenChange: (open: boolean) => void }) {
  const { types, patterns } = useShifts();
  return (
    <>
      <WeekTemplateDialog open onOpenChange={onOpenChange} types={types} templates={patterns.filter((p) => p.kind === "week")} weekSteps={weekSteps} target={target}
        onApply={(steps, start, length, anchor, skip) => { applyPatternToStore(steps, start, length, anchor, skip); }} />
      <Toaster />
    </>
  );
}

function otworz(weekSteps: (string | null)[] | null = KROKI, target = TYDZIEN) {
  const onOpenChange = vi.fn();
  render(<Okno weekSteps={weekSteps} target={target} onOpenChange={onOpenChange} />);
  return onOpenChange;
}

const typ = (day: string) => shiftStore.get().days[day]?.type;

beforeEach(async () => { await yjsStore.resetForTests(); });
afterEach(async () => {
  toast.dismiss();
  cleanup();
  await yjsStore.resetForTests();
});

describe("WeekTemplateDialog — szablony tygodnia", () => {
  it("tydzień zapisuje się pod wpisaną nazwą i od razu jest na liście", () => {
    otworz();
    expect(screen.getByText("Nie masz jeszcze szablonów")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nazwa (np. Standard)"), { target: { value: "Standard" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz ten tydzień jako szablon" }));
    expect(screen.getByRole("button", { name: "Nałóż szablon Standard na ten tydzień" })).toBeInTheDocument();
    expect(shiftStore.get().patterns).toEqual([expect.objectContaining({ name: "Standard", kind: "week", steps: KROKI })]);
    expect(screen.getByLabelText("Nazwa (np. Standard)")).toHaveValue("");
  });

  it("bez nazwy szablon dostaje kolejny numer", () => {
    otworz();
    fireEvent.click(screen.getByRole("button", { name: "Zapisz ten tydzień jako szablon" }));
    expect(screen.getByRole("button", { name: "Nałóż szablon Szablon 1 na ten tydzień" })).toBeInTheDocument();
  });

  it("pustego tygodnia nie da się zapisać", () => {
    otworz([null, null, null, null, null, null, null]);
    expect(screen.getByRole("button", { name: "Zapisz ten tydzień jako szablon" })).toBeDisabled();
  });

  it("nałożenie wpisuje zmiany w dni tygodnia, zostawia urlop i zamyka okno", () => {
    savePattern({ id: "w1", name: "Standard", steps: KROKI, kind: "week" });
    setDayEntry("2030-06-05", { type: "u" });
    const onOpenChange = otworz(null);
    const naloz = screen.getByRole("button", { name: "Nałóż szablon Standard na ten tydzień" });
    expect(naloz).toHaveTextContent("Pominie: 1 dzień urlopu.");
    fireEvent.click(naloz);
    expect(typ("2030-06-03")).toBe("e");
    expect(typ("2030-06-05")).toBe("u");
    expect(typ("2030-06-08")).toBe("b");
    expect(typ("2030-06-09")).toBeUndefined();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("w miesiącu zaczynającym się w sobotę dni szablonu trafiają na swoje dni tygodnia", () => {
    savePattern({ id: "w1", name: "Standard", steps: KROKI, kind: "week" });
    otworz(null, { label: "czerwiec", startKey: "2030-06-01", length: 30 });
    fireEvent.click(screen.getByRole("button", { name: "Nałóż szablon Standard na czerwiec" }));
    expect(typ("2030-06-01")).toBe("b");
    expect(typ("2030-06-02")).toBeUndefined();
    expect(typ("2030-06-03")).toBe("e");
    expect(typ("2030-07-01")).toBeUndefined();
  });

  it("usunięty szablon wraca po „Cofnij”", async () => {
    savePattern({ id: "w1", name: "Standard", steps: KROKI, kind: "week" });
    otworz(null);
    fireEvent.click(screen.getByRole("button", { name: "Usuń szablon Standard" }));
    expect(screen.getByText("Nie masz jeszcze szablonów")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Cofnij", hidden: true }));
    await waitFor(() => expect(screen.getByRole("button", { name: /^Nałóż szablon Standard/ })).toBeInTheDocument());
  });
});
