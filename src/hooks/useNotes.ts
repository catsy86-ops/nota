import { useState, useEffect, useCallback, useMemo } from "react";
import { Text as YText, UndoManager } from "yjs";
import { pulseSkinSignal } from "@/lib/skinSignal";
import { yjsStore } from "@/lib/yjsStore";
import { GC_LOCK, withLockIfFree } from "@/lib/tabLock";
import { versionsStore } from "@/lib/versionsStore";
import { privateNotes } from "@/lib/privateNotes";
import { toast } from "sonner";
import { toastWithUndo } from "@/lib/undoToast";
import { renameLinkTargets } from "@/lib/wikiLinks";
import { descendantIds } from "@/lib/subpages";
import { addSubpage as addSubpageImpl, setParent as setParentImpl } from "@/lib/subpageActions";
import type { NotePriority } from "@/lib/notePriority";
import type { Attachment } from "@/lib/attachments";
import { cleanLabelPath } from "@/lib/labelTree";
import { anchorAfterWrite, minutesOfDay } from "@/lib/reminderRepeat";
import { cleanPropDef, hasPropOptions, makePropDef, propNameTaken, type PropDef, type PropType } from "@/lib/noteProps";

export type { NoteColor, FolderColor, Folder, ChecklistItem, Note } from "@/lib/types/note";
import type { Note, Folder, NoteColor, FolderColor, ChecklistItem } from "@/lib/types/note";
import { useLatestRef } from "@/hooks/useLatestRef";

const IMAGE_GC_DELAY_MS = 10_000;
/** Jak długo notatka leży w koszu, zanim zostanie usunięta na stałe. */
const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
/** Karencja po ostatniej zmianie listy, zanim ruszy czyszczenie kosza. */
export const TRASH_PURGE_GRACE_MS = 3_000;

/** Get all descendant folder IDs (recursive) */
export function getDescendantFolderIds(folderId: string, folders: Folder[]): string[] {
  const children = folders.filter((f) => f.parentId === folderId);
  const ids: string[] = [];
  for (const child of children) {
    ids.push(child.id);
    ids.push(...getDescendantFolderIds(child.id, folders));
  }
  return ids;
}

/** `ids` razem z ich podstronami (kosz i przywracanie działają na całych gałęziach). */
const withDescendants = (ids: string[]): string[] => {
  const all = yjsStore.projectNotes();
  const out = new Set(ids);
  const trashed = new Set(all.filter((n) => n.trashed).map((n) => n.id));
  // Podstrona, która już jest w koszu, zachowuje swój `trashedAt` — przywróci się osobno.
  for (const id of ids) descendantIds(id, all).filter((d) => !trashed.has(d)).forEach((d) => out.add(d));
  return [...out];
};

/** Przywracanie: notatka i te podstrony, które trafiły do kosza razem z nią. */
const restoreSet = (ids: string[]): string[] => {
  const all = yjsStore.projectNotes();
  const out = new Set(ids);
  for (const id of ids) {
    const at = all.find((n) => n.id === id)?.trashedAt;
    if (at == null) continue;
    const trashedTogether = new Set(all.filter((n) => n.trashed && n.trashedAt === at).map((n) => n.id));
    descendantIds(id, all).filter((d) => trashedTogether.has(d)).forEach((d) => out.add(d));
  }
  return [...out];
};

/**
 * Do kosza idą notatki i ich podstrony z jednym `trashedAt`. Przypięcie i archiwum
 * zerujemy tylko u notatek wskazanych wprost — podstrony zachowują je do przywrócenia.
 */
const trashBranch = (ids: string[]) => {
  const at = Date.now();
  const direct = new Set(ids);
  const rest = withDescendants(ids).filter((id) => !direct.has(id));
  yjsStore.patchNotes(ids, { trashed: true, trashedAt: at, pinned: false, archived: false });
  if (rest.length) yjsStore.patchNotes(rest, { trashed: true, trashedAt: at });
};

