import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { toast, Toaster } from "sonner";
import { NotesProvider } from "@/hooks/NotesProvider";
import { markNoteOpened } from "@/lib/lastOpened";
import { useSavedFilters } from "@/lib/savedFilters";
import { useSavedViews } from "@/lib/savedViews";
import { SIGNALS } from "@/lib/storage/names";
import type { Note } from "@/lib/types/note";
import { yjsStore } from "@/lib/yjsStore";
import { AppSidebar } from "./AppSidebar";
import { sidebarItems } from "./sidebar/sidebarItems";

type Props = ComponentProps<typeof AppSidebar>;

// Całe okno renderuje się w jsdom kilka sekund, gdy komputer liczy coś obok; to górna granica, nie czekanie.
vi.setConfig({ testTimeout: 20_000 });

/**
 * Pasek na prawdziwych notatkach, etykietach i folderach (dokument Yjs w pamięci). Przeciąganie notatek i animacje
 * sprawdzają e2e.
 */
const notatka = (id: string, patch: Partial<Note> = {}): Note => ({
  id, title: id, content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1, ...patch,
});

/** Notatka prywatna: dokument trzyma tylko szyfrogram, bez tytułu i treści. */
const prywatna = (id: string, patch: Partial<Note> = {}) => notatka(id, { title: "", locked: true, vault: "v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBB", ...patch });
const zapisz = (...notes: Note[]) => act(() => { notes.forEach((n) => yjsStore.upsertNote(n)); });
const etykiety = (id: string) => yjsStore.projectNotes().find((n) => n.id === id)?.labels;

/** Bieżący stan magazynów, które wystawiają tylko hooki. */
const filtry = () => renderHook(() => useSavedFilters()).result.current;
const widoki = () => renderHook(() => useSavedViews()).result.current;

function dodajFiltr(name: string, query: string) {
  const { add } = filtry();
  act(() => { add(name, query); });
}

function otworz(patch: Partial<Props> = {}) {
  const fns = {
    onClose: vi.fn(), onGoView: vi.fn(), onGoLabel: vi.fn(), onGoFolder: vi.fn(), onGoFilter: vi.fn(), onOpenView: vi.fn(), onOpenNote: vi.fn(),
    onLogoClick: vi.fn(), onToggleTheme: vi.fn(), onOpenPalette: vi.fn(), onOpenActions: vi.fn(), onOpenStats: vi.fn(), onOpenFocusMode: vi.fn(), onSettingsOpenChange: vi.fn(),
  };
  const props: Props = {
    open: true, view: "notes", activeLabel: null, activeFolder: null, search: "", dark: false,
    sidebarItems: sidebarItems({ inbox: 3, overdue: 0, trash: 0 }, { hasPrivate: true }), ...fns, ...patch,
  };
  const ui = (p: Props) => <NotesProvider><AppSidebar {...p} /><Toaster /></NotesProvider>;
  const { rerender } = render(ui(props));
  return { ...fns, zmien: (p: Partial<Props>) => rerender(ui({ ...props, ...p })) };
}

const przycisk = (name: string | RegExp) => screen.getByRole("button", { name });
/** Menu „⋯” wiersza otwarte z klawiatury (jsdom nie ma zdarzeń wskaźnika, na których otwiera się mysz). */
function wybierzZMenu(menu: string, akcja: string) {
  fireEvent.keyDown(przycisk(menu), { key: "Enter" });
  fireEvent.click(screen.getByRole("menuitem", { name: akcja }));
}
const cofnij = async (text: string | RegExp) => {
  const dymek = (await screen.findByText(text)).closest("li")!;
  fireEvent.click(within(dymek).getByRole("button", { name: "Cofnij" }));
};

/** Magazyny ustawień są wspólne dla modułu: czyste `localStorage` i zdarzenie `storage`, na które czytają się od nowa. */
function wyczyscUstawienia() {
  localStorage.clear();
  window.dispatchEvent(new StorageEvent("storage", { key: null }));
}

beforeEach(async () => {
  wyczyscUstawienia();
  await yjsStore.resetForTests();
  // Lista notatek pojawia się dopiero po otwarciu dokumentu z IndexedDB.
  await yjsStore.ready();
});
afterEach(async () => {
  toast.dismiss();
  cleanup();
  vi.restoreAllMocks();
  wyczyscUstawienia();
  await yjsStore.resetForTests();
});

