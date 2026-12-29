import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useFilteredNotes } from "./useFilteredNotes";
import type { Note, Folder } from "@/hooks/useNotes";
import type { ViewPrefs } from "@/lib/viewPrefs";
import { loadSearchIndex } from "@/lib/searchNotes";
import { markNoteOpened } from "@/lib/lastOpened";

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: overrides.id || "1",
    title: "Tytuł",
    content: "Treść",
    color: "default",
    pinned: false,
    archived: false,
    trashed: false,
    trashedAt: null,
    labels: [],
    reminder: null,
    priority: "none",
    images: [],
    checklist: [],
    folderId: null,
    order: 0,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

const basePrefs: ViewPrefs = {
  density: "cozy",
  layout: "masonry",
  columns: 0,
  autoColumns: true,
  sortKey: "updated", inboxSortKey: "updated", inboxSortDir: "asc",
  sortDir: "desc",
  groupBy: "none",
  collapsedGroups: [],
  filterColor: "all",
  filterLabel: "all",
  filterHasReminder: false,
  filterPriority: "all",
  tableHidden: [],
  defaultNoteColor: "default",
  spellcheck: true,
  stampNewNote: false,
  autosaveSeconds: 0,
  autoExportDays: 7,
  backupReminderDays: 0,
  backupPlanImages: true, backupSignatures: true,
  todayReminderHours: 0,
  todayReminderTime: "",
  weekReminderTime: "",
  weekReminderDay: 1,
  showReadingTime: true,
  showBacklinks: true,
  readerSplitId: null,
};

const folders: Folder[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 2, 10, 12, 0, 0));
});

