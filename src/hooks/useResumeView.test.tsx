/**
 * Q3.4: wznowienie zainstalowanej aplikacji. Regresja 2026-11-29: każde wejście na „/” (dolne menu → Notatki)
 * przenosiło do ostatniego działu. Od scalenia z „Otwieraj na” zimny start rozstrzyga `applyStartView` przed
 * routerem — hook tylko zapisuje miejsce i obsługuje powrót po przerwie.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { act, render } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { useResumeView } from "./useResumeView";
import { readLastSeen, writeLastSeen } from "@/lib/resumeView";
import { startViewStore } from "@/lib/startView";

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

const setVisibility = (s: "hidden" | "visible") => act(() => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s });
  document.dispatchEvent(new Event("visibilitychange"));
});

beforeEach(() => {
  localStorage.clear();
  startViewStore.set("last");
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("standalone"), media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("useResumeView (zainstalowana aplikacja)", () => {
  it("montaż i kolejne wejścia na Notatki zostają na Notatkach", () => {
    writeLastSeen({ at: Date.now() - 60_000, path: "/przypomnienia" });
    render(<MemoryRouter initialEntries={["/"]}><Probe /></MemoryRouter>);
    expect(path).toBe("/");
    act(() => go("/przypomnienia"));
    act(() => go("/"));
    expect(path).toBe("/");
  });

  it("schowanie zapisuje miejsce; powrót po 4 h idzie do działu startowego", () => {
    const t0 = 1_800_000_000_000;
    const now = vi.spyOn(Date, "now").mockReturnValue(t0);
    startViewStore.set("study");
    render(<MemoryRouter initialEntries={["/kalendarz"]}><Probe /></MemoryRouter>);
    setVisibility("hidden");
    expect(readLastSeen()).toEqual({ at: t0, path: "/" });
    now.mockReturnValue(t0 + 5 * 60 * 60 * 1000);
    setVisibility("visible");
    expect(path).toBe("/praca");
  });
});
