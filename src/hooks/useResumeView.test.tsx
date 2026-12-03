/**
 * Q3.4: wznowienie zainstalowanej aplikacji. Regresja 2026-11-29: efekt zależał od `navigate`, które w React Router 7
 * zmienia się przy każdej zmianie adresu — każde wejście na „/” (dolne menu → Notatki) przenosiło do ostatniego działu.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { act, render } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { useResumeView } from "./useResumeView";
import { writeLastSeen } from "@/lib/resumeView";

let path = "";
let go: (to: string) => void = () => {};
function Probe() {
  const navigate = useNavigate();
  useResumeView(navigate);
  const { pathname } = useLocation();
  // Zapis na zewnątrz w efekcie, nie w renderze (reguła react-hooks/globals).
  useEffect(() => {
    path = pathname;
    go = (to) => navigate(to);
  });
  return null;
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("standalone"), media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("useResumeView (zainstalowana aplikacja)", () => {
  it("zimny start z ikony wraca do ostatniego działu, ale późniejsze wejście na Notatki zostaje na Notatkach", () => {
    writeLastSeen({ at: Date.now() - 60_000, path: "/przypomnienia" });
    render(<MemoryRouter initialEntries={["/"]}><Probe /></MemoryRouter>);
    expect(path).toBe("/przypomnienia");
    act(() => go("/dzis"));
    act(() => go("/"));
    expect(path).toBe("/");
    act(() => go("/przypomnienia"));
    act(() => go("/"));
    expect(path).toBe("/");
  });
});