export function useNotes() {
  // Notes/folders/labels live in a Yjs doc (persisted via y-indexeddb); this
  // React state is a projection of it, kept in sync via observeDeep. See
  // src/lib/yjsStore.ts for the data layer and its one-time migration from
  // the previous idb-keyval store (src/lib/notesStore.ts).
  const [notes, setNotes] = useState<Note[]>([]);
  const [allLabels, setAllLabels] = useState<string[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [propDefs, setPropDefs] = useState<PropDef[]>([]);
  const foldersRef = useLatestRef(folders);
  const propDefsRef = useLatestRef(propDefs);

  useEffect(() => {
    let cancelled = false;

    // Każda mapa ma własnego obserwatora: zmiana notatki nie przelicza
    // folderów i etykiet (i odwrotnie). Tablica notatek zmienia tożsamość
    // tylko wtedy, gdy zmieniła się któraś notatka albo ich kolejność.
    function projectNotes() {
      const next = yjsStore.projectNotes();
      setNotes((prev) => (prev.length === next.length && prev.every((n, i) => n === next[i]) ? prev : next));
    }
    const projectFolders = () => setFolders(yjsStore.projectFolders());
    const projectLabels = () => setAllLabels(yjsStore.projectLabels());
    const projectPropDefs = () => setPropDefs(yjsStore.projectPropDefs());

    // W trakcie wymiany porcjami (przywracanie kopii) rzuty czekają na koniec — jeden przerender zamiast jednego na porcję (Z-16.2).
    const deferred = new Set<() => void>();
    const whenIdle = (fn: () => void) => () => { if (yjsStore.isBulkWriting()) deferred.add(fn); else fn(); };
    const offBulkEnd = yjsStore.onBulkWriteEnd(() => {
      const fns = [...deferred];
      deferred.clear();
      fns.forEach((fn) => fn());
    });
    const onNotes = whenIdle(projectNotes);
    const onFolders = whenIdle(projectFolders);
    const onLabels = whenIdle(projectLabels);
    const onPropDefs = whenIdle(projectPropDefs);

    yjsStore.notesMap.observeDeep(onNotes);
    yjsStore.foldersMap.observeDeep(onFolders);
    yjsStore.labelsMap.observeDeep(onLabels);
    yjsStore.propDefsMap.observeDeep(onPropDefs);
    let gcTimer: ReturnType<typeof setTimeout> | undefined;

    yjsStore.ready().then(() => {
      if (cancelled) return;
      projectNotes();
      projectFolders();
      projectLabels();
      projectPropDefs();
      // Sprzątanie obrazów, do których nic się już nie odwołuje — po starcie, żeby nie spowalniać pierwszego renderu.
      gcTimer = setTimeout(() => {
        // Zdjęcia dziennika z budowy nie są w notatkach — liczą się jako używane.
        // Moduł Pracy ładowany dopiero tu, żeby nie wchodził do paczki startowej.
        // Przy kilku kartach sprząta jedna: druga, startująca w tej samej chwili, pomija przebieg (Z-7).
        // Bloby plików skarbca — reguła z `vaultBlobGc.ts` (K6.2), wspólna z ręcznym sprzątaniem (`gcInputs`).
        void import("@/lib/fileCleanup").then(({ gcInputs, purgeWorkTrash }) => withLockIfFree(GC_LOCK, async () => {
          // Ten sam czas do oceny zegara i do karencji: skok w trakcie zbierania listy nic nie zmieni.
          const now = Date.now();
          const { cleanupAllowed } = await import("@/lib/clockGuard");
          if (!cleanupAllowed(now)) return 0;
          await purgeWorkTrash(now);
          const { used, keep } = await gcInputs();
          return yjsStore.images.collectGarbage(used, now, undefined, { keep });
        })).catch(() => { /* bez listy zdjęć dziennika nie sprzątamy — lepiej zostawić niż usunąć używane */ });
      }, IMAGE_GC_DELAY_MS);
    });

    return () => {
      cancelled = true;
      clearTimeout(gcTimer);
      offBulkEnd();
      yjsStore.notesMap.unobserveDeep(onNotes);
      yjsStore.foldersMap.unobserveDeep(onFolders);
      yjsStore.labelsMap.unobserveDeep(onLabels);
      yjsStore.propDefsMap.unobserveDeep(onPropDefs);
    };
  }, []);

  // Auto-cleanup: remove notes trashed more than 30 days ago. `removeNotes`
  // uses a real Y.Map delete (tombstone), same path every other delete uses.
  // Tombstone wygrywa z edycją, więc czyścimy ostrożnie: dopiero po chwili spokoju
  // (przywrócenie z drugiego urządzenia zdąży dojść i przerwie odliczanie), a znacznik
  // z przyszłości (zegar urządzenia cofnięty/przestawiony) nigdy nie kwalifikuje do usunięcia.
  // Po dużym skoku zegara do przodu czyszczenie czeka dobę (`clockGuard.ts`).
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(async () => {
      const now = Date.now();
      const expired = notes
        .filter((n) => n.trashed && n.trashedAt && n.trashedAt <= now && now - n.trashedAt > TRASH_RETENTION_MS)
        .map((n) => n.id);
      if (!expired.length) return;
      // Leniwie (paczka startowa). Zmiana notatek w trakcie pobierania unieważnia listę — następny przebieg liczy ją od nowa.
      const guard = await import("@/lib/clockGuard").catch(() => null);
      if (!live || !guard?.cleanupAllowed(now)) return;
      yjsStore.removeNotes(expired);
      versionsStore.remove(expired);
    }, TRASH_PURGE_GRACE_MS);
    return () => { live = false; window.clearTimeout(t); };
  }, [notes]);

  /** Zwraca id utworzonej notatki — potrzebne, gdy wywołujący musi ją zaraz dopatchować. */
  const addNote = useCallback((title: string, content: string, color: NoteColor = "default", labels: string[] = [], reminder: number | null = null, images: string[] = [], checklist: ChecklistItem[] = [], priority: NotePriority = "none", folderId: string | null = null, attachments: Attachment[] = []): string => {
    const now = Date.now();
    const note: Note = { id: crypto.randomUUID(), title, content, color, pinned: false, archived: false, trashed: false, trashedAt: null, labels, reminder, ...(reminder !== null ? { reminderTime: minutesOfDay(reminder) } : {}), priority, images, ...(attachments.length ? { attachments } : {}), checklist, folderId, order: 0, createdAt: now, updatedAt: now };
    yjsStore.upsertNote(note);
    return note.id;
  }, []);

  const updateNote = useCallback((id: string, updates: Partial<Omit<Note, "id" | "createdAt">>) => {
    // Godzina serii (T 1.2): ręczne ustawienie terminu zapisuje jego godzinę jako kotwicę. Krok serii
    // (podaje `reminderDay`) zostawia kotwicę, a krok przesunięty przez zmianę czasu i odłożone wystąpienie jej nie zmieniają.
    if (typeof updates.reminder === "number" && !("reminderTime" in updates)) {
      const anchor = yjsStore.projectNotes().find((n) => n.id === id)?.reminderTime;
      // Zapis odłożonego wystąpienia niesie termin serii w `reminderBase`: z niego jest kotwica, więc „Cofnij” oddaje też starą godzinę.
      const base = updates.reminderBase;
      const reminderTime = anchorAfterWrite(anchor, base ?? updates.reminder, { snoozed: base !== undefined && anchor === undefined, seriesStep: "reminderDay" in updates });
      if (reminderTime !== undefined) updates = { ...updates, reminderTime };
    }
    // Ręczne ustawienie terminu wyznacza dzień serii. Przesunięcie serii
    // (odpalenie, „pomiń”) podaje `reminderDay` jawnie, żeby go nie nadpisać.
    if ("reminder" in updates && !("reminderDay" in updates)) {
      updates = { ...updates, reminderDay: updates.reminder ? new Date(updates.reminder).getDate() : undefined };
    }
    // Zmiana tytułu przepina linki `[[stary]]` w innych notatkach — inaczej backlinki i graf cicho się psują.
    // Pomijamy, gdy inna notatka nosi ten sam stary tytuł (nie wiadomo, do której linkowano).
    let relinked: { id: string; before: string }[] = [];
    if (typeof updates.title === "string") {
      const all = yjsStore.projectNotes();
      const self = all.find((n) => n.id === id);
      const oldT = self?.title.trim() ?? "";
      const newT = updates.title.trim();
      if (self && !self.locked && oldT && newT && oldT !== newT
        && !all.some((n) => n.id !== id && n.title.trim().toLowerCase() === oldT.toLowerCase())) {
        for (const n of all) {
          if (n.id === id || n.locked || isNoteTextEditOpen(n.id)) continue;
          const next = renameLinkTargets(n.content, oldT, newT);
          if (next !== n.content) {
            relinked.push({ id: n.id, before: n.content });
            yjsStore.patchNote(n.id, { content: next });
          }
        }
      }
    }
    yjsStore.patchNote(id, updates);
    if (relinked.length > 0) {
      const done = relinked;
      toastWithUndo(`Zaktualizowano linki w ${done.length} ${done.length === 1 ? "notatce" : "notatkach"}`, () => {
        for (const r of done) yjsStore.patchNote(r.id, { content: r.before });
      });
      relinked = [];
    }
  }, []);

  const deleteNote = useCallback((id: string) => {
    // Z-6.5: „Cofnij” trwałego usunięcia oddaje notatkę z obrazami — karencja plików liczy się od usunięcia.
    void yjsStore.images.touch(yjsStore.noteFileRefs([id]));
    yjsStore.removeNote(id);
  }, []);

  const trashNote = useCallback((id: string) => {
    trashBranch([id]);
  }, []);

  const restoreFromTrash = useCallback((id: string) => {
    yjsStore.patchNotes(restoreSet([id]), { trashed: false, trashedAt: null });
  }, []);

  const setParent = useCallback((id: string, parentId: string | null): boolean => setParentImpl(id, parentId), []);
  const addSubpage = useCallback((parentId: string): string | null => addSubpageImpl(parentId), []);

  const emptyTrash = useCallback(() => {
    const trashedIds = yjsStore.projectNotes().filter((n) => n.trashed).map((n) => n.id);
    if (trashedIds.length) {
      void yjsStore.images.touch(yjsStore.noteFileRefs(trashedIds));
      yjsStore.removeNotes(trashedIds);
    }
  }, []);

  const togglePin = useCallback((id: string) => {
    const current = yjsStore.projectNotes().find((n) => n.id === id);
    if (!current) return;
    yjsStore.patchNote(id, { pinned: !current.pinned });
    if (!current.pinned) pulseSkinSignal("pin");
  }, []);

  const duplicateNote = useCallback((id: string) => {
    const original = yjsStore.projectNotes().find((n) => n.id === id);
    if (!original) return;
    if (original.locked) {
      // Kopia notatki prywatnej jest szyfrowana pod nowym id (AAD) — potrzebny odblokowany skarbiec.
      void privateNotes.duplicate(id).then((newId) => {
        if (!newId) toast.info("Odblokuj skarbiec, aby zduplikować notatkę prywatną");
      });
      return;
    }
    const now = Date.now();
    // Kopia notatki dnia jest zwykłą notatką — inaczej byłyby dwie „notatki dnia” na ten sam dzień.
    // Ulubioną jest oryginał, nie jego kopia.
    const { dailyDate: _daily, periodKey: _period, favorite: _fav, ...rest } = original;
    const copy: Note = { ...rest, id: crypto.randomUUID(), title: original.title ? `${original.title} (kopia)` : "", pinned: false, createdAt: now, updatedAt: now };
    yjsStore.upsertNote(copy);
  }, []);

  const archiveNote = useCallback((id: string) => {
    yjsStore.patchNote(id, { archived: true, pinned: false });
  }, []);

  const unarchiveNote = useCallback((id: string) => {
    yjsStore.patchNote(id, { archived: false });
  }, []);

  const addLabel = useCallback((label: string) => {
    const clean = cleanLabelPath(label);
    if (clean) yjsStore.addLabel(clean);
  }, []);

  const removeLabel = useCallback((label: string) => {
    // Etykieta znika ze wszystkich notatek (też z archiwum i kosza) — zapamiętujemy,
    // z których, żeby „Cofnij” przywróciło dokładnie te przypisania.
    const ids = yjsStore.projectNotes().filter((n) => n.labels.includes(label)).map((n) => n.id);
    yjsStore.removeLabelEverywhere(label);
    toastWithUndo(`Usunięto etykietę „${label}”`, () => {
      yjsStore.addLabel(label);
      const byId = new Map(yjsStore.projectNotes().map((n) => [n.id, n]));
      for (const id of ids) {
        const n = byId.get(id);
        if (n && !n.labels.includes(label)) yjsStore.patchNote(id, { labels: [...n.labels, label] });
      }
    }, { description: ids.length > 0 ? `Zdjęta z ${ids.length} ${ids.length === 1 ? "notatki" : "notatek"}` : undefined });
  }, []);

  const renameLabel = useCallback((oldLabel: string, newLabel: string) => {
    const trimmed = cleanLabelPath(newLabel);
    if (!trimmed || trimmed === oldLabel) return;
    yjsStore.renameLabelEverywhere(oldLabel, trimmed);
  }, []);

  const importNotes = useCallback((imported: Note[]) => {
    const existingIds = new Set(yjsStore.projectNotes().map((n) => n.id));
    for (const note of imported) {
      if (!existingIds.has(note.id)) yjsStore.upsertNote(note);
    }
    const importedLabels = new Set(imported.flatMap((n) => n.labels));
    importedLabels.forEach((l) => yjsStore.addLabel(l));
  }, []);

  const reorderNotes = useCallback((activeIds: string[]) => {
    // Persists the dropped order as `order` on each note; only read back when
    // the user has sortKey "manual" selected (see useFilteredNotes.ts).
    yjsStore.setNoteOrder(activeIds);
  }, []);

  // Folder operations
  const addFolder = useCallback((name: string, parentId: string | null = null, color: FolderColor = "default") => {
    const now = Date.now();
    const folder: Folder = { id: crypto.randomUUID(), name: name.trim(), color, emoji: null, parentId, order: 0, createdAt: now, updatedAt: now };
    yjsStore.upsertFolder(folder);
    return folder.id;
  }, []);

  const updateFolder = useCallback((id: string, updates: Partial<Omit<Folder, "id" | "createdAt">>) => {
    yjsStore.patchFolder(id, updates);
  }, []);

  const deleteFolder = useCallback((id: string) => {
    const descendantIds = getDescendantFolderIds(id, foldersRef.current);
    const allRemoved = new Set([id, ...descendantIds]);
    allRemoved.forEach((folderId) => yjsStore.removeFolder(folderId));
    const affectedNoteIds = yjsStore.projectNotes().filter((n) => n.folderId && allRemoved.has(n.folderId)).map((n) => n.id);
    if (affectedNoteIds.length) yjsStore.patchNotes(affectedNoteIds, { folderId: null });
  }, [foldersRef]);

  const moveNoteToFolder = useCallback((noteId: string, folderId: string | null) => {
    yjsStore.patchNote(noteId, { folderId });
  }, []);

  const activeNotes = useMemo(() => notes.filter((n) => !n.archived && !n.trashed).sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  }), [notes]);

  const archivedNotes = useMemo(() => notes.filter((n) => n.archived && !n.trashed).sort((a, b) => b.updatedAt - a.updatedAt), [notes]);

  const trashedNotes = useMemo(() => notes.filter((n) => n.trashed).sort((a, b) => b.updatedAt - a.updatedAt), [notes]);

  const bulkTrash = useCallback((ids: string[]) => {
    trashBranch(ids);
  }, []);
  const bulkArchive = useCallback((ids: string[]) => {
    yjsStore.patchNotes(ids, { archived: true, pinned: false });
  }, []);
  const bulkSetColor = useCallback((ids: string[], color: NoteColor) => {
    yjsStore.patchNotes(ids, { color });
  }, []);
  const bulkRestore = useCallback((ids: string[]) => {
    yjsStore.patchNotes(restoreSet(ids), { trashed: false, trashedAt: null, archived: false });
  }, []);

  /** Nowa właściwość; `null`, gdy nazwa pusta albo zajęta (wołający pokazuje komunikat). */
  const addPropDef = useCallback((name: string, type: PropType, options: string[] = []): PropDef | null => {
    const trimmed = name.trim();
    if (propNameTaken(propDefsRef.current, trimmed)) return null;
    const def = makePropDef(propDefsRef.current, trimmed, type, options);
    if (def) yjsStore.upsertPropDef(def);
    return def;
  }, [propDefsRef]);

  /** Zmiana nazwy albo opcji wyboru (typ zmienia `changePropType`). */
  const updatePropDef = useCallback((id: string, updates: { name?: string; options?: string[] }): boolean => {
    const current = propDefsRef.current.find((d) => d.id === id);
    if (!current) return false;
    const name = (updates.name ?? current.name).trim();
    if (!name || propNameTaken(propDefsRef.current, name, id)) return false;
    const next = cleanPropDef({ ...current, name, options: hasPropOptions(current.type) ? (updates.options ?? current.options) : undefined });
    if (!next) return false;
    yjsStore.upsertPropDef(next);
    return true;
  }, [propDefsRef]);

  const changePropType = useCallback((id: string, type: PropType) => { yjsStore.changePropType(id, type); }, []);

  const deletePropDef = useCallback((id: string) => {
    yjsStore.deletePropDef(id);
  }, []);

  const actions = useMemo(() => ({ setParent, addSubpage, addNote, updateNote, deleteNote, trashNote, restoreFromTrash, emptyTrash, togglePin, duplicateNote, archiveNote, unarchiveNote, addLabel, removeLabel, renameLabel, importNotes, reorderNotes, addFolder, updateFolder, deleteFolder, moveNoteToFolder, bulkTrash, bulkArchive, bulkSetColor, bulkRestore, addPropDef, updatePropDef, changePropType, deletePropDef }),
    [setParent, addSubpage, addNote, updateNote, deleteNote, trashNote, restoreFromTrash, emptyTrash, togglePin, duplicateNote, archiveNote, unarchiveNote, addLabel, removeLabel, renameLabel, importNotes, reorderNotes, addFolder, updateFolder, deleteFolder, moveNoteToFolder, bulkTrash, bulkArchive, bulkSetColor, bulkRestore, addPropDef, updatePropDef, changePropType, deletePropDef]);

  return useMemo(() => ({ notes: activeNotes, archivedNotes, trashedNotes, allLabels, folders, propDefs, ...actions }),
    [activeNotes, archivedNotes, trashedNotes, allLabels, folders, propDefs, actions]);
}

