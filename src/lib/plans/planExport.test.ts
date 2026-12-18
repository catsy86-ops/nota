import { afterEach, describe, expect, it } from "vitest";
import { exportName, resolveVars } from "./planExport";

afterEach(() => {
  document.documentElement.style.removeProperty("--primary");
  document.documentElement.style.removeProperty("--destructive");
});

describe("eksport planu: nazwa pliku (Fala 0.4)", () => {
  it("bez znaków zabronionych w nazwach plików i podwójnych spacji; pusta — „plan”; najwyżej 80 znaków przed rozszerzeniem", () => {
    expect(exportName("Parter / instalacje: C.O.?", "png")).toBe("Parter instalacje C.O..png");
    expect(exportName("  <>|  ", "pdf")).toBe("plan.pdf");
    expect(exportName("x".repeat(200), "pdf")).toBe(`${"x".repeat(80)}.pdf`);
  });
});

describe("eksport planu: kolory z motywu w SVG nakładki (Fala 0.4)", () => {
  it("var(--…) w fill, stroke i style zamienia na wartość z CSS strony", () => {
    document.documentElement.style.setProperty("--primary", "#1565c0");
    document.documentElement.style.setProperty("--destructive", "#c62828");
    const out = resolveVars('<g><path stroke="var(--primary)" fill="none"/><circle style="fill: var(--destructive)"/></g>');
    expect(out).toContain('stroke="#1565c0"');
    expect(out).toContain('style="fill: #c62828"');
  });

  it("tekst znacznika z „var(--x)” zostaje dosłowny (to treść, nie kolor); nieznana zmienna zostaje bez zmian", () => {
    document.documentElement.style.setProperty("--primary", "#1565c0");
    const out = resolveVars('<text fill="var(--brak)">uwaga var(--primary) w opisie</text>');
    expect(out).toContain('fill="var(--brak)"');
    expect(out).toContain(">uwaga var(--primary) w opisie</text>");
  });
});
