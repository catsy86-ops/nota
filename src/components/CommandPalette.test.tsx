import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { NotesProvider } from "@/hooks/NotesProvider";
import { setViewHidden } from "@/lib/hiddenViews";
import { addDebt } from "@/lib/debts/store";
import { takeDebtPerson } from "@/lib/debts/focusPerson";
import { issueInvoice } from "@/lib/ksef/invoicesStore";
import { markNoteOpened } from "@/lib/lastOpened";
import { useSavedFilters } from "@/lib/savedFilters";
import type { Folder, Note } from "@/lib/types/note";
import { yjsStore } from "@/lib/yjsStore";
import { CommandPalette } from "./CommandPalette";

type Props = ComponentProps<typeof CommandPalette>;

/**
 * Paleta na prawdziwych folderach, filtrach i ustawieniach; notatki i akcje dostaje z góry, jak w aplikacji. Ranking
 * wyszukiwania i wyszukiwanie Pracy mają własne testy w `src/lib`, przejścia między działami — e2e.
 */
const notatka = (id: string, patch: Partial<Note> = {}): Note => ({
  id, title: id, content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1, ...patch,
});
const folder = (id: string, name: string, parentId: string | null = null): Folder => ({ id, name, parentId, order: 0, createdAt: 1 } as Folder);

function otworz(patch: Partial<Props> = {}) {
  const fns = {
    onOpenChange: vi.fn(), onOpenNote: vi.fn(), onNewNote: vi.fn(), onDailyNote: vi.fn(), onPeriodNote: vi.fn(), onGo: vi.fn(), onToggleTheme: vi.fn(),
    onOpenSettings: vi.fn(), onOpenStats: vi.fn(), onQuickInbox: vi.fn(), onReminder: vi.fn(), onOpenFocusMode: vi.fn(), onOpenShortcuts: vi.fn(), onGoFilter: vi.fn(),
    onTogglePin: vi.fn(), onArchive: vi.fn(), onTrash: vi.fn(), onDuplicate: vi.fn(), onToggleFavorite: vi.fn(), onMoveToFolder: vi.fn(),
  };
  render(<MemoryRouter><NotesProvider><CommandPalette open notes={[]} {...fns} {...patch} /></NotesProvider></MemoryRouter>);
  return fns;
}

const szukaj = (value: string) => fireEvent.change(screen.getByPlaceholderText(/^Szukaj notatek/), { target: { value } });
const grupa = (name: string | RegExp) => screen.getByRole("group", { name });
const pozycje = (name: string | RegExp) => within(grupa(name)).getAllByRole("option").map((o) => o.textContent?.trim());
const pozycja = (g: string | RegExp, name: string | RegExp) => within(grupa(g)).getByRole("option", { name });

function wyczyscUstawienia() {
  localStorage.clear();
  window.dispatchEvent(new StorageEvent("storage", { key: null }));
}

beforeEach(async () => {
  wyczyscUstawienia();
  HTMLElement.prototype.scrollIntoView = () => {};
  await yjsStore.resetForTests();
  await yjsStore.ready();
});
afterEach(async () => {
  cleanup();
  wyczyscUstawienia();
  await yjsStore.resetForTests();
});

