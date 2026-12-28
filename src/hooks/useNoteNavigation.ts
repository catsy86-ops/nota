import { smoothBehavior } from "@/lib/scrollBehavior";
import { useCallback, useEffect, useInsertionEffect, useRef } from "react";
import { setViewPref } from "@/lib/viewPrefs";
import type { View } from "@/hooks/useFilteredNotes";
import { noteBody, setGridNavFocus } from "@/lib/gridKeyboardNav";
import { parsePendingAction } from "@/lib/notificationAction";
import { requestNoteRender } from "@/lib/gridReveal";
import { useNotesReady, isNoteTextEditOpen } from "@/hooks/useNotes";
import { DAILY_LABEL, DAILY_TEMPLATE, appendTimestamp, dailyKey, dailyTitle, findDailyNote } from "@/lib/dailyNote";
import { PERIOD_LABEL, PERIOD_TEMPLATE, findPeriodNote, periodKey, periodTitle, type PeriodKind } from "@/lib/periodNote";
import { roleDraft } from "@/lib/roleTemplate";
import type { SavedView } from "@/lib/savedViews";
import { toast } from "sonner";
import type { MutableRefObject } from "react";
import type { Note, useNotes } from "@/hooks/useNotes";
import type { useViewRoute } from "@/hooks/useViewRoute";

type Notes = ReturnType<typeof useNotes>;
type Route = ReturnType<typeof useViewRoute>;

interface Args {
  route: Route;
  folders: Notes["folders"];
  notes: Note[];
  archivedNotes: Note[];
  notesRef: MutableRefObject<Note[]>;
  archivedRef: MutableRefObject<Note[]>;
  trashedRef: MutableRefObject<Note[]>;
  /** Hooki wołane wcześniej w stronie (powiadomienia) sięgają po najnowsze `openNote` przez ten ref. */
  openNoteRef: MutableRefObject<(id: string) => void>;
  addNote: Notes["addNote"];
  updateNote: Notes["updateNote"];
  addLabel: Notes["addLabel"];
  isMobile: boolean;
  setSearch: (q: string) => void;
  setSidebarOpen: (open: boolean) => void;
  clearSelection: () => void;
}

/**
 * Nawigacja po notatkach i widokach: „pokaż tę notatkę” (`revealNote`), zapisane widoki i filtry, otwieranie notatki
 * (też z adresu `/notatka/:id`), notatka dnia i okresu. Wyciągnięte z `Index.tsx` bez zmiany zachowania.
 */
