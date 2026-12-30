import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast, Toaster } from "sonner";
import { NotesProvider } from "@/hooks/NotesProvider";
import { hiddenViewsStore } from "@/lib/hiddenViews";
import { getViewPrefs } from "@/lib/viewPrefs";
import { themeHoursStore } from "@/lib/themeHours";
import { yjsStore } from "@/lib/yjsStore";
import { AppearanceSettings } from "./AppearanceSettings";

// Całe okno renderuje się w jsdom kilka sekund, gdy komputer liczy coś obok; to górna granica, nie czekanie.
vi.setConfig({ testTimeout: 20_000 });

/**
 * Zakładka Wygląd na prawdziwych ustawieniach. Kolory, kontrast, galeria stylów, kod wyglądu i karty na Dziś sprawdza e2e;
 * tu: który przełącznik co zapisuje, co się wtedy pokazuje i co robią dwa resety.
 */
function otworz() {
  render(<NotesProvider><AppearanceSettings /><Toaster /></NotesProvider>);
}
const wybor = (grupa: string, name: string) => within(screen.getByRole("radiogroup", { name: grupa })).getByRole("radio", { name });
const przycisk = (name: string | RegExp) => screen.getByRole("button", { name });
/** Przycisk układu, gęstości albo kolumn w sekcji o tym nagłówku (te same nazwy bywają w kilku). */
const wSekcji = (naglowek: string | RegExp, name: string) => {
  let el: HTMLElement | null = screen.getByRole("heading", { name: naglowek });
  while (el && !within(el).queryByRole("button", { name })) el = el.parentElement;
  return within(el!).getByRole("button", { name });
};
const rozwin = () => fireEvent.click(przycisk(/^Pokaż: kształt/));

/** Zwinięte listy części „Układ”. */
const dzialy = () => fireEvent.click(przycisk(/^Pokaż: widoczne 8 z 8/));
const widok = () => fireEvent.click(przycisk(/^Pokaż: widok notatek/));

function wyczyscUstawienia() {
  localStorage.clear();
  window.dispatchEvent(new StorageEvent("storage", { key: null }));
}

beforeEach(async () => {
  wyczyscUstawienia();
  HTMLElement.prototype.scrollIntoView = () => {};
  await yjsStore.resetForTests();
});
afterEach(async () => {
  toast.dismiss();
  cleanup();
  wyczyscUstawienia();
  await yjsStore.resetForTests();
});

