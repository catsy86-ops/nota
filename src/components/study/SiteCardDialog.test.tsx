import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { toast, Toaster } from "sonner";
import { setBillingModes, setLump } from "@/lib/study/billingStore";
import { getJobs, setJobMeta } from "@/lib/study/jobsStore";
import { resetStudyForTests } from "@/lib/study/data";
import { addJournalEntry, getStudy, saveSiteCard, setSiteArchived } from "@/lib/study/store";
import { yjsStore } from "@/lib/yjsStore";
import { SiteCardDialog } from "./SiteCardDialog";

// Całe okno renderuje się w jsdom kilka sekund, gdy komputer liczy coś obok; to górna granica, nie czekanie.
vi.setConfig({ testTimeout: 20_000 });

/**
 * Karta budowy na prawdziwym magazynie Pracy. Panele segmentów mają własne testy (`Site*Panel.test.tsx`), zdjęcia, ZIP
 * i PDF — e2e; tu jest to, co należy do samego okna: zapis danych przy wyjściu, segmenty, przejścia i archiwum.
 */

let nr = 0;
/** Karta pamięta ostatni segment budowy przez całą sesję, więc każdy test ma własną budowę. */
let id = "";

const PELNA = { name: "Lipowa 5", address: "ul. Lipowa 5, Kraków", investor: "Jan Kowalski", phone: "600 100 200", manager: "Ola", managerPhone: "601 000 000", access: "kod 1234#" };

function otworz(siteId: string | null = id) {
  const fns = { onOpenChange: vi.fn(), onShowEntries: vi.fn(), onReport: vi.fn(), onNewEntry: vi.fn() };
  render(<MemoryRouter><SiteCardDialog siteId={siteId} {...fns} /><Toaster /></MemoryRouter>);
  return fns;
}

const zapisana = (siteId = id) => getStudy().sites[siteId];
const karta = () => screen.getByRole("dialog", { name: "Lipowa 5" });
const segment = (name: string) => within(karta()).getByRole("tab", { name });
/** Zakładki Radixa przełączają się na `mousedown`, nie na `click`. */
const pokazSegment = (name: string) => fireEvent.mouseDown(segment(name), { button: 0 });
function edytujDane() {
  pokazSegment("Papiery");
  fireEvent.click(screen.getByRole("button", { name: /Edytuj dane/ }));
}
const wpisz = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const zamknij = () => fireEvent.keyDown(karta(), { key: "Escape" });
const dymek = async (text: string | RegExp) => (await screen.findByText(text)).closest("li")!;

beforeEach(async () => {
  localStorage.clear();
  await yjsStore.resetForTests();
  resetStudyForTests();
  id = `n-karta-${++nr}`;
});
afterEach(async () => {
  toast.dismiss();
  cleanup();
  localStorage.clear();
  await yjsStore.resetForTests();
});

describe("SiteCardDialog — pole pisane w chwili zamknięcia", () => {
  it("zakres prac zapisuje się także przy Escape, bez wyjścia z pola", async () => {
    saveSiteCard(id, PELNA);
    setJobMeta(id, {});
    otworz();
    const pole = (await screen.findByText("Co zrobić", {}, { timeout: 15_000 })).closest("label")!.querySelector("textarea")!;
    act(() => pole.focus());
    fireEvent.change(pole, { target: { value: "Wymiana pionu" } });
    zamknij();
    await waitFor(() => expect(getJobs().get(id)?.scope).toBe("Wymiana pionu"));
  });
});

