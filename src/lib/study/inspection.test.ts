import { describe, expect, it } from "vitest";
import { closesInspection, INSPECTION_TEXT, inspectionBase, planInspection, plannedInspection, suggestedInspection } from "./inspection";
import { cleanServiceCalls, closeServiceCall, SERVICE_MAX, type ServiceCall } from "./service";

const signature = { image: "a".repeat(64), name: "Jan", at: new Date(2026, 11, 28, 9).getTime() };
const BASE = "2026-12-27";
const AT = new Date(2026, 11, 28, 10).getTime();
const plan = (calls: readonly ServiceCall[], due: string, base = BASE) => planInspection(calls, base, due, AT)!;

describe("następny przegląd", () => {
  it("5 lat od daty pomiarów, a bez niej od podpisu; niepodpisany nic nie proponuje", () => {
    expect(inspectionBase({ date: BASE })).toBeNull();
    expect(inspectionBase({ date: BASE, signature })).toBe(BASE);
    expect(inspectionBase({ signature })).toBe("2026-12-28");
    expect(suggestedInspection(BASE)).toBe("2031-12-27");
    expect(suggestedInspection("2028-02-29")).toBe("2033-02-28");
  });

  it("dodaje zwykłe zgłoszenie serwisu, a powtórka zmienia termin zamiast dodać drugie", () => {
    const first = plan([], "2031-12-27");
    expect(first).toEqual([{ id: "przeglad-2026-12-27", text: INSPECTION_TEXT, at: AT, due: "2031-12-27" }]);
    expect(cleanServiceCalls(first)).toEqual(first);
    // Drugie stuknięcie na liście sprzed zapisu daje to samo id.
    expect(plan([], "2031-12-27")).toEqual(first);
    expect(plan(first, "2030-06-01")).toEqual([{ ...first[0], due: "2030-06-01" }]);
    // Poprawiona data pomiarów dalej trafia w ten sam przegląd.
    expect(plan(first, "2031-12-20", "2026-12-20")).toHaveLength(1);
  });

  it("nowe pomiary przed terminem albo po nim zamykają poprzedni przegląd i planują następny", () => {
    const first = plan([], "2031-12-27");
    for (const base of ["2031-12-20", "2032-01-10"]) {
      expect(plannedInspection(first, base)).toBeUndefined();
      expect(closesInspection(first, base)).toBe(true);
      const now = new Date(2032, 0, 12).getTime();
      const next = planInspection(first, base, suggestedInspection(base), now)!;
      expect(next).toEqual([
        { ...first[0], done: now, solution: `Pomiary ${base.split("-").reverse().join(".")}` },
        { id: `przeglad-${base}`, text: INSPECTION_TEXT, at: now, due: suggestedInspection(base) },
      ]);
      expect(cleanServiceCalls(next)).toEqual(next);
    }
    expect(closesInspection(first, BASE)).toBe(false);
  });

  it("załatwiony przegląd nie jest następnym i zostaje na liście", () => {
    const first = plan([], "2031-12-27");
    const done = closeServiceCall(first, first[0].id, "", 2);
    const again = plan(done, "2031-12-27");
    expect(again).toHaveLength(2);
    expect(new Set(again.map((c) => c.id)).size).toBe(2);
    expect(again[0]).toEqual(done[0]);
  });

  it("zły dzień i pełna lista nic nie zapisują", () => {
    for (const due of ["", "2031-02-31", BASE, "2020-01-01"]) expect(planInspection([], BASE, due, 1)).toBeNull();
    const full = Array.from({ length: SERVICE_MAX }, (_, i) => ({ id: `v${i}`, text: "x", at: i }));
    expect(planInspection(full, BASE, "2031-12-27", 1)).toBeNull();
  });
});