describe("CommandPalette — szukanie notatek", () => {
  it("wynik otwiera notatkę i zamyka paletę, a zapytanie trafia do „Ostatnio szukane”", async () => {
    const notes = [notatka("a", { title: "Rura PEX" }), notatka("b", { title: "Mleko" })];
    const { onOpenChange, onOpenNote } = otworz({ notes });
    szukaj("rura");
    await waitFor(() => expect(pozycje("Notatki")).toEqual(["Rura PEX"]));
    fireEvent.click(pozycja("Notatki", "Rura PEX"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await waitFor(() => expect(onOpenNote).toHaveBeenCalledWith("a"));
    cleanup();
    otworz({ notes });
    fireEvent.click(pozycja("Ostatnio szukane", "rura"));
    expect(screen.getByPlaceholderText(/^Szukaj notatek/)).toHaveValue("rura");
  });

  it("notatka prywatna nie pojawia się ani tytułem, ani treścią, ani na liście ostatnich", async () => {
    markNoteOpened("t");
    otworz({ notes: [notatka("t", { title: "Tajny sejf", content: "kod 1234", locked: true }), notatka("j", { title: "Jawny sejf" })] });
    expect(screen.queryByText(/Tajny/)).toBeNull();
    szukaj("sejf");
    await waitFor(() => expect(pozycje("Notatki")).toEqual(["Jawny sejf"]));
    szukaj("kod 1234");
    await waitFor(() => expect(screen.queryByRole("group", { name: "Notatki" })).toBeNull());
    expect(screen.queryByText(/Tajny/)).toBeNull();
  });

  it("notatka z terminem jest w „Terminach”, a nie drugi raz w „Notatkach”", async () => {
    otworz({ notes: [notatka("a", { title: "Odbiór pieca", reminder: new Date(2030, 5, 1, 9, 30).getTime() }), notatka("b", { title: "Piec instrukcja" })] });
    szukaj("piec");
    await waitFor(() => expect(pozycja("Terminy", /Odbiór pieca/)).toHaveTextContent("9:30"));
    expect(pozycje("Notatki")).toEqual(["Piec instrukcja"]);
  });

  it("powyżej 30 trafień nagłówek mówi, ile pominięto", async () => {
    otworz({ notes: Array.from({ length: 34 }, (_, i) => notatka(`n${i}`, { title: `Rura ${i}` })) });
    szukaj("rura");
    await waitFor(() => expect(pozycje("Notatki — pokazano 30 z 34")).toHaveLength(30));
  });

  it("bez wyników proponuje notatkę o tym tytule", async () => {
    const { onNewNote } = otworz({ notes: [notatka("a", { title: "Mleko" })] });
    szukaj("  xyzzyq ");
    fireEvent.click(await screen.findByRole("button", { name: "Utwórz notatkę „xyzzyq”" }));
    await waitFor(() => expect(onNewNote).toHaveBeenCalledWith("xyzzyq"));
  });

  it("„Ostatnie notatki” idą od najnowszej, bez kosza, i znikają przy wpisywaniu", () => {
    ["a", "b", "k"].forEach((id, i) => markNoteOpened(id, 1000 + i));
    otworz({ notes: [notatka("a", { title: "Pierwsza" }), notatka("b", { title: "Druga" }), notatka("k", { title: "Kosz", trashed: true })] });
    expect(pozycje("Ostatnie notatki")).toEqual(["Druga", "Pierwsza"]);
    szukaj("p");
    expect(screen.queryByRole("group", { name: "Ostatnie notatki" })).toBeNull();
  });
});

describe("CommandPalette — „Ta notatka”", () => {
  it("bez bieżącej notatki grupy nie ma", () => {
    otworz({ notes: [notatka("a")] });
    expect(screen.queryByRole("group", { name: "Ta notatka" })).toBeNull();
  });

  it("akcje dotyczą bieżącej notatki", async () => {
    const fns = otworz({ currentNote: notatka("a", { title: "Rura" }) });
    fireEvent.click(pozycja("Ta notatka", "Przypnij"));
    fireEvent.click(pozycja("Ta notatka", "Do ulubionych"));
    fireEvent.click(pozycja("Ta notatka", "Duplikuj"));
    fireEvent.click(pozycja("Ta notatka", "Archiwizuj"));
    fireEvent.click(pozycja("Ta notatka", "Do kosza"));
    await waitFor(() => expect(fns.onTrash).toHaveBeenCalledWith("a"));
    expect(fns.onTogglePin).toHaveBeenCalledWith("a");
    expect(fns.onToggleFavorite).toHaveBeenCalledWith("a", true);
    expect(fns.onDuplicate).toHaveBeenCalledWith("a");
    expect(fns.onArchive).toHaveBeenCalledWith("a");
  });

  it("przypięta, ulubiona i zarchiwizowana ma akcje odwrotne", async () => {
    const { onToggleFavorite } = otworz({ currentNote: notatka("a", { pinned: true, favorite: true, archived: true }) });
    expect(pozycja("Ta notatka", "Odepnij")).toBeInTheDocument();
    expect(within(grupa("Ta notatka")).queryByRole("option", { name: "Archiwizuj" })).toBeNull();
    fireEvent.click(pozycja("Ta notatka", "Usuń z ulubionych"));
    await waitFor(() => expect(onToggleFavorite).toHaveBeenCalledWith("a", false));
  });

  it("notatki z kosza nie da się zmienić, a prywatnej wyeksportować ani zalinkować", () => {
    act(() => yjsStore.upsertFolder(folder("f", "Dom")));
    otworz({ currentNote: notatka("a", { title: "Rura", trashed: true }) });
    expect(within(grupa("Ta notatka")).queryByRole("option", { name: /Przypnij|ulubionych|Duplikuj|Archiwizuj|Do kosza|Przenieś|adres/ })).toBeNull();
    cleanup();
    otworz({ currentNote: notatka("a", { title: "Rura", locked: true }) });
    expect(pozycja("Ta notatka", "Przypnij")).toBeInTheDocument();
    expect(within(grupa("Ta notatka")).queryByRole("option", { name: /Eksportuj|Kopiuj link/ })).toBeNull();
  });

  it("„Przenieś do folderu…” pokazuje pełne ścieżki bez obecnego folderu; „Wróć” wraca", async () => {
    act(() => { yjsStore.upsertFolder(folder("dom", "Dom")); yjsStore.upsertFolder(folder("kuchnia", "Kuchnia", "dom")); yjsStore.upsertFolder(folder("auto", "Auto")); });
    const { onMoveToFolder } = otworz({ currentNote: notatka("a", { folderId: "auto" }) });
    const przenies = async () => fireEvent.click(await within(grupa("Ta notatka")).findByRole("option", { name: "Przenieś do folderu…" }));
    await przenies();
    expect([...pozycje("Przenieś do folderu")].sort()).toEqual(["Bez folderu", "Dom", "Dom / Kuchnia", "Wróć"]);
    fireEvent.click(pozycja("Przenieś do folderu", "Wróć"));
    await przenies();
    fireEvent.click(pozycja("Przenieś do folderu", "Dom / Kuchnia"));
    await waitFor(() => expect(onMoveToFolder).toHaveBeenCalledWith("a", "kuchnia"));
    fireEvent.click(pozycja("Przenieś do folderu", "Bez folderu"));
    await waitFor(() => expect(onMoveToFolder).toHaveBeenCalledWith("a", null));
  });
});

describe("CommandPalette — Długi i faktury", () => {
  it("dług znajduje się po osobie i po opisie, bez polskich znaków i bez kwoty; wybór otwiera osobę", async () => {
    addDebt({ person: "Łukasz", kind: "lent", amount: 12_300, note: "Płytki" });
    const { onGo } = otworz();
    szukaj("lukasz");
    expect(pozycje("Długi")).toEqual(["Łukasz"]);
    szukaj("plytki");
    expect(pozycje("Długi")).toEqual(["ŁukaszPłytki"]);
    fireEvent.click(pozycja("Długi", /Łukasz/));
    await waitFor(() => expect(onGo).toHaveBeenCalledWith("debts"));
    expect(takeDebtPerson()).toBe("łukasz");
  });

  it("faktura znajduje się po numerze i nabywcy", async () => {
    const issued = await issueInvoice("s1", {
      issueDate: "2026-11-11", saleDate: "2026-11-10", priceMode: "gross",
      seller: { name: "Jan Kowalski", nip: "5260250274", address1: "ul. Lipowa 5" }, buyer: { name: "Żaneta Wójcik", nip: "", address1: "ul. Polna 2" },
      lines: [{ name: "Wymiana baterii", unit: "szt.", qtyMilli: 1000, unitPrice: 12300, rate: 8 }],
    });
    if (!issued.ok) throw new Error("faktura niewystawiona");
    otworz();
    szukaj("zaneta wojcik");
    expect(pozycje("Faktury")).toEqual([`${issued.record.number}Żaneta Wójcik`]);
    szukaj(issued.record.number.toLowerCase());
    expect(pozycje("Faktury")).toHaveLength(1);
    setViewHidden("study", true);
    cleanup();
    otworz();
    szukaj("zaneta wojcik");
    expect(screen.queryByRole("group", { name: "Faktury" })).toBeNull();
  });

  it("ukryte Długi nie pokazują się w wynikach", () => {
    addDebt({ person: "Łukasz", kind: "lent", amount: 12_300, note: "Płytki" });
    setViewHidden("debts", true);
    otworz();
    szukaj("lukasz");
    expect(screen.queryByRole("group", { name: "Długi" })).toBeNull();
  });
});

describe("CommandPalette — nawigacja, filtry i ustawienia", () => {
  it("ukryty dział znika z „Nawigacji”, a użyty trafia do „Ostatnio użyte”", async () => {
    setViewHidden("debts", true);
    const { onGo } = otworz();
    expect(within(grupa("Nawigacja")).queryByRole("option", { name: "Długi" })).toBeNull();
    fireEvent.click(pozycja("Nawigacja", "Kalendarz"));
    await waitFor(() => expect(onGo).toHaveBeenCalledWith("calendar"));
    expect(pozycje("Ostatnio użyte")).toEqual(["Kalendarz"]);
  });

  it("zapisany filtr przechodzi do notatek z jego zapytaniem", async () => {
    const { onGoFilter } = otworz();
    const { add } = renderHook(() => useSavedFilters()).result.current;
    act(() => { add("Rury", "#praca rura"); });
    fireEvent.click(pozycja("Filtry", /^Rury/));
    await waitFor(() => expect(onGoFilter).toHaveBeenCalledWith("#praca rura"));
  });

  it("sekcję Ustawień da się znaleźć innym słowem i bez polskich znaków", async () => {
    const { onOpenSettings } = otworz();
    szukaj("rekawice");
    fireEvent.click(pozycja("Ustawienia", /^Tryb budowa/));
    await waitFor(() => expect(onOpenSettings).toHaveBeenCalledOnce());
    expect(screen.queryByText("Brak wyników.")).toBeNull();
  });

  it("„Koniec zmiany teraz” jest w Grafiku, a gdzie indziej nie, gdy żadna zmiana nie trwa", () => {
    otworz({ view: "shifts" });
    expect(screen.getByRole("option", { name: "Koniec zmiany teraz" })).toBeInTheDocument();
    cleanup();
    otworz({ view: "notes" });
    expect(screen.queryByRole("option", { name: "Koniec zmiany teraz" })).toBeNull();
  });
});