describe("SiteCardDialog — nagłówek i szybkie akcje", () => {
  it("bez budowy (albo z nieznaną) okna nie ma", () => {
    otworz(null);
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    otworz("nie-ma-takiej");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("dojazd, telefony i dostęp biorą się z zapisanej karty", () => {
    saveSiteCard(id, PELNA);
    otworz();
    expect(screen.getByRole("link", { name: "Nawiguj" })).toHaveAttribute("href", expect.stringContaining(encodeURIComponent("Lipowa 5")));
    expect(screen.getByRole("link", { name: /^Zadzwoń do inwestora/ })).toHaveAttribute("href", expect.stringMatching(/^tel:.*600100200$/));
    expect(screen.getByRole("link", { name: /^Zadzwoń do kierownika/ })).toHaveAttribute("href", expect.stringMatching(/^tel:.*601000000$/));
    expect(screen.getByText("kod 1234#")).toBeInTheDocument();
  });

  it("budowa bez kontaktów nie ma pustych skrótów, a bez wpisów „Pokaż wpisy” i „Raport” są wyłączone", () => {
    saveSiteCard(id, { name: "Lipowa 5", address: "", investor: "" });
    otworz();
    expect(screen.queryByRole("link", { name: /Nawiguj|Zadzwoń|SMS/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Pokaż wpisy" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Raport" })).toBeDisabled();
  });
});

describe("SiteCardDialog — dane budowy", () => {
  beforeEach(() => { saveSiteCard(id, PELNA); });

  it("„Zapisz kartę” działa dopiero po zmianie i zapisuje pola", async () => {
    otworz();
    edytujDane();
    expect(screen.getByRole("button", { name: "Zapisz kartę" })).toBeDisabled();
    wpisz("Adres", "ul. Lipowa 7, Kraków");
    fireEvent.click(screen.getByRole("button", { name: "Zapisz kartę" }));
    expect(zapisana()).toMatchObject({ address: "ul. Lipowa 7, Kraków", investor: "Jan Kowalski", phone: PELNA.phone });
    expect(await screen.findByText("Zapisano kartę budowy")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz kartę" })).toBeDisabled();
  });

  it("zamknięcie okna zapisuje niezapisane zmiany", () => {
    const { onOpenChange } = otworz();
    edytujDane();
    wpisz("Kierownik budowy", "Ewa");
    zamknij();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(zapisana().manager).toBe("Ewa");
  });

  it("pusta nazwa: błąd przy polu, okno zostaje otwarte, a „Odrzuć zmiany” zamyka bez zapisu", async () => {
    const { onOpenChange } = otworz();
    edytujDane();
    wpisz("Nazwa", "  ");
    wpisz("Adres", "inny");
    expect(screen.getByLabelText("Nazwa")).toHaveAccessibleDescription("Podaj nazwę budowy");
    expect(screen.getByRole("button", { name: "Zapisz kartę" })).toBeDisabled();
    zamknij();
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.click(within(await dymek("Karta ma błąd: Podaj nazwę budowy")).getByRole("button", { name: "Odrzuć zmiany" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(zapisana()).toMatchObject({ name: "Lipowa 5", address: PELNA.address });
  });

  it("nazwa innej budowy jest zajęta i blokuje też przejście do nowego wpisu", async () => {
    saveSiteCard(`${id}-b`, { name: "Leśna 2", address: "", investor: "" });
    const { onNewEntry } = otworz();
    edytujDane();
    wpisz("Nazwa", "leśna 2");
    expect(screen.getByRole("alert")).toHaveTextContent("Jest już budowa „Leśna 2”");
    fireEvent.click(screen.getAllByRole("button", { name: "Wpis tutaj" })[0]);
    expect(onNewEntry).not.toHaveBeenCalled();
    expect(await screen.findByText(/Karta ma błąd/)).toBeInTheDocument();
  });

  it("zamknięcie karty nie cofa zmian z innego urządzenia, a własna zmiana się zapisuje", () => {
    otworz();
    edytujDane();
    wpisz("Kierownik budowy", "Ewa");
    act(() => { saveSiteCard(id, { ...PELNA, access: "kod 9999#", manager: "Ola" }); });
    expect(screen.getByLabelText("Dostęp do budowy")).toHaveValue("kod 9999#");
    zamknij();
    expect(zapisana()).toMatchObject({ access: "kod 9999#", manager: "Ewa" });
  });

  it("zmiana z innego urządzenia nie kasuje pisanego tekstu", () => {
    otworz();
    edytujDane();
    wpisz("Dostęp do budowy", "klucze u sąsiada");
    act(() => { saveSiteCard(id, { ...PELNA, address: "ul. Nowa 1" }); });
    expect(screen.getByLabelText("Dostęp do budowy")).toHaveValue("klucze u sąsiada");
  });
});

describe("SiteCardDialog — przejścia", () => {
  it("„Wpis tutaj”, „Pokaż wpisy” i „Raport” dostają tę budowę, a niezapisane dane są już w karcie", () => {
    saveSiteCard(id, PELNA);
    addJournalEntry({ kind: "note", topic: null, text: "Pion gotowy", site: "Lipowa 5" });
    const { onNewEntry, onShowEntries, onReport } = otworz();
    edytujDane();
    wpisz("Inwestor", "Anna Nowak");
    fireEvent.click(screen.getAllByRole("button", { name: "Wpis tutaj" })[0]);
    expect(onNewEntry).toHaveBeenCalledWith(id);
    expect(zapisana().investor).toBe("Anna Nowak");
    fireEvent.click(screen.getByRole("button", { name: "Pokaż wpisy" }));
    expect(onShowEntries).toHaveBeenCalledWith(id);
    fireEvent.click(screen.getByRole("button", { name: "Raport" }));
    expect(onReport).toHaveBeenCalledWith(id);
  });

  it("„Wpisz godziny” otwiera okno godzin dnia nad kartą", async () => {
    saveSiteCard(id, PELNA);
    otworz();
    fireEvent.click(screen.getAllByRole("button", { name: "Wpisz godziny" })[0]);
    expect(await screen.findByRole("dialog", { name: /godzin/i })).toBeInTheDocument();
  });
});

describe("SiteCardDialog — segmenty", () => {
  it("startuje od „Dziś”, a przy ponownym otwarciu wraca do ostatniego segmentu", () => {
    saveSiteCard(id, PELNA);
    otworz();
    expect(within(karta()).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Dziś", "Materiał", "Punkty", "Pieniądze", "Papiery"]);
    expect(segment("Dziś")).toHaveAttribute("aria-selected", "true");
    pokazSegment("Punkty");
    expect(segment("Punkty")).toHaveAttribute("aria-selected", "true");
    cleanup();
    otworz();
    expect(segment("Punkty")).toHaveAttribute("aria-selected", "true");
  });

  it("„Dodaj brak materiału” prowadzi do Materiału z kursorem w polu braku", () => {
    saveSiteCard(id, PELNA);
    otworz();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj brak materiału" }));
    expect(segment("Materiał")).toHaveAttribute("aria-selected", "true");
    expect(within(screen.getByRole("tabpanel", { name: "Materiał" })).getAllByRole("textbox").some((x) => x === document.activeElement)).toBe(true);
  });

  it("zlecenie własne ma „Zlecenie” zamiast „Pieniędzy” i od niego zaczyna", () => {
    saveSiteCard(id, PELNA);
    setJobMeta(id, {});
    otworz();
    expect(within(karta()).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Zlecenie", "Dziś", "Materiał", "Punkty", "Papiery"]);
    expect(segment("Zlecenie")).toHaveAttribute("aria-selected", "true");
  });

  it("budowa zamienia się w zlecenie własne, a „Cofnij” przywraca „Pieniądze”", async () => {
    saveSiteCard(id, PELNA);
    otworz();
    pokazSegment("Papiery");
    fireEvent.click(screen.getByRole("button", { name: /To zlecenie własne/ }));
    expect(getJobs().has(id)).toBe(true);
    expect(segment("Zlecenie")).toHaveAttribute("aria-selected", "true");
    fireEvent.click(within(await dymek(/to teraz zlecenie własne/)).getByRole("button", { name: "Cofnij" }));
    await waitFor(() => expect(getJobs().has(id)).toBe(false));
    expect(segment("Pieniądze")).toBeInTheDocument();
    expect(within(karta()).getAllByRole("tab").filter((t) => t.getAttribute("aria-selected") === "true")).toHaveLength(1);
  });
});

describe("SiteCardDialog — archiwum", () => {
  beforeEach(() => { saveSiteCard(id, PELNA); });

  it("archiwizacja pyta: „Anuluj” nic nie zmienia, „Zarchiwizuj” zapisuje zmiany z formularza i zamyka kartę", async () => {
    const { onOpenChange } = otworz();
    edytujDane();
    wpisz("Kierownik budowy", "Ewa");
    fireEvent.click(screen.getByRole("button", { name: "Do archiwum" }));
    const pytanie = () => screen.getByRole("alertdialog", { name: "Zarchiwizować „Lipowa 5”?" });
    fireEvent.click(within(pytanie()).getByRole("button", { name: "Anuluj" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(zapisana().archived).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: "Do archiwum" }));
    fireEvent.click(within(pytanie()).getByRole("button", { name: "Zarchiwizuj" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(zapisana().archived).toEqual(expect.any(Number));
    expect(zapisana().manager).toBe("Ewa");
  });

  it("zmniejszenie zdjęć jest wyłączone, dopóki nie zaznaczysz, i zmienia nazwę przycisku", () => {
    otworz();
    pokazSegment("Papiery");
    fireEvent.click(screen.getByRole("button", { name: "Do archiwum" }));
    const zip = screen.getByRole("checkbox", { name: /Zapisz paczkę ZIP/ });
    expect(zip).not.toBeChecked();
    fireEvent.click(zip);
    expect(screen.getByRole("button", { name: "Zapisz ZIP i zarchiwizuj" })).toBeInTheDocument();
  });

  it("nierozliczona kwota jest nazwana w pytaniu, zanim zniknie z Należności", () => {
    setBillingModes(id, ["lump"]);
    setLump(id, 1500);
    otworz();
    pokazSegment("Papiery");
    fireEvent.click(screen.getByRole("button", { name: "Do archiwum" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(/Nierozliczone: 1\s?500/);
  });

  it("budowa z archiwum wraca na listę bez pytania i bez zamykania karty", async () => {
    setSiteArchived(id, true);
    const { onOpenChange } = otworz();
    expect(screen.getByText(/w archiwum/)).toBeInTheDocument();
    pokazSegment("Papiery");
    fireEvent.click(screen.getByRole("button", { name: "Przywróć z archiwum" }));
    await waitFor(() => expect(zapisana().archived).toBeUndefined());
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Do archiwum" })).toBeInTheDocument();
  });
});
