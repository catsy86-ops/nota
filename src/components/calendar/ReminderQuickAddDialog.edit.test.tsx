import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Note } from "@/lib/types/note";
import { ReminderQuickAddDialog, type ReminderEditTarget } from "./ReminderQuickAddDialog";

type Props = ComponentProps<typeof ReminderQuickAddDialog>;

const notatka = (id: string, patch: Partial<Note> = {}): Note => ({
  id, title: id, content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", favorite: false, folderId: null, checklist: [], createdAt: 1, updatedAt: 1, ...patch,
} as unknown as Note);

/** Poniedziałek. */
const DZIEN = new Date(2030, 5, 3);
const o = (h: number, m = 0, d = 3) => new Date(2030, 5, d, h, m).getTime();

function otworz(patch: Partial<Props> = {}) {
  const fns = {
    onOpenChange: vi.fn(), onCreateNote: vi.fn(), onAttachReminder: vi.fn(), onClearReminder: vi.fn(), onSkipOccurrence: vi.fn(), onOpenNote: vi.fn(),
  };
  render(<ReminderQuickAddDialog open day={DZIEN} notes={[]} {...fns} {...patch} />);
  return fns;
}

const edycja = (patch: Partial<ReminderEditTarget> = {}): ReminderEditTarget => ({ noteId: "n1", at: o(15), repeat: { kind: "none" }, isSeries: false, ...patch });
const tresc = () => screen.getByRole("textbox", { name: "Treść nowej notatki z terminem" });
const utworz = () => screen.getByRole("button", { name: "Utwórz notatkę z terminem" });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2030, 5, 1, 12, 0));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ReminderQuickAddDialog — nowy termin", () => {
  it("bez treści nie ma czego zapisać", () => {
    otworz();
    expect(utworz()).toBeDisabled();
  });

  it("„jutro 15:00 dentysta” ustawia dzień, godzinę i sam tytuł", () => {
    const { onCreateNote, onOpenChange } = otworz();
    fireEvent.change(tresc(), { target: { value: "jutro 15:00 dentysta" } });
    expect(screen.getByLabelText("Dzień przypomnienia")).toHaveValue("2030-06-02");
    expect(screen.getByLabelText("Godzina przypomnienia")).toHaveValue("15:00");
    fireEvent.keyDown(tresc(), { key: "Enter" });
    expect(onCreateNote).toHaveBeenCalledOnce();
    expect(onCreateNote.mock.calls[0].slice(0, 2)).toEqual(["dentysta", o(15, 0, 2)]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("wybrany dzień zostaje podczas pisania, a ustępuje nowej dacie w tekście", () => {
    otworz();
    const dzien = screen.getByLabelText("Dzień przypomnienia");
    fireEvent.change(dzien, { target: { value: "2030-06-07" } });
    for (const v of ["d", "dentysta"]) fireEvent.change(tresc(), { target: { value: v } });
    expect(dzien).toHaveValue("2030-06-07");
    fireEvent.change(tresc(), { target: { value: "jutro dentysta" } });
    expect(dzien).toHaveValue("2030-06-02");
    fireEvent.change(dzien, { target: { value: "2030-06-07" } });
    fireEvent.change(tresc(), { target: { value: "jutro dentysta 2" } });
    expect(dzien).toHaveValue("2030-06-07");
  });

  it("ręcznie zmieniona godzina wygrywa z godziną z tekstu", () => {
    const { onCreateNote } = otworz();
    fireEvent.change(tresc(), { target: { value: "jutro 15:00 dentysta" } });
    fireEvent.change(screen.getByLabelText("Godzina przypomnienia"), { target: { value: "17:30" } });
    fireEvent.click(utworz());
    expect(onCreateNote.mock.calls[0][1]).toBe(o(17, 30, 2));
  });

  // Pole treści i okno słuchają tego samego klawisza (błąd z 2026-12-24: powstawały dwie notatki).
  it("Ctrl+Enter w polu treści tworzy jedną notatkę", () => {
    const { onCreateNote } = otworz();
    fireEvent.change(tresc(), { target: { value: "dentysta" } });
    fireEvent.keyDown(tresc(), { key: "Enter", ctrlKey: true });
    expect(onCreateNote).toHaveBeenCalledTimes(1);
  });

  it("„Cały dzień” chowa godzinę i zapisuje termin całodniowy", () => {
    const { onCreateNote } = otworz();
    fireEvent.change(tresc(), { target: { value: "urodziny" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Cały dzień" }));
    expect(screen.queryByLabelText("Godzina przypomnienia")).toBeNull();
    fireEvent.click(utworz());
    expect(onCreateNote.mock.calls[0].slice(0, 4)).toEqual(["urodziny", o(9), { kind: "none" }, true]);
  });

  it("termin w przeszłości ostrzega, ale da się zapisać", () => {
    otworz({ startTime: "10:00" });
    fireEvent.change(tresc(), { target: { value: "zaległe" } });
    fireEvent.change(screen.getByLabelText("Dzień przypomnienia"), { target: { value: "2030-05-30" } });
    expect(screen.getByText(/Ten termin jest w przeszłości/)).toBeInTheDocument();
    expect(utworz()).toBeEnabled();
  });

  it("godzina, której nie ma przy zmianie czasu, blokuje zapis i mówi dlaczego", () => {
    otworz({ day: new Date(2031, 2, 30) });
    fireEvent.change(tresc(), { target: { value: "budzik" } });
    fireEvent.change(screen.getByLabelText("Godzina przypomnienia"), { target: { value: "02:30" } });
    expect(screen.getByText(/Tej godziny nie ma tego dnia/)).toBeInTheDocument();
    expect(utworz()).toBeDisabled();
  });

  it("termin w godzinach zmiany z Grafiku tylko ostrzega", () => {
    const shiftOf = () => ({ id: "e", name: "Dniówka", short: "8", color: "#ec4899", start: "08:00", end: "16:00", breakMin: 0, kind: "work" as const });
    otworz({ shiftOf, startTime: "10:00" });
    fireEvent.change(tresc(), { target: { value: "telefon" } });
    expect(screen.getByText(/wypada w czasie zmiany: Dniówka \(08:00–16:00\)/)).toBeInTheDocument();
    expect(utworz()).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Godzina przypomnienia"), { target: { value: "18:00" } });
    expect(screen.queryByText(/wypada w czasie zmiany/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Godzina przypomnienia"), { target: { value: "10:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Ustaw po zmianie" }));
    expect(screen.getByLabelText("Godzina przypomnienia")).toHaveValue("16:00");
    expect(screen.queryByText(/wypada w czasie zmiany/)).toBeNull();
  });
});

describe("ReminderQuickAddDialog — przypięcie do istniejącej notatki", () => {
  it("podpowiada notatki bez kosza i archiwum, najpierw te bez terminu, a prywatnej nie zdradza", () => {
    const { onAttachReminder, onCreateNote } = otworz({
      startTime: "10:00",
      notes: [
        notatka("z-terminem", { title: "Z terminem", reminder: o(12, 0, 5), updatedAt: 9 }),
        notatka("wolna", { title: "Wolna", updatedAt: 5 }),
        notatka("tajna", { title: "Hasła", locked: true, updatedAt: 4 }),
        notatka("kosz", { title: "W koszu", trashed: true }),
        notatka("arch", { title: "W archiwum", archived: true }),
      ],
    });
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Przypnij do istniejącej notatki" }));
    const pozycje = within(screen.getByRole("list")).getAllByRole("button");
    expect(pozycje.map((b) => b.textContent)).toEqual(["Wolna", "Notatka prywatna", expect.stringMatching(/^Z terminemzastąpi termin:/)]);
    fireEvent.click(pozycje[0]);
    expect(onAttachReminder).toHaveBeenCalledOnce();
    expect(onAttachReminder.mock.calls[0].slice(0, 2)).toEqual(["wolna", o(10)]);
    expect(onCreateNote).not.toHaveBeenCalled();
  });
});

describe("ReminderQuickAddDialog — edycja terminu", () => {
  const notes = [notatka("n1", { title: "Dentysta" })];

  it("pokazuje zapisaną godzinę i zapisuje zmianę dnia na tej samej notatce", () => {
    const { onAttachReminder } = otworz({ edit: edycja(), notes });
    expect(screen.getByRole("dialog", { name: "Zmień termin" })).toHaveAccessibleDescription("Dentysta");
    expect(screen.getByLabelText("Godzina przypomnienia")).toHaveValue("15:00");
    fireEvent.change(screen.getByLabelText("Dzień przypomnienia"), { target: { value: "2030-06-07" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz termin" }));
    expect(onAttachReminder.mock.calls[0].slice(0, 2)).toEqual(["n1", o(15, 0, 7)]);
  });

  it("pojedynczy termin da się usunąć; „Pomiń to wystąpienie” jest tylko przy serii", () => {
    const { onClearReminder } = otworz({ edit: edycja(), notes });
    expect(screen.queryByRole("button", { name: "Pomiń to wystąpienie" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Usuń termin" }));
    expect(onClearReminder).toHaveBeenCalledWith("n1");
  });

  it("seria: pominięcie przekazuje najbliższy termin, a usunięcie nazywa całą serię", () => {
    const { onSkipOccurrence } = otworz({ edit: edycja({ isSeries: true, repeat: { kind: "daily" } }), notes });
    expect(screen.getByText(/przesuwa całą serię/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Usuń całą serię" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pomiń to wystąpienie" }));
    expect(onSkipOccurrence).toHaveBeenCalledWith("n1", o(15), { kind: "daily" });
  });

  it("odłożone wystąpienie serii zapisuje się bez ruszania reszty", () => {
    const { onAttachReminder } = otworz({ edit: edycja({ isSeries: true, repeat: { kind: "daily" }, base: o(12) }), notes });
    expect(screen.getByText(/Zmiana zostaje w tym jednym wystąpieniu/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Zapisz termin" }));
    expect(onAttachReminder.mock.calls[0][4]).toBe(o(12));
  });

  it("koniec serii przed jej terminem blokuje zapis", () => {
    otworz({ edit: edycja({ isSeries: true, repeat: { kind: "daily" }, until: new Date(2030, 5, 1).getTime() }), notes });
    expect(screen.getByRole("button", { name: "Zapisz termin" })).toBeDisabled();
  });

  it("„Otwórz notatkę” prowadzi do notatki terminu", () => {
    const { onOpenNote, onOpenChange } = otworz({ edit: edycja(), notes });
    fireEvent.click(screen.getByRole("button", { name: "Otwórz notatkę" }));
    expect(onOpenNote).toHaveBeenCalledWith("n1");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("ReminderQuickAddDialog — czas trwania", () => {
  const trwa = () => screen.getByRole("combobox", { name: "Trwa" });
  const wpisz = () => fireEvent.change(tresc(), { target: { value: "odbiór" } });

  it("bez wyboru zapisuje termin bez czasu trwania, wybrany idzie do zapisu", () => {
    const { onCreateNote } = otworz();
    wpisz();
    fireEvent.change(trwa(), { target: { value: "90" } });
    fireEvent.click(utworz());
    expect(onCreateNote.mock.calls[0][6]).toBe(90);
    cleanup();
    const drugi = otworz();
    wpisz();
    fireEvent.click(utworz());
    expect(drugi.onCreateNote.mock.calls[0][6]).toBeNull();
  });

  it("„Do godziny…” liczy czas z godziny końca, także następnego dnia", () => {
    const { onCreateNote } = otworz({ startTime: "22:00" });
    wpisz();
    fireEvent.change(trwa(), { target: { value: "custom" } });
    fireEvent.change(screen.getByLabelText("Godzina końca"), { target: { value: "01:15" } });
    expect(screen.getByText("3 h 15 min, do następnego dnia")).toBeInTheDocument();
    fireEvent.click(utworz());
    expect(onCreateNote.mock.calls[0][6]).toBe(195);
  });

  it("„Cały dzień” chowa pole i zdejmuje czas trwania", () => {
    const { onAttachReminder } = otworz({ edit: edycja({ duration: 50 }), notes: [notatka("n1", { reminder: o(15) })] });
    expect(screen.getByLabelText("Godzina końca")).toHaveValue("15:50");
    fireEvent.click(screen.getByRole("checkbox", { name: "Cały dzień" }));
    expect(screen.queryByRole("combobox", { name: "Trwa" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Zapisz termin" }));
    expect(onAttachReminder.mock.calls[0][7]).toBeNull();
  });

  it("ostrzega, gdy termin sprzed zmiany na nią zachodzi", () => {
    const zmiana = { id: "s", name: "Rano", short: "R", color: "#123456", start: "08:00", end: "16:00", breakMin: 0 } as ReturnType<NonNullable<Props["shiftOf"]>>;
    otworz({ startTime: "07:00", shiftOf: (k) => (k === "2030-06-03" ? zmiana : undefined) });
    expect(screen.queryByText(/zachodzi na zmianę/)).toBeNull();
    fireEvent.change(trwa(), { target: { value: "120" } });
    expect(screen.getByText(/zachodzi na zmianę: Rano/)).toBeInTheDocument();
  });
});