describe("AppSidebar — działy", () => {
  it("otwarty dział jest oznaczony, a kliknięcie prowadzi do działu", () => {
    const { onGoView } = otworz();
    expect(przycisk("Notatki")).toHaveAttribute("aria-current", "page");
    expect(przycisk("Kalendarz")).not.toHaveAttribute("aria-current");
    fireEvent.click(przycisk("Kalendarz"));
    expect(onGoView).toHaveBeenCalledWith("calendar");
  });

  it("licznik jest tylko przy dziale, który ma coś do pokazania", () => {
    otworz();
    expect(przycisk(/^Skrzynka/)).toHaveTextContent("Skrzynka3");
    expect(przycisk("Terminy")).toHaveTextContent(/^Terminy$/);
  });

  it("„Osobiste” są zwinięte od startu; rozwinięcie zostaje po ponownym otwarciu", () => {
    otworz();
    expect(przycisk("Osobiste")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: "Długi" })).toBeNull();
    fireEvent.click(przycisk("Osobiste"));
    expect(przycisk("Długi")).toBeInTheDocument();
    cleanup();
    otworz();
    expect(przycisk("Długi")).toBeInTheDocument();
  });

  it("grupa z otwartym działem jest widoczna mimo zwinięcia", () => {
    otworz({ view: "debts" });
    expect(przycisk("Osobiste")).toHaveAttribute("aria-expanded", "true");
    expect(przycisk("Długi")).toHaveAttribute("aria-current", "page");
  });

  it("„Prywatne” to zapytanie: gasi „Notatki”, a „Notatki” je zdejmują", () => {
    const { onGoFilter, onGoView } = otworz({ search: "ma:prywatne" });
    expect(przycisk("Prywatne")).toHaveAttribute("aria-current", "page");
    expect(przycisk("Notatki")).not.toHaveAttribute("aria-current");
    fireEvent.click(przycisk("Notatki"));
    expect(onGoFilter).toHaveBeenCalledWith("");
    expect(onGoView).not.toHaveBeenCalled();
  });
});

describe("AppSidebar — ulubione i ostatnie", () => {
  it("ulubiona otwiera notatkę, prywatna jest podpisana ogólnie, a ponad dziesięć mówi, ile zostało", async () => {
    zapisz(
      notatka("n1", { title: "Zakupy", favorite: true, order: 0 }),
      prywatna("n2", { favorite: true, order: 1 }),
      ...Array.from({ length: 10 }, (_, i) => notatka(`r${i}`, { favorite: true, order: 2 + i })),
    );
    const { onOpenNote } = otworz();
    fireEvent.click(await screen.findByRole("button", { name: "Zakupy" }));
    expect(onOpenNote).toHaveBeenCalledWith("n1");
    expect(przycisk("Notatka prywatna")).toBeInTheDocument();
    expect(screen.getByText("i 2 więcej w Notatkach")).toBeInTheDocument();
  });

  it("„Ostatnie” po rozwinięciu pokazują otwierane notatki od najnowszej, bez prywatnych i bez kosza", async () => {
    zapisz(notatka("a", { title: "Pierwsza" }), notatka("b", { title: "Druga" }), prywatna("c"), notatka("d", { title: "Wyrzucona", trashed: true, trashedAt: 1 }));
    ["a", "b", "c", "d"].forEach((id, i) => markNoteOpened(id, 1000 + i));
    otworz();
    expect(screen.queryByRole("button", { name: "Druga" })).toBeNull();
    fireEvent.click(przycisk("Ostatnie"));
    const druga = await screen.findByRole("button", { name: "Druga" });
    expect(druga.compareDocumentPosition(przycisk("Pierwsza")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Wyrzucona|Notatka (prywatna|bez tytułu)/ })).toBeNull();
  });
});

