import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PipeRoute } from "@/lib/plans/model";
import { RouteSection, ScaleSection } from "./PlanPanel";

const noop = () => {};

describe("panele edytora planów (P1: Field i Input zamiast surowych pól)", () => {
  it("skala: długość w polu z jednostką, za krótki odcinek to błąd przy polu i blokuje zapis", () => {
    const onSave = vi.fn();
    render(<ScaleSection mode="calibrate" calibration={null} calDraft={[{ x: 0, y: 0 }, { x: 5, y: 0 }]} mpp={null}
      onStart={noop} onSave={onSave} onCancel={noop} onClear={noop} />);
    const input = screen.getByLabelText("Długość w metrach");
    fireEvent.change(input, { target: { value: "2" } });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toMatch(/za krótki/);
    expect((screen.getByRole("button", { name: "Zapisz skalę" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("skala: poprawna długość zapisuje się po przecinku", () => {
    const onSave = vi.fn();
    render(<ScaleSection mode="calibrate" calibration={null} calDraft={[{ x: 0, y: 0 }, { x: 500, y: 0 }]} mpp={null}
      onStart={noop} onSave={onSave} onCancel={noop} onClear={noop} />);
    fireEvent.change(screen.getByLabelText("Długość w metrach"), { target: { value: "4,2" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz skalę" }));
    expect(onSave).toHaveBeenCalledWith(4.2);
  });

  it("trasa: zła średnica to błąd przy polu i nie trafia do zapisu", () => {
    const onChange = vi.fn();
    const route: PipeRoute = { id: "r1", system: "cold", pts: [0, 0, 100, 0], source: "manual", verified: true, at: 1 };
    render(<RouteSection route={route} mpp={null} onChange={onChange} onDelete={noop} suggestions={[]} onFocusText={noop} />);
    const input = screen.getByLabelText("Średnica (mm)");
    fireEvent.change(input, { target: { value: "2" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "16" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith({ ...route, diameterMm: 16 });
  });
});
