import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { beginNoteTextEdit, endNoteTextEdit, getNoteYText, type ChecklistItem, type Note } from "@/hooks/useNotes";
import type { useNoteViewActions } from "@/hooks/NoteViewActionsContext";
import { useDraftAutosave } from "@/hooks/useDraftAutosave";
import { useLiveNoteText } from "@/hooks/useLiveNoteText";
import { useWikiAutocomplete } from "@/hooks/useWikiAutocomplete";
import { useSlashMenu } from "@/hooks/useSlashMenu";
import { toast } from "sonner";
import { haptic } from "@/lib/haptics";
import { replaceSelectionWithLink, restoreExtractedSelection } from "@/lib/extractNote";
import { toastWithUndo } from "@/lib/undoToast";
import { yjsStore } from "@/lib/yjsStore";
import { createNoteFromSelection } from "@/lib/wikiNoteActions";
import { pulseSkinSignal } from "@/lib/skinSignal";
import { isChecklistShortcut, selectionToChecklist } from "@/lib/checklistPaste";
import { applyEdit, handleEditorKey } from "@/lib/editorKeysDom";
import { useFeatureFlags } from "@/lib/featureFlags";
import type { TextControl } from "@/lib/textControl";
import { rebaseOffset, rebaseSplice } from "@/lib/yTextEdit";
import { insertBlockAt, missingImageRefs, type InsertPoint } from "@/lib/imageEmbeds";
import { useLatestRef } from "@/hooks/useLatestRef";
import { mergeChecklist, sameChecklist } from "@/lib/checklistMerge";
import { emptyHistory, rebaseHistory, rebaseText, recordEdit, redoEdit, undoEdit, type EditHistory } from "@/lib/editHistory";

/** Stan szkicu w historii „Cofnij / Ponów” (NN-1). */
type EditSnap = { content: string; checklist: ChecklistItem[] };

/**
 * Sesja edycji tekstu w kaflu: tytuł, treść, lista, tryb pełnego edytora i podgląd.
 * Szkic żyje tu, a zapis (`commitDraft`) idzie do `onUpdate` — jako autozapis co
 * `autosaveSeconds`, przy „Zapisz” i przy odmontowaniu. Tu też klawisze w polu treści
 * (`handleEditKeyDown`), podpowiedzi `[[` i `/` oraz wstawianie formatowania.
 * Wyciągnięte z `NoteCard` bez zmiany zachowania; testy: `e2e/editing.spec.ts`,
 * `e2e/editor-keys.spec.ts`, `e2e/composer-draft.spec.ts`.
 */