describe("useFilteredNotes", () => {
  it("splits pinned notes from others and sorts by updatedAt desc by default", () => {
    const notes = [
      makeNote({ id: "old", updatedAt: 1 }),
      makeNote({ id: "new", updatedAt: 2 }),
      makeNote({ id: "pinned", pinned: true, updatedAt: 0 }),
    ];
    const { result } = renderHook(() => useFilteredNotes({
      notes, archivedNotes: [], trashedNotes: [], folders, view: "notes",
      activeLabel: null, activeFolder: null, search: "", prefs: basePrefs,
    }));
    const { pinned, others } = result.current;
    expect(pinned.map((n) => n.id)).toEqual(["pinned"]);
    expect(others.map((n) => n.id)).toEqual(["new", "old"]);
  });

  it("filters by label only in the 'label' view", () => {
    const notes = [makeNote({ id: "a", labels: ["dom"] }), makeNote({ id: "b", labels: [] })];
    const { result } = renderHook(() => useFilteredNotes({
      notes, archivedNotes: [], trashedNotes: [], folders, view: "label",
      activeLabel: "dom", activeFolder: null, search: "", prefs: basePrefs,
    }));
    expect(result.current.displayNotes.map((n) => n.id)).toEqual(["a"]);
  });

  it("filters to notes with a reminder in the 'reminders' view", () => {
    const notes = [makeNote({ id: "with", reminder: 123 }), makeNote({ id: "without" })];
    const { result } = renderHook(() => useFilteredNotes({
      notes, archivedNotes: [], trashedNotes: [], folders, view: "reminders",
      activeLabel: null, activeFolder: null, search: "", prefs: basePrefs,
    }));
    expect(result.current.displayNotes.map((n) => n.id)).toEqual(["with"]);
  });

  it("filters to today's notes in the 'today' view", () => {
    const notes = [
      makeNote({ id: "today", createdAt: new Date(2026, 2, 10, 8).getTime() }),
      makeNote({ id: "yesterday", createdAt: new Date(2026, 2, 9, 8).getTime() }),
    ];
    const { result } = renderHook(() => useFilteredNotes({
      notes, archivedNotes: [], trashedNotes: [], folders, view: "today",
      activeLabel: null, activeFolder: null, search: "", prefs: basePrefs,
    }));
    expect(result.current.displayNotes.map((n) => n.id)).toEqual(["today"]);
  });

  it("uses trashedNotes as-is for the 'trash' view, ignoring pin/prefs filters", () => {
    const trashedNotes = [makeNote({ id: "t1", pinned: true, color: "coral" })];
    const { result } = renderHook(() => useFilteredNotes({
      notes: [], archivedNotes: [], trashedNotes, folders, view: "trash",
      activeLabel: null, activeFolder: null, search: "",
      prefs: { ...basePrefs, filterColor: "sky" }, // would exclude coral outside trash
    }));
    const { pinned, others, displayNotes } = result.current;
    expect(pinned).toEqual([]);
    expect(others.map((n) => n.id)).toEqual(["t1"]);
    expect(displayNotes.map((n) => n.id)).toEqual(["t1"]);
  });

  it("keeps a pinned archived note in 'others' (archive shows no pinned section)", () => {
    const archivedNotes = [makeNote({ id: "a1", pinned: true, archived: true })];
    const { result } = renderHook(() => useFilteredNotes({
      notes: [], archivedNotes, trashedNotes: [], folders, view: "archive",
      activeLabel: null, activeFolder: null, search: "", prefs: basePrefs,
    }));
    expect(result.current.pinned).toEqual([]);
    expect(result.current.others.map((n) => n.id)).toEqual(["a1"]);
  });

  it("applies the color filter pref outside of trash view", () => {
    const notes = [makeNote({ id: "coral", color: "coral" }), makeNote({ id: "sky", color: "sky" })];
    const { result } = renderHook(() => useFilteredNotes({
      notes, archivedNotes: [], trashedNotes: [], folders, view: "notes",
      activeLabel: null, activeFolder: null, search: "", prefs: { ...basePrefs, filterColor: "sky" },
    }));
    expect(result.current.displayNotes.map((n) => n.id)).toEqual(["sky"]);
  });

  it("Skrzynka (S-3): domyślnie najstarsze najpierw; ma własne sortowanie, niezależne od Notatek (DZ6)", () => {
    const notes = [
      makeNote({ id: "nowa", updatedAt: 3, folderId: null, labels: [] }),
      makeNote({ id: "stara", updatedAt: 1, folderId: null, labels: [] }),
    ];
    const args = { notes, archivedNotes: [], trashedNotes: [], folders, view: "inbox" as const, activeLabel: null, activeFolder: null, search: "" };
    const { result } = renderHook(() => useFilteredNotes({ ...args, prefs: basePrefs }));
    expect(result.current.displayNotes.map((n) => n.id)).toEqual(["stara", "nowa"]);
    const notesView = renderHook(() => useFilteredNotes({ ...args, view: "notes", prefs: basePrefs }));
    expect(notesView.result.current.displayNotes.map((n) => n.id)).toEqual(["nowa", "stara"]);
    const explicit = renderHook(() => useFilteredNotes({ ...args, prefs: { ...basePrefs, inboxSortDir: "desc" } }));
    expect(explicit.result.current.displayNotes.map((n) => n.id)).toEqual(["nowa", "stara"]);
  });

  it("przy wpisanym tekście pierwsze jest najlepsze trafienie, a przy samym operatorze zostaje wybrane sortowanie", async () => {
    await loadSearchIndex();
    const notes = [
      makeNote({ id: "nowa", content: "długi opis, w którym rura pada tylko raz pośród wielu innych słów o budowie i pogodzie", updatedAt: 900 }),
      makeNote({ id: "trafna", title: "Rura", updatedAt: 100 }),
    ];
    const ids = (search: string) => renderHook(() => useFilteredNotes({
      notes, archivedNotes: [], trashedNotes: [], folders, view: "notes", activeLabel: null, activeFolder: null, search, prefs: basePrefs,
    })).result.current.others.map((n) => n.id);
    expect(ids("rura")).toEqual(["trafna", "nowa"]);
    expect(ids("")).toEqual(["nowa", "trafna"]);
    expect(ids("-etykieta:dom")).toEqual(["nowa", "trafna"]);
  });

  it("sorts by title ascending when configured", () => {
    const notes = [makeNote({ id: "b", title: "Banan" }), makeNote({ id: "a", title: "Ananas" })];
    const { result } = renderHook(() => useFilteredNotes({
      notes, archivedNotes: [], trashedNotes: [], folders, view: "notes",
      activeLabel: null, activeFolder: null, search: "",
      prefs: { ...basePrefs, sortKey: "title", sortDir: "asc" },
    }));
    expect(result.current.displayNotes.map((n) => n.id)).toEqual(["a", "b"]);
  });

  it("sorts by last opened (local), never-opened notes last, ties by updatedAt", () => {
    markNoteOpened("a", 100);
    markNoteOpened("b", 200);
    const notes = [
      makeNote({ id: "never", updatedAt: 999 }),
      makeNote({ id: "a", updatedAt: 1 }),
      makeNote({ id: "b", updatedAt: 1 }),
    ];
    const { result } = renderHook(() => useFilteredNotes({
      notes, archivedNotes: [], trashedNotes: [], folders, view: "notes",
      activeLabel: null, activeFolder: null, search: "",
      prefs: { ...basePrefs, sortKey: "opened", sortDir: "desc" },
    }));
    expect(result.current.displayNotes.map((n) => n.id)).toEqual(["b", "a", "never"]);
  });

  it("sorts by manually dragged order when sortKey is 'manual', ignoring updatedAt", () => {
    const notes = [
      makeNote({ id: "third", order: 2, updatedAt: 100 }),
      makeNote({ id: "first", order: 0, updatedAt: 1 }),
      makeNote({ id: "second", order: 1, updatedAt: 50 }),
    ];
    const { result } = renderHook(() => useFilteredNotes({
      notes, archivedNotes: [], trashedNotes: [], folders, view: "notes",
      activeLabel: null, activeFolder: null, search: "",
      prefs: { ...basePrefs, sortKey: "manual", sortDir: "desc" },
    }));
    expect(result.current.displayNotes.map((n) => n.id)).toEqual(["first", "second", "third"]);
  });

  it("manual order stays ascending regardless of sortDir (direction doesn't apply to hand-dragged order)", () => {
    const notes = [
      makeNote({ id: "first", order: 0 }),
      makeNote({ id: "second", order: 1 }),
    ];
    const { result } = renderHook(() => useFilteredNotes({
      notes, archivedNotes: [], trashedNotes: [], folders, view: "notes",
      activeLabel: null, activeFolder: null, search: "",
      prefs: { ...basePrefs, sortKey: "manual", sortDir: "asc" },
    }));
    expect(result.current.displayNotes.map((n) => n.id)).toEqual(["first", "second"]);
  });
});