export function useNoteNavigation({ route, folders, notes, archivedNotes, notesRef, archivedRef, trashedRef, openNoteRef, addNote, updateNote, addLabel, isMobile, setSearch, setSidebarOpen, clearSelection }: Args) {
  const { go, replaceWith } = route;
  /**
   * Jedno miejsce „pokaż tę notatkę”: przełącza na widok, w którym notatka
   * faktycznie jest (Notatki / Archiwum / Kosz), zdejmuje filtry, które mogłyby
   * ją ukryć, przewija do karty i na chwilę ją podświetla.
   */
  const revealNote = useCallback((id: string, target: View, viaLink: boolean, edit: boolean) => {
    setSearch("");
    // W trybie zaznaczania klik w kafel zaznacza, zamiast otwierać notatkę.
    if (edit) clearSelection();
    if (viaLink) replaceWith(target); else go(target, { search: "" });
    const show = (el: HTMLElement) => {
      el.scrollIntoView({ behavior: smoothBehavior(), block: "center" });
      // Pierścień fokusu idzie za notatką — inaczej zostaje na kaflu z linkiem i świecą dwa naraz.
      setGridNavFocus(id);
      el.classList.add("note-flash");
      setTimeout(() => el.classList.remove("note-flash"), 1600);
      // Ta sama ścieżka co klik w kartę (patrz `NoteGrid` → `openNote`).
      if (edit) noteBody(document.querySelector(`[data-note-id-wrap="${id}"]`))?.click();
    };
    setTimeout(() => {
      const find = () => document.querySelector<HTMLElement>(`[data-note-id="${id}"]`);
      const el = find();
      if (el) { show(el); return; }
      // Karta daleko na liście może być jeszcze niezamontowana (siatka rysuje przy przewijaniu) — prosimy o nią.
      requestNoteRender(id);
      let tries = 0;
      const retry = () => {
        const later = find();
        if (later) show(later);
        else if (++tries < 20) requestAnimationFrame(retry);
      };
      requestAnimationFrame(retry);
    }, 150);
  }, [go, replaceWith, setSearch, clearSelection]);
  /** Zapisany widok (6.1): ustawienia widoku, potem źródło z zapytaniem. Folder, którego nie ma, = komunikat. */
  const openSavedView = useCallback((v: SavedView) => {
    const src = v.source;
    if (src.kind === "folder" && !folders.some((f) => f.id === src.id)) {
      toast.info(`Folderu z widoku „${v.name}” już nie ma`);
      return;
    }
    setViewPref("layout", v.layout);
    setViewPref("sortKey", v.sortKey);
    setViewPref("sortDir", v.sortDir);
    setViewPref("groupBy", v.groupBy);
    setViewPref("filterColor", v.filterColor);
    setViewPref("filterLabel", v.filterLabel);
    setViewPref("filterHasReminder", v.filterHasReminder);
    setViewPref("filterPriority", v.filterPriority);
    setViewPref("tableHidden", v.tableHidden);
    setSearch(v.query);
    if (src.kind === "folder") go("folder", { folder: src.id, search: v.query });
    else if (src.kind === "label") go("label", { label: src.label, search: v.query });
    else go("notes", { search: v.query });
    if (isMobile) setSidebarOpen(false);
  }, [folders, go, isMobile, setSearch, setSidebarOpen]);
  /** Zapisany filtr: widok Notatki z jego zapytaniem w polu wyszukiwania. */
  const goFilter = useCallback((query: string) => {
    setSearch(query);
    go("notes", { search: query });
    if (isMobile) setSidebarOpen(false);
  }, [go, isMobile, setSearch, setSidebarOpen]);
  const openNote = useCallback((id: string, viaLink = false, edit = false) => {
    const note = [...notesRef.current, ...archivedRef.current, ...trashedRef.current].find((n) => n.id === id);
    if (!note) {
      toast.info("Tej notatki już nie ma");
      if (viaLink) replaceWith("notes");
      return;
    }
    const target: View = note.trashed ? "trash" : note.archived ? "archive" : "notes";
    if (target !== "notes") toast.info(target === "trash" ? "Notatka jest w Koszu" : "Notatka jest w Archiwum");
    revealNote(id, target, viaLink, edit && target !== "trash");
  }, [notesRef, archivedRef, trashedRef, replaceWith, revealNote]);
  // Hooki wołane wyżej w komponencie (powiadomienia) sięgają po najnowsze `openNote` przez ref — zapis po renderze.
  useInsertionEffect(() => {
    // Dymek i powiadomienie „Otwórz” wchodzą prosto do notatki, bez drugiego stuknięcia w kafel.
    openNoteRef.current = (id) => openNote(id, false, true);
  });

  /**
   * Notatka dnia: jest → otwórz ją w edytorze ze znacznikiem godziny na końcu;
   * nie ma → utwórz z szablonem dziennika. Rozpoznanie po `dailyDate`, nie tytule.
   */
  const openDailyNote = useCallback(() => {
    const now = Date.now();
    const key = dailyKey(now);
    const existing = findDailyNote([...notes, ...archivedNotes], key);
    if (existing) {
      // Przy otwartym edytorze szkic ma pierwszeństwo — nie dopisujemy mu pod ręką.
      // Notatka dnia zablokowana: nie dopisujemy do niej z jawnej (pustej) projekcji.
      if (!existing.locked && !isNoteTextEditOpen(existing.id)) updateNote(existing.id, { content: appendTimestamp(existing.content, now) });
      openNote(existing.id, false, true);
      return;
    }
    const draft = roleDraft("day", { title: dailyTitle(now), content: DAILY_TEMPLATE, labels: [DAILY_LABEL] }, now);
    draft.labels.forEach((l) => addLabel(l));
    const id = addNote(draft.title, draft.content, "lavender", draft.labels);
    updateNote(id, { dailyDate: key });
    revealNote(id, "notes", false, true);
  }, [notes, archivedNotes, updateNote, openNote, addLabel, addNote, revealNote]);

  /**
   * Notatka tygodnia / miesiąca: jest → otwórz; nie ma → utwórz z szablonem.
   * Rozpoznanie po `periodKey`, nie tytule (patrz `lib/periodNote.ts`).
   */
  const openPeriodNote = useCallback((kind: PeriodKind) => {
    const now = Date.now();
    const key = periodKey(kind, now);
    const existing = findPeriodNote([...notes, ...archivedNotes], key);
    if (existing) {
      openNote(existing.id, false, true);
      return;
    }
    const draft = roleDraft(kind, { title: periodTitle(kind, now), content: PERIOD_TEMPLATE[kind], labels: [PERIOD_LABEL[kind]] }, now);
    draft.labels.forEach((l) => addLabel(l));
    const id = addNote(draft.title, draft.content, "lavender", draft.labels);
    updateNote(id, { periodKey: key });
    revealNote(id, "notes", false, true);
  }, [notes, archivedNotes, updateNote, openNote, addLabel, addNote, revealNote]);

  // `/notatka/:id` (link, klik w powiadomienie): otwieramy dopiero po
  // wczytaniu bazy — wcześniej każda notatka wyglądałaby na usuniętą.
  const notesLoaded = useNotesReady();
  // Adres z `?akcja=` („Gotowe”, „Odłóż” w powiadomieniu) załatwia termin — edytor nie ma się wtedy otwierać.
  const pendingAction = useRef(parsePendingAction(window.location.pathname, window.location.search));
  useEffect(() => {
    if (!route.noteId || !notesLoaded) return;
    // Dotyczy tylko pierwszego wejścia: późniejszy link do tej samej notatki już ją otwiera.
    const viaAction = pendingAction.current?.noteId === route.noteId;
    pendingAction.current = null;
    openNote(route.noteId, true, !viaAction);
  }, [route.noteId, notesLoaded, openNote]);

  return { revealNote, openSavedView, goFilter, openNote, openDailyNote, openPeriodNote };
}