export function useNoteEditSession({
  note,
  autosaveSeconds,
  onUpdate,
  onSaveVersion,
  wikiTitles,
}: {
  note: Note;
  autosaveSeconds: number;
  /** Tytuły do podpowiedzi `[[` (z indeksu wikilinków; pusta lista, gdy brak indeksu). */
  wikiTitles: string[];
} & Pick<ReturnType<typeof useNoteViewActions>, "onUpdate" | "onSaveVersion">) {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(note.title);
  /** Tytuł z otwarcia sesji albo ostatniego zapisu: inny niż w polu znaczy, że ktoś go tu zmienił. */
  const [titleBase, setTitleBase] = useState(note.title);
  // Tytuł zmieniony na drugim urządzeniu wchodzi do pola, o ile tutaj nikt go nie ruszył. Korekta w renderze (poprzednia
  // wartość w stanie), nie setState w efekcie. Własny zapis też tu trafia: różni się tylko spacją na końcu, więc pola nie rusza.
  const [seenTitle, setSeenTitle] = useState(note.title);
  if (seenTitle !== note.title) {
    setSeenTitle(note.title);
    if (isEditing && editTitle.trim() === titleBase && note.title !== titleBase) {
      setEditTitle(note.title);
      setTitleBase(note.title);
    }
  }
  const [editContent, setEditContent] = useState(note.content);
  const [editChecklist, setEditChecklist] = useState<ChecklistItem[]>(note.checklist || []);
  const [showChecklist, setShowChecklist] = useState((note.checklist || []).length > 0);
  const [showPreview, setShowPreview] = useState(false);
  const [fullEditor, setFullEditor] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  /** Pole treści: `textarea` albo adapter CM (`TextControl`), zależnie od flagi `cmEditor`. */
  const textareaRef = useRef<TextControl | null>(null);
  const cmOn = useFeatureFlags().cmEditor;
  // Faza 1b: w edytorze CM treść wiąże się z `Y.Text` notatki — zmiany idą od razu do dokumentu
  // i nie przechodzą przez szkic. Notatki prywatne (bez `Y.Text`) i textarea zostają przy szkicu.
  const collabText = cmOn && isEditing ? getNoteYText(note.id) : null;
  const collab = collabText !== null;
  /** Treść z chwili otwarcia sesji — do wersji historii (w trybie wiązania `note.content` jest już na bieżąco). */
  const openContentRef = useRef(note.content);
  /**
   * Treść z otwarcia sesji albo ostatniego zapisu. W trybie wiązania zapis tytułu nie ponawia dzięki niej przesłania
   * treści, a w notatce prywatnej (bez `Y.Text`) mówi, czy ktoś coś tu zmienił.
   */
  const savedContentRef = useRef(note.content);
  /** Lista, od której liczą się zmiany szkicu: z otwarcia sesji, ostatniego zapisu albo z drugiego urządzenia (`mergeChecklist`). */
  const savedChecklistRef = useRef(editChecklist);

  // Edycja w kaflu rośnie z treścią (do ~60% ekranu), zamiast pokazywać 2 linie.
  // Pełny ekran bez listy ma własną wysokość (`h-full`), tam nie ruszamy;
  // z listą treść rośnie do ~35% ekranu, a resztę dostaje lista.
  useLayoutEffect(() => {
    const ta = textareaRef.current;
    if (!isEditing || (fullEditor && !showChecklist) || !(ta instanceof HTMLTextAreaElement)) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight + 2, Math.round(window.innerHeight * (fullEditor ? 0.35 : 0.6)))}px`;
  }, [isEditing, fullEditor, showChecklist, showPreview, editContent]);

  // Szkic trzymamy też w refie: `commitDraft` jest wołane z cleanupu efektu
  // przy odmontowaniu, gdzie zwykłe domknięcie byłoby już zestarzałe.
  const draftRef = useLatestRef({ title: editTitle, titleBase, content: editContent, checklist: editChecklist });
  // Wersję zapisujemy raz na sesję edycji — inaczej autosave co 5 s wyczerpałby
  // limit 20 wersji na notatkę w ciągu dwóch minut pisania.
  const versionSavedRef = useRef(false);

  const historyRef = useRef<EditHistory<EditSnap>>(emptyHistory());
  const lastSnapRef = useRef<EditSnap>({ content: note.content, checklist: note.checklist || [] });

  const commitDraft = useCallback(() => {
    const draft = draftRef.current;
    const title = draft.title.trim();
    const content = draft.content.trim();
    // Zapisujemy tylko to, co zmieniono tutaj. Tytuł albo odhaczenie z drugiego urządzenia, które przyszło w trakcie
    // pisania treści, inaczej wracałoby do stanu z otwarcia edytora.
    const titleChanged = title !== draft.titleBase && title !== note.title;
    // Scalamy, zamiast wysyłać całą migawkę: pozycje dopisane w tym czasie na drugim urządzeniu inaczej by zniknęły.
    const checklist = draft.checklist === savedChecklistRef.current ? null : mergeChecklist(savedChecklistRef.current, draft.checklist, note.checklist || []);
    const checklistChanged = checklist !== null && !sameChecklist(checklist, note.checklist || []);
    // W trybie wiązania treść już jest w dokumencie: porównujemy z chwilą otwarcia, a zapisu treści nie ponawiamy
    // (obcięcie spacji na końcu cofnęłoby pisanie w trakcie edycji).
    // Prywatna: zmiana z drugiego urządzenia nie wchodzi do szkicu przez `Y.Text`, więc nietknięty szkic nie może jej nadpisać.
    const contentChanged = collab ? draft.content !== savedContentRef.current
      : note.content !== content && !(note.locked && content === savedContentRef.current.trim());
    // B2.2: obraz osadzony w treści musi być w `images` (kopia, synchronizacja i odśmiecanie magazynu liczą tylko stamtąd) —
    // linia mogła wrócić przez Cofnij albo przyjść wklejona z innej notatki. Prywatna notatka obrazów nie przyjmuje (M-1).
    const missing = note.locked ? [] : missingImageRefs(note.images, draft.content);
    const images = missing.length ? { images: [...(note.images ?? []), ...missing] } : {};
    if (!titleChanged && !contentChanged && !checklistChanged && !missing.length) return;

    if (onSaveVersion && !versionSavedRef.current) {
      onSaveVersion(note.id, note.title, collab ? openContentRef.current : note.content);
      versionSavedRef.current = true;
    }
    if (titleChanged) setTitleBase(title);
    if (checklist) {
      // Ta sama tablica, gdy scalenie nic nie dołożyło — nowa byłaby dodatkowym krokiem „Cofnij”.
      const saved = sameChecklist(checklist, draft.checklist) ? draft.checklist : checklist;
      savedChecklistRef.current = saved;
      if (saved !== draft.checklist) {
        lastSnapRef.current = { ...lastSnapRef.current, checklist: saved };
        setEditChecklist(saved);
      }
    }
    if (collab || note.locked) savedContentRef.current = draft.content;
    onUpdate?.(note.id, {
      ...(titleChanged ? { title } : {}),
      ...(contentChanged && !collab ? { content } : {}),
      ...(checklistChanged ? { checklist } : {}),
      ...images,
    });
  }, [note.id, note.title, note.content, note.checklist, note.images, note.locked, onSaveVersion, onUpdate, collab, draftRef]);

  useDraftAutosave({
    active: isEditing,
    draftKey: `${editTitle}\u0000${editContent}\u0000${JSON.stringify(editChecklist)}`,
    intervalSeconds: autosaveSeconds,
    onSave: commitDraft,
  });

  useLiveNoteText({
    noteId: note.id,
    // W trybie wiązania zmiany peera wchodzą do edytora przez yCollab, bez scalania szkicu.
    active: isEditing && !collab,
    textareaRef,
    getDraft: () => draftRef.current.content,
    setDraft: setEditContent,
    // 1.11: tekst peera nie jest krokiem Cofnij — wchodzi do migawek, więc własne cofnięcie go nie zdejmuje.
    onRemote: (before, after) => rebaseHistoryForRemote(before, after),
  });

  // Lista zmieniona na drugim urządzeniu wchodzi do otwartego edytora (własne zmiany zostają), także do migawek „Cofnij”.
  useEffect(() => {
    const current = note.checklist || [];
    const base = savedChecklistRef.current;
    if (!isEditing || sameChecklist(base, current)) return;
    const map = (snap: EditSnap): EditSnap => ({ ...snap, checklist: mergeChecklist(base, snap.checklist, current) });
    const merged = mergeChecklist(base, draftRef.current.checklist, current);
    historyRef.current = rebaseHistory(historyRef.current, map);
    savedChecklistRef.current = current;
    lastSnapRef.current = { ...lastSnapRef.current, checklist: merged };
    setEditChecklist(merged);
    if (merged.length > 0) setShowChecklist(true);
  }, [isEditing, note.checklist, draftRef]);

  // Notatka prywatna nie ma `Y.Text`: treść z drugiego urządzenia wchodzi do szkicu tędy. Własne, jeszcze niezapisane
  // zmiany zostają, o ile leżą w innym miejscu tekstu (`rebaseText`).
  useEffect(() => {
    const base = savedContentRef.current;
    if (!isEditing || !note.locked || note.content === base || note.content === base.trim()) return;
    const draft = draftRef.current.content;
    const merged = draft.trim() === base.trim() ? note.content : rebaseText(draft, base, note.content);
    // Zmiany w tym samym miejscu: zostaje szkic, a zapis przy zamknięciu wygrywa — mówimy o tym, zamiast nadpisać po cichu.
    if (merged === draft && draft !== note.content) toast.warning("Tę notatkę zmieniono też na innym urządzeniu", { id: `private-clash-${note.id}`, description: "Twój tekst zastąpi tamtą zmianę po zapisaniu." });
    savedContentRef.current = note.content;
    rebaseHistoryForRemote(base, note.content);
    if (merged !== draft) setEditContent(merged);
  }, [isEditing, note.id, note.locked, note.content, draftRef]);

  // W trybie wiązania szkic nadąża za dokumentem także wtedy, gdy edytor CM nie jest zamontowany
  // (podgląd, wczytywanie paczki) — inaczej podgląd i `writeContent` pracowałyby na starej treści.
  useEffect(() => {
    if (!collabText) return;
    const sync = () => setEditContent(collabText.toString());
    collabText.observe(sync);
    return () => collabText.unobserve(sync);
  }, [collabText]);

  const wiki = useWikiAutocomplete({
    textareaRef,
    value: editContent,
    // Wybór podpowiedzi wstawia przez `writeContent` — w trybie wiązania to dokument Yjs, nie szkic.
    onChange: (text) => writeContent(text),
    titles: wikiTitles,
    exclude: editTitle,
  });
  const slash = useSlashMenu({ textareaRef, value: editContent, disabled: wiki.isOpen, blockLinkTitle: editTitle });
  function handleEditSelect() { wiki.textareaProps.onSelect(); slash.refresh(); }

  // NN-1: Cofnij / Ponów. Pole bez własnej historii (textarea) — stos migawek treści i listy w kolejności zmian.
  // Edytor CM ma historię silnika (`TextControl.undo`): w wiązaniu z Yjs cofa tylko własne zmiany, nie tekst peera.
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const syncHistoryFlags = () => {
    setCanUndo(historyRef.current.past.length > 0);
    setCanRedo(historyRef.current.future.length > 0);
  };
  useEffect(() => {
    // Edytor CM ma własną historię (`TextControl.undo`) — drugi, nieużywany stos byłby zbędną pracą przy każdym znaku.
    if (!isEditing || collab || textareaRef.current?.undo) return;
    const last = lastSnapRef.current;
    if (last.content === editContent && last.checklist === editChecklist) return;
    lastSnapRef.current = { content: editContent, checklist: editChecklist };
    historyRef.current = recordEdit(historyRef.current, last, last.checklist !== editChecklist ? "list" : "text", Date.now());
    syncHistoryFlags();
  }, [isEditing, collab, editContent, editChecklist]);

  /** Zmiana peera w szkicu: nanosi ją na stos i na „ostatnią migawkę”, żeby efekt wyżej nie zapisał jej jako kroku. */
  function rebaseHistoryForRemote(before: string, after: string) {
    const map = (snap: EditSnap): EditSnap => ({ ...snap, content: rebaseText(snap.content, before, after) });
    historyRef.current = rebaseHistory(historyRef.current, map);
    lastSnapRef.current = map(lastSnapRef.current);
  }

  /** Krok historii; `false` = nie było czego cofnąć/ponowić (Ctrl+Z oddaje wtedy klawisz przeglądarce). */
  function stepHistory(dir: "undo" | "redo"): boolean {
    const ta = textareaRef.current;
    if (ta?.undo && ta.redo) {
      if (dir === "undo") ta.undo(); else ta.redo();
      return true;
    }
    const r = (dir === "undo" ? undoEdit : redoEdit)(historyRef.current, lastSnapRef.current);
    if (!r) return false;
    // Karetka staje w miejscu zmiany, a nie na końcu tekstu (podmiana `value` przez Reacta przenosi ją na koniec).
    const before = lastSnapRef.current.content;
    const after = r.value.content;
    let at = 0;
    while (at < before.length && at < after.length && before[at] === after[at]) at++;
    historyRef.current = r.history;
    // Przywrócony stan od razu jako „ostatni” — efekt wyżej nie zapisze go jako nowej zmiany.
    lastSnapRef.current = r.value;
    setEditContent(r.value.content);
    setEditChecklist(r.value.checklist);
    if (r.value.checklist.length > 0) setShowChecklist(true);
    syncHistoryFlags();
    haptic("selection");
    if (ta instanceof HTMLTextAreaElement && before !== after) {
      requestAnimationFrame(() => {
        // Koniec wstawionego fragmentu: szukamy wspólnego ogona, żeby po „Ponów” kursor stał za przywróconym tekstem.
        let tail = 0;
        while (tail < before.length - at && tail < after.length - at && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
        const caret = after.length - tail;
        ta.setSelectionRange(caret, caret);
      });
    }
    return true;
  }
  const undo = () => stepHistory("undo");
  const redo = () => stepHistory("redo");

  // Sesję zamykamy po zapisie przy odmontowaniu — cleanupy efektów idą
  // w kolejności deklaracji, więc `useDraftAutosave` zdąży zapisać pierwszy.
  useEffect(() => () => endNoteTextEdit(note.id), [note.id]);

  function handleSave() {
    haptic("success");
    pulseSkinSignal("save");
    commitDraft();
    endNoteTextEdit(note.id);
    setIsEditing(false);
    setShowPreview(false);
    setFullEditor(false);
  }

  /** Ctrl+Shift+L zamienia zaznaczone linie (albo bieżącą) na pozycje listy zadań; reszta klawiszy trafia do podpowiedzi wikilinków. */
  function handleEditKeyDown(e: React.KeyboardEvent<Element>) {
    const ta = textareaRef.current;
    if (!ta) return;
    if (isChecklistShortcut(e)) {
      e.preventDefault();
      const r = selectionToChecklist(editContent, ta.selectionStart, ta.selectionEnd, editChecklist);
      if (r && writeContent(r.content)) { setEditChecklist(r.checklist); setShowChecklist(true); }
      return;
    }
    // Ctrl+F / Ctrl+H w treści: znajdź i zamień w tej notatce (zamiast wyszukiwania przeglądarki).
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key.toLowerCase() === "f" || e.key.toLowerCase() === "h")) {
      e.preventDefault();
      setFindOpen(true);
      return;
    }
    // Menu „/” przejmuje strzałki, Enter, Tab i Esc, dopóki jest otwarte.
    if (slash.isOpen && !e.ctrlKey && !e.metaKey && !e.altKey) { slash.onKeyDown(e); return; }
    // Otwarta lista `[[` ma pierwszeństwo dla Enter/Tab/strzałek/Esc; Ctrl/Alt jej nie dotyczą.
    if (wiki.isOpen && !e.ctrlKey && !e.metaKey && !e.altKey) { wiki.textareaProps.onKeyDown(e); return; }
    // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y w textarea idą przez wspólną historię z listą (NN-1); CM obsługuje je sam.
    if (ta instanceof HTMLTextAreaElement && (e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if ((k === "z" || k === "y") && stepHistory(k === "y" || e.shiftKey ? "redo" : "undo")) {
        e.preventDefault();
        return;
      }
    }
    if (handleEditorKey(e, ta, { onSave: handleSave })) return;
    wiki.textareaProps.onKeyDown(e);
  }

  /**
   * Zapis treści z paska, listy czy Znajdź/Zamień. W trybie wiązania idzie przez edytor
   * (dokument Yjs i historia Ctrl+Z), a stan `editContent` nadąża przez `onChange` edytora.
   * Poza wiązaniem — przez szkic, jak dotąd. Zwraca `false`, gdy zapis odrzucono (peer zmienił ten sam
   * zakres) — wołający nie może wtedy zmieniać niczego, co z tej treści wynika (np. listy zadań).
   */
  function writeContent(next: string, sel?: [number, number]): boolean {
    const ta = textareaRef.current;
    if (collab && ta) {
      applyEdit(ta, {
        value: next,
        selStart: sel?.[0] ?? Math.min(ta.selectionStart, next.length),
        selEnd: sel?.[1] ?? Math.min(ta.selectionEnd, next.length),
      });
      return true;
    }
    if (collabText) {
      // Edytor CM nie jest zamontowany (lazy chunk, podgląd): do dokumentu idzie tylko zmieniony zakres.
      // Podmiana całej treści skasowałaby tekst dopisany w tym czasie na innym urządzeniu.
      const splice = rebaseSplice(editContent, next, collabText.toString());
      if (!splice) {
        setEditContent(collabText.toString());
        toast("Treść zmieniła się na innym urządzeniu. Powtórz zmianę.");
        return false;
      }
      const apply = () => {
        if (splice.remove > 0) collabText.delete(splice.at, splice.remove);
        if (splice.insert) collabText.insert(splice.at, splice.insert);
      };
      if (collabText.doc) collabText.doc.transact(apply);
      else apply();
      setEditContent(collabText.toString());
      return true;
    }
    setEditContent(next);
    return true;
  }

  /** Start sesji: kopia treści z `beginNoteTextEdit` (ta sama, którą widzi peer), a nie surowy `note`. */
  function begin() {
    versionSavedRef.current = false;
    setIsEditing(true);
    setEditTitle(note.title);
    setTitleBase(note.title);
    const base = beginNoteTextEdit(note.id) ?? note.content;
    openContentRef.current = base;
    savedContentRef.current = base;
    const list = note.checklist || [];
    setEditContent(base);
    setEditChecklist(list);
    savedChecklistRef.current = list;
    setShowChecklist(list.length > 0);
    historyRef.current = emptyHistory();
    lastSnapRef.current = { content: base, checklist: list };
    syncHistoryFlags();
  }

  /**
   * B2.2: blok w osobnych liniach w miejscu `point` (zapamiętanym przed przygotowaniem obrazu); tekst dopisany
   * w międzyczasie przed tym miejscem albo za nim przesuwa je (`rebaseOffset`), a tekst usunięty wokół niego stawia blok
   * na końcu.
   * Kursor idzie za blok tylko wtedy, gdy stał w tym miejscu (ktoś, kto pisze dalej, nie traci karetki).
   * `false` — edytor jest już zamknięty albo zapis odrzucono.
   */
  function insertBlock(point: InsertPoint, block: string): boolean {
    const ta = textareaRef.current;
    if (!ta) return false;
    const current = ta.value;
    const at = rebaseOffset(point.text, current, point.at, point.at) ?? current.length;
    const caretHere = ta.selectionStart === ta.selectionEnd && ta.selectionEnd === at;
    const { text, caret } = insertBlockAt(current, at, block);
    // Zaznaczenie kończące się w tym miejscu zostaje bez bloku (nie rośnie o nową linię); dalsze pozycje idą za blok.
    const shift = (p: number) => (p > at ? p + text.length - current.length : p);
    return replaceText(text, caretHere ? [caret, caret] : [shift(ta.selectionStart), shift(ta.selectionEnd)]);
  }

  /** Nowa treść z zaznaczeniem `sel`. Zwykłe pole po zmianie `value` stawia karetkę na końcu — wraca po renderze. */
  function replaceText(text: string, sel: [number, number]): boolean {
    if (!writeContent(text, sel)) return false;
    requestAnimationFrame(() => textareaRef.current?.setSelectionRange(sel[0], sel[1]));
    return true;
  }

  /** Pogrubienie, kursywa itd. z paska: otacza zaznaczenie i ustawia kursor w środku. */
  function handleFormatInsert(before: string, after: string) {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = editContent.slice(start, end);
    const newContent = editContent.slice(0, start) + before + selected + after + editContent.slice(end);
    writeContent(newContent, [start + before.length, end + before.length]);
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + before.length, end + before.length);
    }, 0);
  }

  /**
   * „Wyodrębnij”: zaznaczenie idzie do nowej notatki, a w tej zostaje `[[tytuł]]` na jego miejscu.
   * Nową notatkę zapisujemy od razu; bieżąca treść idzie szkicem jak każda edycja (autozapis / odmontowanie).
   */
  function handleExtractSelection() {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = Math.min(ta.selectionStart, ta.selectionEnd);
    const end = Math.max(ta.selectionStart, ta.selectionEnd);
    const selected = editContent.slice(start, end);
    if (!selected.trim()) {
      toast("Zaznacz tekst, który chcesz wyodrębnić");
      return;
    }
    const created = createNoteFromSelection(selected);
    const { content, caret } = replaceSelectionWithLink(editContent, start, end, created.title);
    writeContent(content, [caret, caret]);
    // N2 planu rozwoju: Cofnij usuwa nową notatkę i przywraca tekst w miejsce linku. Bierze bieżącą treść, więc to,
    // co dopisano po wyodrębnieniu, zostaje. Gdy edytor jest już zamknięty albo linku nie ma, nic nie usuwamy.
    toastWithUndo(`Wyodrębniono do notatki „${created.title}”`, () => {
      const restored = textareaRef.current ? restoreExtractedSelection(draftRef.current.content, start, created.title, selected) : null;
      if (!restored || !writeContent(restored.content, [restored.start, restored.end])) {
        toast("Nie da się cofnąć — link do nowej notatki jest już zmieniony albo notatka zamknięta.");
        return;
      }
      yjsStore.removeNote(created.id);
    });
    setTimeout(() => {
      ta.focus();
      ta.setSelectionRange(caret, caret);
    }, 0);
  }

  return {
    isEditing,
    editTitle, setEditTitle,
    editContent, setEditContent,
    editChecklist, setEditChecklist,
    showChecklist, setShowChecklist,
    showPreview, setShowPreview,
    fullEditor, setFullEditor,
    findOpen, setFindOpen,
    textareaRef,
    wiki,
    slash,
    handleEditSelect,
    handleEditKeyDown,
    handleFormatInsert,
    handleExtractSelection,
    writeContent,
    insertBlock,
    replaceText,
    /**
     * B2.2: pole edycji rysuje obrazy z treści (edytor CM) — galeria kafla pokazuje wtedy tylko resztę. „Podgląd” się
     * nie liczy: na telefonie zakładka „Edycja” go chowa.
     */
    showsInlineImages: cmOn,
    undo,
    redo,
    /** W edytorze CM historia jest w silniku — przyciski zawsze aktywne. */
    canUndo: canUndo || cmOn,
    canRedo: canRedo || cmOn,
    /** Tryb wiązania z `Y.Text` (Faza 1b); `null` poza nim. */
    collabText,
    commitDraft,
    handleSave,
    begin,
  };
}

/** Wynik `useNoteEditSession` — to samo przekazuje się edytorowi kafla (`NoteEditor`). */
export type NoteEditSession = ReturnType<typeof useNoteEditSession>;