describe("useFilteredNotes — wyszukiwanie globalne", () => {
  const notes = [makeNote({ id: "n", title: "Zakupy" })];
  const archivedNotes = [makeNote({ id: "a", title: "Faktura", archived: true })];
  const trashedNotes = [makeNote({ id: "t", title: "Faktura stara", trashed: true }), makeNote({ id: "t2", title: "Inne", trashed: true })];

  it("searches in the Trash instead of ignoring the query", () => {
    const { result } = renderHook(() => useFilteredNotes({
      notes, archivedNotes, trashedNotes, folders, view: "trash",
      activeLabel: null, activeFolder: null, search: "Faktura", prefs: basePrefs,
    }));
    expect(result.current.displayNotes.map((n) => n.id)).toEqual(["t"]);
  });

  it("counts hits outside the current view", () => {
    const { result } = renderHook(() => useFilteredNotes({
      notes, archivedNotes, trashedNotes, folders, view: "notes",
      activeLabel: null, activeFolder: null, search: "Faktura", prefs: basePrefs,
    }));
    expect(result.current.displayNotes).toHaveLength(0);
    expect(result.current.elsewhere).toEqual({ notes: 0, archive: 1, trash: 1 });
  });

  it("finds a task that exists only as a checklist item", () => {
    const withTask = [makeNote({ id: "c", title: "Lista", content: "", checklist: [{ id: "i", text: "odebrać paczkę", checked: false }] })];
    const { result } = renderHook(() => useFilteredNotes({
      notes: withTask, archivedNotes: [], trashedNotes: [], folders, view: "notes",
      activeLabel: null, activeFolder: null, search: "paczkę", prefs: basePrefs,
    }));
    expect(result.current.displayNotes.map((n) => n.id)).toEqual(["c"]);
  });
});