describe("AppSidebar — zapisane filtry i widoki", () => {
  it("filtr pokazuje liczbę trafień, włącza się kliknięciem i gasi „Notatki”", async () => {
    zapisz(notatka("a", { title: "Rura PEX" }), notatka("b", { title: "Rura miedziana" }), notatka("c", { title: "Mleko" }));
    const { onGoFilter, zmien } = otworz();
    dodajFiltr("Rury", "rura");
    await waitFor(() => expect(przycisk(/^Rury/)).toHaveTextContent("Rury2"));
    fireEvent.click(przycisk(/^Rury/));
    expect(onGoFilter).toHaveBeenCalledWith("rura");
    zmien({ search: "Rura " });
    expect(przycisk(/^Rury/)).toHaveAttribute("aria-current", "page");
    expect(przycisk("Notatki")).not.toHaveAttribute("aria-current");
  });

  it("nazwa filtra: Esc zostawia starą, Enter zapisuje; usunięcie zdejmuje filtr", () => {
    otworz();
    dodajFiltr("Rury", "rura");
    const zmienNazwe = (value: string, key: string) => {
      wybierzZMenu("Akcje filtra Rury", "Zmień nazwę");
      const pole = screen.getByRole("textbox", { name: "Nazwa filtra" });
      fireEvent.change(pole, { target: { value } });
      fireEvent.keyDown(pole, { key });
    };
    zmienNazwe("Inna", "Escape");
    expect(filtry().filters[0].name).toBe("Rury");
    zmienNazwe("Instalacje", "Enter");
    expect(przycisk(/^Instalacje/)).toBeInTheDocument();
    wybierzZMenu("Akcje filtra Instalacje", "Usuń filtr");
    expect(filtry().filters).toEqual([]);
  });

  it("bieżący widok zapisuje się pod nazwą i otwiera; poza listą notatek zapisu nie ma", () => {
    const { onOpenView, zmien } = otworz({ search: "rura" });
    fireEvent.click(przycisk("Zapisz bieżący widok"));
    const pole = screen.getByPlaceholderText("Nazwa...");
    fireEvent.change(pole, { target: { value: "Robota" } });
    fireEvent.keyDown(pole, { key: "Enter" });
    expect(widoki()).toEqual([expect.objectContaining({ name: "Robota", query: "rura", source: { kind: "all" } })]);
    expect(przycisk("Robota")).toHaveAttribute("aria-current", "page");
    fireEvent.click(przycisk("Robota"));
    expect(onOpenView).toHaveBeenCalledWith(expect.objectContaining({ name: "Robota" }));
    zmien({ view: "calendar" });
    expect(przycisk("Zapisz bieżący widok")).toBeDisabled();
  });

  it("usunięty widok wraca po „Cofnij”", async () => {
    otworz();
    fireEvent.click(przycisk("Zapisz bieżący widok"));
    fireEvent.change(screen.getByPlaceholderText("Nazwa..."), { target: { value: "Robota" } });
    fireEvent.click(przycisk("Zapisz widok"));
    wybierzZMenu("Akcje widoku Robota", "Usuń widok");
    expect(widoki()).toEqual([]);
    await cofnij("Usunięto widok „Robota”");
    await waitFor(() => expect(widoki()).toHaveLength(1));
  });
});

describe("AppSidebar — etykiety i foldery", () => {
  const zmienEtykiete = (z: string, na: string) => {
    wybierzZMenu(`Akcje etykiety ${z}`, "Zmień nazwę");
    const pole = screen.getByDisplayValue(z);
    fireEvent.change(pole, { target: { value: na } });
    fireEvent.keyDown(pole, { key: "Enter" });
  };

  it("etykieta prowadzi do widoku etykiety i jest w nim oznaczona", async () => {
    act(() => yjsStore.addLabel("dom"));
    const { onGoLabel, zmien } = otworz();
    fireEvent.click(await screen.findByRole("button", { name: "dom" }));
    expect(onGoLabel).toHaveBeenCalledWith("dom");
    zmien({ view: "label", activeLabel: "dom" });
    expect(przycisk("dom")).toHaveAttribute("aria-current", "page");
  });

  it("scalenie etykiet podaje liczbę notatek, a „Cofnij” oddaje każdej dokładnie jej etykiety", async () => {
    act(() => { yjsStore.addLabel("dom"); yjsStore.addLabel("mieszkanie"); });
    zapisz(notatka("a", { labels: ["dom"] }), notatka("b", { labels: ["dom", "mieszkanie"] }), notatka("c", { labels: ["mieszkanie"] }));
    otworz();
    await screen.findByRole("button", { name: "dom" });
    zmienEtykiete("dom", "mieszkanie");
    expect([etykiety("a"), etykiety("b"), etykiety("c")]).toEqual([["mieszkanie"], ["mieszkanie"], ["mieszkanie"]]);
    await cofnij("Scalono #dom z #mieszkanie · 2 notatki");
    await waitFor(() => expect(etykiety("a")).toEqual(["dom"]));
    expect([...etykiety("b")!].sort()).toEqual(["dom", "mieszkanie"]);
    expect(etykiety("c")).toEqual(["mieszkanie"]);
    expect(przycisk("dom")).toBeInTheDocument();
  });

  it("po cofnięciu zwykłej zmiany nazwy nowa etykieta znika z listy", async () => {
    act(() => yjsStore.addLabel("dom"));
    zapisz(notatka("a", { labels: ["dom"] }));
    otworz();
    await screen.findByRole("button", { name: "dom" });
    zmienEtykiete("dom", "ogród");
    expect(etykiety("a")).toEqual(["ogród"]);
    await cofnij("Zmieniono #dom na #ogród · 1 notatka");
    await waitFor(() => expect(etykiety("a")).toEqual(["dom"]));
    expect(screen.queryByRole("button", { name: "ogród" })).toBeNull();
  });

  it("nowy folder pojawia się na liście i otwiera kliknięciem; pusta nazwa nic nie dodaje", async () => {
    const { onGoFolder } = otworz();
    fireEvent.click(przycisk("Nowy folder"));
    fireEvent.click(przycisk("Dodaj folder"));
    expect(yjsStore.projectFolders()).toEqual([]);
    fireEvent.change(screen.getByPlaceholderText("Nazwa..."), { target: { value: "Praca domowa" } });
    fireEvent.click(przycisk("Dodaj folder"));
    fireEvent.click(await screen.findByRole("button", { name: "Praca domowa" }));
    expect(onGoFolder).toHaveBeenCalledWith(yjsStore.projectFolders()[0].id);
  });
});

