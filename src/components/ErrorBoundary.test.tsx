import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ErrorBoundary } from "./ErrorBoundary";
import { ViewErrorBoundary } from "./ViewErrorBoundary";
import { clearDiagForTests, getDiagEntries } from "@/lib/diagnostics";

const kopia = vi.hoisted(() => ({ build: vi.fn(), download: vi.fn(), report: vi.fn() }));
vi.mock("@/lib/backup/build", () => ({ buildFullBackupWithReport: kopia.build, describeSkippedAttachments: () => null }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: kopia.download, saveBackupBlob: kopia.download, download: vi.fn() }));
vi.mock("@/lib/diagnosticsReport", () => ({ collectDiagReport: kopia.report }));

const Broken = ({ message }: { message: string }) => { throw new Error(message); };
// Chrome, Safari i Firefox nazywają ten sam błąd inaczej.
const CHUNK = ["Failed to fetch dynamically imported module: /assets/x.js", "Importing a module script failed.", "error loading dynamically imported module: /assets/x.js"];

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); kopia.build.mockReset(); kopia.download.mockReset(); kopia.report.mockReset(); clearDiagForTests(); });

describe("ekran błędu, gdy nie wczytał się plik aplikacji", () => {
  it.each(CHUNK)("tylko odświeżenie, bez kasowania danych: %s", (message) => {
    render(<ErrorBoundary><Broken message={message} /></ErrorBoundary>);
    expect(screen.getByRole("heading", { name: "Nie wczytała się część aplikacji" })).toBeTruthy();
    expect(screen.getAllByRole("button").map((b) => b.textContent?.trim())).toEqual(["Odśwież stronę"]);
  });

  it.each(CHUNK)("pojedynczy widok też proponuje samo odświeżenie: %s", (message) => {
    render(<ViewErrorBoundary name="Praca"><Broken message={message} /></ViewErrorBoundary>);
    expect(screen.getAllByRole("button").map((b) => b.textContent?.trim())).toEqual(["Odśwież stronę"]);
  });

  it("inny błąd: treść błędu, a kopia i raport przed kasowaniem", () => {
    render(<ErrorBoundary><Broken message="x is undefined" /></ErrorBoundary>);
    expect(screen.getByText("x is undefined")).toBeTruthy();
    expect(screen.getAllByRole("button").map((b) => b.textContent?.trim())).toEqual(["Spróbuj ponownie", "Odśwież stronę", "Pobierz kopię", "Pobierz raport", "Nic nie pomogło?"]);
  });
});

describe("ekran awarii aplikacji: wyjścia", () => {
  const crash = () => render(<ErrorBoundary><Broken message="x is undefined" /></ErrorBoundary>);
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  it("błąd trafia do dziennika diagnostycznego", () => {
    crash();
    expect(getDiagEntries().some((e) => e.source === "app" && e.message.includes("x is undefined"))).toBe(true);
  });

  it("kasowanie dopiero po rozwinięciu i po potwierdzeniu", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    localStorage.setItem("kaczy.test", "1");
    crash();
    expect(screen.queryByRole("button", { name: "Usuń dane z tego urządzenia" })).toBeNull();
    press("Nic nie pomogło?");
    expect(screen.getByText(/^To usunie z tego urządzenia wszystkie notatki, budowy, zdjęcia/)).toBeTruthy();
    press("Usuń dane z tego urządzenia");
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("kaczy.test")).toBe("1");
    localStorage.removeItem("kaczy.test");
  });

  it("kopia: nowy plik i liczba notatek na ekranie", async () => {
    kopia.build.mockResolvedValue({ backup: { notes: [{}, {}] }, attachments: {} });
    crash();
    press("Pobierz kopię");
    expect(await screen.findByText(/^Kopia gotowa, 2 notatki\./, undefined, { timeout: 5000 }) /* pierwsze leniwe wczytanie modułów kopii */).toBeTruthy();
    expect(kopia.download).toHaveBeenCalledTimes(1);
  });

  it("kopia bez notatek (baza nie odpowiada) ostrzega zamiast chwalić", async () => {
    kopia.build.mockResolvedValue({ backup: { notes: [] }, attachments: {} });
    crash();
    press("Pobierz kopię");
    expect(await screen.findByText(/^W kopii nie ma żadnych notatek ani budów/)).toBeTruthy();
  });

  it("same wpisy z budowy, bez notatek: kopia jest dobra", async () => {
    kopia.build.mockResolvedValue({ backup: { notes: [], study: JSON.stringify({ journal: [{ id: "a" }] }) }, attachments: {} });
    crash();
    press("Pobierz kopię");
    expect(await screen.findByText(/^Kopia gotowa/)).toBeTruthy();
  });

  it("raport tuż po północy: w nazwie pliku dzień lokalny, nie UTC", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-26T23:30:00Z")); // 27 grudnia, 00:30 w Polsce
      kopia.report.mockResolvedValue("raport");
      crash();
      press("Pobierz raport");
      expect(await screen.findByText(/^Raport gotowy/)).toBeTruthy();
      expect(kopia.download).toHaveBeenCalledWith(expect.anything(), "notatnik-diagnostyka-2026-12-27.txt");
    } finally {
      vi.useRealTimers();
    }
  });

  it("nieudana kopia i nieudany raport mówią o tym na ekranie, a przyciski wracają", async () => {
    kopia.build.mockRejectedValue(new Error("IndexedDB"));
    kopia.report.mockRejectedValue(new Error("brak pliku"));
    crash();
    press("Pobierz kopię");
    expect(await screen.findByText(/^Nie udało się zrobić kopii/)).toBeTruthy();
    press("Pobierz raport");
    expect(await screen.findByText(/^Nie udało się przygotować raportu/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pobierz kopię" })).toBeEnabled();
  });
});