describe("AppearanceSettings — wygląd", () => {
  it("godziny jasnego są tylko przy „Wg pory”; puste pole nie kasuje godziny", () => {
    otworz();
    expect(screen.queryByLabelText("Jasny od")).toBeNull();
    fireEvent.click(wybor("Jasność", "Wg pory"));
    fireEvent.change(screen.getByLabelText("Jasny od"), { target: { value: "06:15" } });
    fireEvent.change(screen.getByLabelText("do"), { target: { value: "" } });
    expect(themeHoursStore.get()).toEqual({ from: "06:15", to: "19:00" });
    fireEvent.click(wybor("Jasność", "Ciemny"));
    expect(screen.queryByLabelText("Jasny od")).toBeNull();
    expect(document.documentElement).toHaveClass("dark");
  });

  it("„Tryb budowa” włącza się od razu dla całej aplikacji", () => {
    otworz();
    fireEvent.click(wybor("Tryb budowa", "Włączony"));
    expect(wybor("Tryb budowa", "Włączony")).toBeChecked();
    expect(document.documentElement).toHaveAttribute("data-site");
    fireEvent.click(wybor("Tryb budowa", "Wyłączony"));
    expect(document.documentElement).not.toHaveAttribute("data-site");
  });

  it("wybór z „Zaawansowanych” zostaje, tak jak ich rozwinięcie", () => {
    otworz();
    rozwin();
    fireEvent.click(wybor("Ramki", "Wyraźne"));
    fireEvent.click(wybor("Kształt", "Ostry"));
    cleanup();
    otworz();
    expect(przycisk(/^Zwiń: kształt/)).toHaveAttribute("aria-expanded", "true");
    expect(wybor("Ramki", "Wyraźne")).toBeChecked();
    expect(wybor("Kształt", "Ostry")).toBeChecked();
  });

  it("skok do „Zaawansowanych” rozwija je i ustawia fokus na nagłówku", async () => {
    otworz();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Części Wyglądu" })).getByRole("link", { name: "Zaawansowane" }));
    expect(przycisk(/^Zwiń: kształt/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Zaawansowane" })).toHaveFocus());
  });

  it("reset wyglądu nie rusza układu, a „Cofnij” przywraca poprzedni wygląd", async () => {
    otworz();
    fireEvent.click(wybor("Tryb budowa", "Włączony"));
    widok();
    fireEvent.click(przycisk("Lista"));
    fireEvent.click(przycisk("Przywróć domyślny wygląd"));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Przywróć" }));
    expect(wybor("Tryb budowa", "Wyłączony")).toBeChecked();
    expect(getViewPrefs().layout).toBe("list");
    const dymek = (await screen.findByText("Przywrócono domyślny wygląd")).closest("li")!;
    fireEvent.click(within(dymek).getByRole("button", { name: "Cofnij" }));
    await waitFor(() => expect(wybor("Tryb budowa", "Włączony")).toBeChecked());
  });
});

describe("AppearanceSettings — układ", () => {
  it("wyłączony dział jest ukryty, a pozostałe zostają", () => {
    otworz();
    dzialy();
    const dlugi = screen.getByRole("switch", { name: "Długi" });
    expect(dlugi).toBeChecked();
    fireEvent.click(dlugi);
    expect(hiddenViewsStore.get()).toEqual(["debts"]);
    expect(dlugi).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Kalendarz" })).toBeChecked();
    fireEvent.click(dlugi);
    expect(hiddenViewsStore.get()).toEqual([]);
  });

  it("układ, gęstość, sortowanie i grupowanie zapisują się jako domyślne widoku", async () => {
    otworz();
    widok();
    fireEvent.click(przycisk("Tabela"));
    fireEvent.click(wSekcji("Gęstość", "Kompakt"));
    fireEvent.change(screen.getByLabelText("Sortuj wg"), { target: { value: "title" } });
    fireEvent.click(wybor("Grupuj wg", "Folder"));
    await waitFor(() => expect(getViewPrefs()).toMatchObject({ layout: "table", density: "compact", sortKey: "title", groupBy: "folder" }));
    expect(przycisk("Tabela")).toHaveAttribute("aria-pressed", "true");
    expect(przycisk("Mozaika")).toHaveAttribute("aria-pressed", "false");
  });

  it("wybrana liczba kolumn wyłącza „Auto”, a „Auto” ją znosi", () => {
    otworz();
    widok();
    expect(screen.getByRole("heading", { name: "Liczba kolumn (auto)" })).toBeInTheDocument();
    fireEvent.click(wSekcji(/^Liczba kolumn/, "3"));
    expect(screen.getByRole("heading", { name: "Liczba kolumn (3)" })).toBeInTheDocument();
    expect(przycisk("Auto (responsywne)")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(przycisk("Auto (responsywne)"));
    expect(screen.getByRole("heading", { name: "Liczba kolumn (auto)" })).toBeInTheDocument();
  });

  it("reset widoku wymienia zmienione ustawienia; „Anuluj” nic nie zmienia", () => {
    otworz();
    expect(przycisk("Przywróć domyślne")).toBeDisabled();
    widok();
    fireEvent.click(przycisk("Lista"));
    fireEvent.click(screen.getByRole("switch", { name: "Pokaż czas czytania" }));
    const czas = getViewPrefs().showReadingTime;
    fireEvent.click(przycisk("Przywróć domyślne"));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Zmienią się: układ, czas czytania.");
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Anuluj" }));
    expect(getViewPrefs().layout).toBe("list");
    fireEvent.click(przycisk("Przywróć domyślne"));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Przywróć domyślne" }));
    expect(getViewPrefs()).toMatchObject({ layout: "masonry", showReadingTime: !czas });
    expect(przycisk("Przywróć domyślne")).toBeDisabled();
  });
});

describe("AppearanceSettings — ruch", () => {
  it("„Ograniczone” wyłącza animacje, a opis mówi, co teraz działa", () => {
    otworz();
    fireEvent.click(wybor("Ruch i animacje", "Ograniczone"));
    expect(screen.getByText("Animacje, przejścia i efekty ruchu są wyłączone.")).toBeInTheDocument();
    fireEvent.click(wybor("Ruch i animacje", "System"));
    expect(screen.getByText(/Zgodnie z ustawieniem systemu \(teraz: pełne animacje\)/)).toBeInTheDocument();
  });
});