describe("AppSidebar — stopka", () => {
  it("szybkie akcje mają nazwy, a tryb ciemny mówi, czy jest włączony", () => {
    const { onOpenPalette, onToggleTheme, onSettingsOpenChange, zmien } = otworz();
    const stopka = within(screen.getByRole("group", { name: "Szybkie akcje" }));
    fireEvent.click(stopka.getByRole("button", { name: "Paleta poleceń" }));
    fireEvent.click(stopka.getByRole("button", { name: "Tryb ciemny" }));
    fireEvent.click(stopka.getByRole("button", { name: "Ustawienia" }));
    expect(onOpenPalette).toHaveBeenCalledOnce();
    expect(onToggleTheme).toHaveBeenCalledOnce();
    expect(onSettingsOpenChange).toHaveBeenCalledWith(true);
    expect(stopka.getByRole("button", { name: "Tryb ciemny" })).toHaveAttribute("aria-pressed", "false");
    zmien({ dark: true });
    expect(stopka.getByRole("button", { name: "Tryb ciemny" })).toHaveAttribute("aria-pressed", "true");
  });

  it("„Narzędzia” są zwinięte i po rozwinięciu otwierają statystyki i tryb skupienia", () => {
    const { onOpenStats, onOpenFocusMode } = otworz();
    expect(screen.queryByRole("button", { name: "Statystyki" })).toBeNull();
    fireEvent.click(przycisk("Narzędzia"));
    fireEvent.click(przycisk("Statystyki"));
    fireEvent.click(przycisk("Tryb skupienia"));
    expect(onOpenStats).toHaveBeenCalledOnce();
    expect(onOpenFocusMode).toHaveBeenCalledOnce();
  });
});

describe("AppSidebar — telefon", () => {
  function telefon() {
    const zwykle = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((q) => ({ ...zwykle(q), matches: q.includes("max-width: 767px") }));
  }

  it("jest oknem z nazwą, zamyka się Esc i oddaje fokus przyciskowi, który je otworzył", () => {
    telefon();
    const otwieracz = document.body.appendChild(document.createElement("button"));
    otwieracz.focus();
    const { onClose, zmien } = otworz();
    const okno = screen.getByRole("dialog", { name: "Menu działów" });
    expect(okno).toHaveAttribute("aria-modal", "true");
    expect(okno).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
    zmien({ open: false });
    expect(otwieracz).toHaveFocus();
    otwieracz.remove();
  });

  it("Tab zapętla się w pasku", () => {
    telefon();
    otworz();
    const pierwszy = document.activeElement as HTMLElement;
    fireEvent.keyDown(pierwszy, { key: "Tab", shiftKey: true });
    const ostatni = document.activeElement as HTMLElement;
    expect(ostatni).not.toBe(pierwszy);
    expect(screen.getByRole("dialog")).toContainElement(ostatni);
    fireEvent.keyDown(ostatni, { key: "Tab" });
    expect(pierwszy).toHaveFocus();
  });

  it("„O aplikacji” najpierw zamyka pasek", () => {
    telefon();
    const about = vi.fn();
    window.addEventListener(SIGNALS.about, about);
    const { onClose } = otworz();
    fireEvent.click(przycisk("O aplikacji"));
    expect(onClose).toHaveBeenCalledOnce();
    expect(about).toHaveBeenCalledOnce();
    window.removeEventListener(SIGNALS.about, about);
  });
});
