import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { JournalEntry } from "@/lib/study/yStudy";
import { clearJournalDraft, getJournalDraft, patchJournalDraft } from "@/lib/study/draft";
import { closeJournalSheet, openJournalEdit, openJournalSheet } from "@/lib/study/entrySheet";

const addJournalEntry = vi.fn();
const updateJournalEntry = vi.fn();
const trashJournalEntry = vi.fn();
const toastWithUndo = vi.fn();

vi.mock("@/lib/study/store", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/study/store")>();
  return {
    ...real,
    useStudy: () => ({ journal: [], sites: {}, site: "Dom Kowalski", custom: [], warnings: {} }), useStudyJournal: () => ({ journal: [], sites: {}, site: "Dom Kowalski", custom: [], warnings: {} }).journal, useStudySites: () => ({ journal: [], sites: {}, site: "Dom Kowalski", custom: [], warnings: {} }).sites, useStudySlice: (sel: (s: never) => unknown) => sel(({ journal: [], sites: {}, site: "Dom Kowalski", custom: [], warnings: {} }) as never),
    addJournalEntry: (...a: unknown[]) => addJournalEntry(...a),
    updateJournalEntry: (...a: unknown[]) => updateJournalEntry(...a),
    setSite: vi.fn(),
    setSiteGeo: vi.fn(),
    setSiteShortages: vi.fn(),
    setSiteStages: vi.fn(),
    columnOf: () => "todo",
  };
});
vi.mock("@/lib/study/journalTrash", async (original) => ({ ...(await original<typeof import("@/lib/study/journalTrash")>()), trashJournalEntry: (...a: unknown[]) => trashJournalEntry(...a) }));
vi.mock("@/lib/undoToast", () => ({ toastWithUndo: (...a: unknown[]) => toastWithUndo(...a) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
const dictation = vi.hoisted(() => ({ onRecord: undefined as (() => void) | undefined }));
vi.mock("@/hooks/useDictation", () => ({
  RECORD_INSTEAD_TOAST: "record-instead",
  useDictation: (_onText: unknown, onRecord?: () => void) => { dictation.onRecord = onRecord; return { supported: false, listening: false, toggle: vi.fn() }; },
}));
vi.mock("@/lib/voiceSupport", async (original) => ({ ...(await original<typeof import("@/lib/voiceSupport")>()), canRecordVoice: () => true, preloadVoiceParts: () => {} }));
vi.mock("@/components/VoiceRecorderPart", () => ({ VoiceRecorderPart: () => <p>nagrywa</p> }));
vi.mock("./HeightsSheet", () => ({ HeightsButton: () => null }));
vi.mock("./PressureTestFields", () => ({ PressureTestFields: () => null }));
vi.mock("./FittingsFields", () => ({ FittingsFields: () => null }));
vi.mock("@/components/DrawingCanvas", () => ({ DrawingCanvas: () => null }));
vi.mock("@/lib/storagePersistence", () => ({ requestPersistentStorage: vi.fn() }));

const { JournalEntrySheet } = await import("./JournalEntrySheet");
const { getParkedTests, updateParkedTest } = await import("@/lib/study/parkedTests");
const { cancelRun, defaultTest, startRun } = await import("@/lib/study/pressureTest");

const renderSheet = () => render(<JournalEntrySheet onPractice={vi.fn()} />);
const textArea = () => document.querySelector("textarea") as HTMLTextAreaElement;

const savedEntry: JournalEntry = {
  id: "e1", at: new Date(2026, 9, 14, 12).getTime(), kind: "problem", topic: null, text: "Przeciek przy kolanie",
  site: "Dom Kowalski", siteId: "dom-kowalski", checked: [], images: [], fittings: [],
};

beforeEach(() => {
  addJournalEntry.mockReset().mockReturnValue(null);
  updateJournalEntry.mockReset();
  trashJournalEntry.mockReset();
  toastWithUndo.mockReset();
  clearJournalDraft();
});

afterEach(() => {
  cleanup();
  closeJournalSheet();
});

describe("JournalEntrySheet — wpis z budowy", () => {
  it("nowy wpis: wybór rodzaju zapisuje się w szkicu", () => {
    openJournalSheet();
    renderSheet();
    expect(screen.getByText("Wpis z budowy")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Problem" }));
    expect(getJournalDraft().kind).toBe("problem");
  });

  it("pusty wpis nie zapisuje się i zostawia arkusz otwarty", () => {
    openJournalSheet();
    renderSheet();
    fireEvent.click(screen.getByRole("button", { name: "Zapisz wpis" }));

    expect(addJournalEntry).toHaveBeenCalledTimes(1);
    expect(addJournalEntry.mock.calls[0][0]).toMatchObject({ kind: "ok", text: "" });
    expect(screen.getByTestId("journal-entry-sheet")).toBeInTheDocument();
  });

  it("„Zapisz” z samą próbą odkłada ją na kartę, a wybrany rodzaj zostaje w szkicu i prosi o treść", () => {
    const test = startRun(defaultTest("proba-wody"), 6, 30, Date.now());
    patchJournalDraft({ test, kind: "problem" });
    openJournalSheet();
    renderSheet();
    fireEvent.click(screen.getByRole("button", { name: "Zapisz wpis" }));
    expect(screen.getByTestId("journal-entry-sheet")).toBeInTheDocument();
    expect(getJournalDraft()).toMatchObject({ kind: "problem", test: { startedAt: test.startedAt } });
    expect(getParkedTests()).toEqual([]);

    fireEvent.click(screen.getByRole("radio", { name: "Zrobione" }));
    fireEvent.click(screen.getByRole("button", { name: "Zapisz wpis" }));
    expect(screen.queryByTestId("journal-entry-sheet")).not.toBeInTheDocument();
    expect(getJournalDraft().test).toBeNull();
    expect(getParkedTests()).toHaveLength(1);
    updateParkedTest(getParkedTests()[0], cancelRun(test));
  });

  it("wpis z tekstem zapisuje się z rodzajem i zamyka arkusz", () => {
    addJournalEntry.mockReturnValue({ id: "n1", site: "Dom Kowalski", siteId: "dom-kowalski" });
    openJournalSheet();
    renderSheet();
    fireEvent.click(screen.getByRole("radio", { name: "Problem" }));
    fireEvent.change(textArea(), { target: { value: "Cieknie syfon" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz wpis" }));

    expect(addJournalEntry).toHaveBeenCalledWith(expect.objectContaining({ kind: "problem", text: "Cieknie syfon" }));
    expect(screen.queryByTestId("journal-entry-sheet")).not.toBeInTheDocument();
  });

  it("zamknięcie arkusza wyłącza nagrywanie i propozycję „Nagraj zamiast tego”: następny wpis nie włącza mikrofonu", () => {
    addJournalEntry.mockReturnValue({ id: "n1", site: "Dom Kowalski", siteId: "dom-kowalski" });
    openJournalSheet();
    renderSheet();
    act(() => dictation.onRecord?.());
    expect(screen.getByText("nagrywa")).toBeInTheDocument();
    fireEvent.change(textArea(), { target: { value: "Gotowe" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz wpis" }));
    expect(dictation.onRecord).toBeUndefined();
    act(() => openJournalSheet());
    expect(screen.getByTestId("journal-entry-sheet")).toBeInTheDocument();
    expect(screen.queryByText("nagrywa")).toBeNull();
  });

  it("edycja zapisanego wpisu pokazuje „Edytuj wpis” i zapisuje zmiany", () => {
    updateJournalEntry.mockReturnValue(savedEntry);
    openJournalEdit(savedEntry);
    renderSheet();
    expect(screen.getByText("Edytuj wpis")).toBeInTheDocument();
    expect(textArea().value).toBe("Przeciek przy kolanie");

    fireEvent.change(textArea(), { target: { value: "Przeciek naprawiony" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));

    expect(updateJournalEntry).toHaveBeenCalledWith("e1", expect.objectContaining({ text: "Przeciek naprawiony", kind: "problem" }));
  });

  it("„Usuń” w edycji przenosi wpis do kosza z możliwością cofnięcia", () => {
    trashJournalEntry.mockReturnValue(savedEntry);
    openJournalEdit(savedEntry);
    renderSheet();
    fireEvent.click(screen.getByRole("button", { name: "Usuń" }));

    expect(trashJournalEntry).toHaveBeenCalledWith("e1");
    expect(toastWithUndo).toHaveBeenCalledWith("Usunięto wpis", expect.any(Function), expect.anything());
  });
});