/**
 * Sesja edycji treści notatki (patrz `yjsStore.beginTextEdit`). Zwraca treść,
 * od której edytor ma zacząć — zapisy w trakcie sesji nie nadpiszą tego, co
 * w międzyczasie dopisał inny peer.
 */
export function beginNoteTextEdit(id: string): string | null {
  return yjsStore.beginTextEdit(id);
}

export function endNoteTextEdit(id: string): void {
  yjsStore.endTextEdit(id);
}

export function isNoteTextEditOpen(id: string): boolean {
  return yjsStore.isTextEditOpen(id);
}

/** Scala szkic ze zmianami peera i zwraca tekst do pokazania + przeliczone zaznaczenie. */
export function rebaseNoteTextEdit(id: string, draft: string, selection: [number, number]) {
  return yjsStore.rebaseTextEdit(id, draft, selection);
}

export function onRemoteNoteTextChange(id: string, listener: () => void): () => void {
  return yjsStore.onRemoteTextChange(id, listener);
}

/** Rozwiązuje się, gdy dokument jest wczytany z IndexedDB (i po migracji). */
export function whenNotesReady(): Promise<void> {
  return yjsStore.ready();
}

/** `true` po wczytaniu notatek. Do tego czasu pusta lista znaczy „jeszcze nie wiadomo”, a nie „nie ma notatek”. */
export function useNotesReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let on = true;
    // Też po błędzie: notatki mogły się wczytać, a paść dalszy krok (np. przenoszenie obrazów) — przypomnienia nie mogą wtedy milczeć.
    const done = () => { if (on) setReady(true); };
    whenNotesReady().then(done, done);
    return () => { on = false; };
  }, []);
  return ready;
}

/** Żywy `Y.Text` treści do wiązania edytora CM (plan Fazy 1b); `null` dla notatek prywatnych. */
export type NoteYText = YText;

export function getNoteYText(id: string): YText | null {
  return yjsStore.getNoteText(id);
}

/** Cofanie edycji treści w trybie wiązania CM (Faza 1b). Jeden na sesję edytora; `stopCapturing` rozdziela operacje. */
export type NoteUndoManager = UndoManager;
export function newNoteUndoManager(text: YText): NoteUndoManager {
  return new UndoManager(text);
}
