import { barFill } from "@/lib/barFill";
import { createElement, useRef } from "react";
import { toast } from "sonner";
import type { Note } from "@/hooks/useNotes";
import type { useNoteViewActions } from "@/hooks/NoteViewActionsContext";
import type { NoteEditSession } from "@/hooks/useNoteEditSession";
import { useLatestRef } from "@/hooks/useLatestRef";
import { hasTooManyPixels, pixelLimitNotice, prepareImageOrReason } from "@/lib/imagePrepare";
import { dataUrlToBlob, imageStore } from "@/lib/imageStore";
import { IMAGE_EXT_BY_TYPE, imageEmbedLine, removeImageEmbed, type InsertPoint } from "@/lib/imageEmbeds";
import { isTextControlFocused } from "@/lib/textControl";
import { pastedImageFiles } from "@/lib/clipboardPaste";
import { isShareableImage } from "@/lib/shareInbox";
import { toastWithUndo } from "@/lib/undoToast";

const PROGRESS_TOAST = "note-images-progress";
/** Pasek postępu pokazuje się dopiero, gdy przygotowanie trwa dłużej (mały zrzut ekranu wchodzi bez migania). */
const PROGRESS_DELAY_MS = 300;

const isImageFile = (f: File) => isShareableImage(f.type);

/** Pasek postępu w opisie tościka, wyglądem jak `ui/progress` — zwykłe elementy, bo hooki nie importują komponentów. */
const progressBar = (value: number) =>
  createElement(
    "div",
    { role: "progressbar", "aria-label": "Postęp dodawania obrazów", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": value, className: "mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary" },
    createElement("div", { className: "h-full bg-primary transition-transform motion-reduce:transition-none", style: barFill(value) }),
  );

/**
 * Obrazy notatki w kaflu: dodawanie z pliku, wklejanie do pola treści, rysunek i usuwanie.
 * Obraz trafia do `imageStore` (bajty), a notatka dostaje tylko referencję (klucz SHA-256).
 * Wyciągnięte z `NoteCard` bez zmiany zachowania; testy: `e2e/note-look.spec.ts`
 * i `e2e/editing.spec.ts` (edycja z obrazem), plus `e2e/paste-html.spec.ts` dla wklejania tekstu.
 */
export function useNoteImages({ note, onUpdate, session }: { note: Note; session: Pick<NoteEditSession, "insertBlock" | "textareaRef" | "replaceText"> } & Pick<ReturnType<typeof useNoteViewActions>, "onUpdate">) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Po `await` liczy się bieżąca notatka i bieżąca sesja (obrazy dodane w międzyczasie, nowy szkic), nie te z renderu.
  const noteRef = useLatestRef(note);
  const sessionRef = useLatestRef(session);

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files) return;
    await addImages(Array.from(files), null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  /** Wklejony zrzut ekranu albo skopiowany obraz trafia do notatki zamiast do pola tekstu; wklejony PDF — do załączników. */
  function handleEditPaste(e: React.ClipboardEvent<Element>) {
    // Notatka prywatna: pliki przejmuje panel plików skarbca (szyfruje); jawny zapis zostawiłby bajty w IndexedDB
    // (przegląd K6.3, M-1).
    if (note.locked || e.defaultPrevented) return;
    const files = Array.from(e.clipboardData.files);
    if (files.some((f) => f.type === "application/pdf")) {
      e.preventDefault();
      void addFiles(files);
      return;
    }
    const pasted = pastedImageFiles(e.clipboardData);
    if (pasted.length === 0) return;
    e.preventDefault();
    const ta = session.textareaRef.current;
    void addImages(pasted, ta && { text: ta.value, at: ta.selectionEnd });
  }

  /**
   * Plan Notatek 2.6: pliki przeciągnięte na otwarty edytor — obrazy w miejscu upuszczenia (B2.2), PDF do załączników.
   * Łapane w fazie przechwytywania, zanim CodeMirror wstawi zawartość pliku jako tekst. Przeciągany tekst idzie dalej bez zmian.
   */
  function handleEditDragOver(e: React.DragEvent<Element>) {
    if (Array.from(e.dataTransfer.types).includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }
  }
  function handleEditDrop(e: React.DragEvent<Element>) {
    const files = Array.from(e.dataTransfer.files);
    // Notatka prywatna: jak przy wklejaniu (M-1) — `NoteEditor` i tak nie podpina wtedy upuszczania.
    if (files.length === 0 || note.locked) return;
    e.preventDefault();
    e.stopPropagation();
    const images = files.filter(isImageFile);
    const rest = files.filter((f) => !isImageFile(f));
    if (images.length) void addImages(images, dropPoint(e));
    if (rest.length) void addFiles(rest);
  }

  /** Miejsce upuszczenia: pozycja pod kursorem myszy (CodeMirror); poza tekstem — karetka w polu z fokusem, inaczej koniec. */
  function dropPoint(e: React.DragEvent<Element>): InsertPoint | null {
    const ta = session.textareaRef.current;
    if (!ta) return null;
    return { text: ta.value, at: ta.posAtCoords?.(e.clientX, e.clientY) ?? (isTextControlFocused(ta) ? ta.selectionEnd : ta.value.length) };
  }

  /**
   * Obrazy → magazyn (większe niż limit są skalowane; gdy się nie da — komunikat) → `note.images` (kopia, synchronizacja,
   * sprzątanie magazynu). B2.2: z `point` (wklejenie, upuszczenie) także `![[_zalaczniki/…]]` w tym miejscu treści,
   * w osobnych liniach. Bez `point` („Dodaj obrazek”), dla typów, których nie zapisujemy na dysk (SVG…), i przy edytorze
   * zamkniętym w trakcie — obraz trafia tylko do galerii notatki.
   */
  async function addImages(files: File[], point: InsertPoint | null) {
    const refs: string[] = [];
    const lines: string[] = [];
    let skipped = 0;
    let tooManyPixels = 0;
    let done = 0;
    let shown = false;
    const showProgress = () => {
      shown = true;
      const value = Math.round((done / files.length) * 100);
      toast.loading(files.length === 1 ? "Dodaję obraz…" : `Dodaję obrazy: ${done} z ${files.length}`, {
        id: PROGRESS_TOAST,
        description: progressBar(value),
      });
    };
    const timer = setTimeout(showProgress, PROGRESS_DELAY_MS);
    try {
      for (const file of files) {
        const prepared = await prepareImageOrReason(file);
        if (!prepared.ok) {
          if (prepared.reason === "pixels") tooManyPixels++;
          else skipped++;
        } else {
          const ref = await imageStore.putBlob(prepared.blob);
          refs.push(ref);
          const ext = IMAGE_EXT_BY_TYPE[prepared.blob.type.toLowerCase()];
          if (ext) lines.push(imageEmbedLine(ref, ext));
        }
        done++;
        if (shown) showProgress();
      }
    } catch {
      toast.error("Nie udało się zapisać obrazka", { description: "Brakuje miejsca w pamięci przeglądarki. Usuń stare notatki z obrazkami i spróbuj ponownie." });
    } finally {
      clearTimeout(timer);
      if (shown) toast.dismiss(PROGRESS_TOAST);
    }
    if (tooManyPixels > 0) toast.error(...pixelLimitNotice(tooManyPixels, refs.length > 0));
    if (skipped > 0) {
      toast.error(skipped === 1 ? "Obrazek jest za duży (max 2 MB)" : `${skipped} obrazków jest za dużych (max 2 MB)`, {
        description: refs.length > 0 ? "Pozostałe zostały dodane." : undefined,
      });
    }
    if (refs.length === 0) return;
    const current = noteRef.current.images || [];
    const added = [...new Set(refs)].filter((r) => !current.includes(r));
    if (added.length) onUpdate?.(note.id, { images: [...current, ...added] });
    if (lines.length && point) sessionRef.current.insertBlock(point, lines.join("\n"));
  }

  /** Obrazy i PDF tą samą drogą co udostępnianie i Skrzynka (limity, zmniejszanie, komunikaty o odrzuconych). */
  async function addFiles(files: File[]) {
    try {
      const { importNoteFiles, warnImportedFiles } = await import("@/lib/inboxFiles");
      const imported = await importNoteFiles(files);
      warnImportedFiles(imported);
      const patch: Partial<Note> = {};
      if (imported.images.length) patch.images = [...(noteRef.current.images || []), ...imported.images];
      if (imported.attachments.length) patch.attachments = [...(noteRef.current.attachments ?? []), ...imported.attachments];
      if (patch.images || patch.attachments) {
        onUpdate?.(note.id, patch);
        const n = imported.images.length + imported.attachments.length;
        toast.success(n === 1 ? "Dodano plik do notatki" : `Dodano pliki do notatki: ${n}`);
      }
    } catch {
      toast.error("Nie udało się dodać plików", { description: "Sprawdź połączenie i spróbuj jeszcze raz." });
    }
  }

  /** B2.1: obrazy osadzone w wklejonym HTML (`data:`) → obrazy notatki; prywatna notatka ich nie przyjmuje (M-1). */
  async function addDataImages(dataUrls: string[]) {
    if (note.locked || dataUrls.length === 0) return;
    const refs: string[] = [];
    let tooManyPixels = 0;
    try {
      for (const url of dataUrls) {
        const blob = dataUrlToBlob(url);
        if (await hasTooManyPixels(blob)) tooManyPixels++;
        else refs.push(await imageStore.putBlob(blob));
      }
    } catch {
      toast.error("Nie udało się zapisać obrazka", { description: "Brakuje miejsca w pamięci przeglądarki. Usuń stare obrazy i spróbuj ponownie." });
    }
    if (tooManyPixels > 0) toast.error(...pixelLimitNotice(tooManyPixels, refs.length > 0));
    if (refs.length) {
      onUpdate?.(note.id, { images: [...(noteRef.current.images || []), ...refs] });
      toast.success(refs.length === 1 ? "Wklejony obraz dodano do obrazów notatki" : `Wklejone obrazy dodano do obrazów notatki: ${refs.length}`);
    }
  }

  /** Rysunek z płótna (data URL) zapisywany jak zwykły obraz. */
  function addDrawing(dataUrl: string) {
    imageStore.putDataUrl(dataUrl)
      .then((ref) => onUpdate?.(note.id, { images: [...(noteRef.current.images || []), ref] }))
      .catch(() => toast.error("Nie udało się zapisać rysunku", { description: "Brakuje miejsca w pamięci przeglądarki. Usuń stare obrazy albo zrób kopię zapasową i spróbuj ponownie." }));
  }

  /**
   * Usunięcie z „Cofnij” — obraz wraca na swoje miejsce. B2.2: obraz osadzony w treści szkicu znika też
   * z treści (w treści nie może zostać klucz spoza `images`), a „Cofnij” wstawia jego linię z powrotem.
   */
  function removeImage(idx: number) {
    const before = [...(note.images || [])];
    const updated = [...before];
    const [ref] = updated.splice(idx, 1);
    const ta = session.textareaRef.current;
    const cut = ta && ref ? removeImageEmbed(ta.value, ref) : null;
    if (cut && ta) {
      // Karetka za usuniętą linią cofa się o jej długość (inaczej trafiłaby w inną linię).
      const removed = ta.value.length - cut.text.length;
      const keep = (p: number) => (p <= cut.at ? p : Math.max(cut.at, p - removed));
      if (!session.replaceText(cut.text, [keep(ta.selectionStart), keep(ta.selectionEnd)])) return;
    }
    onUpdate?.(note.id, { images: updated });
    toastWithUndo("Usunięto obrazek", () => {
      // Tylko usunięty obraz na swoje miejsce: dodane w międzyczasie zostają.
      const now = [...(noteRef.current.images || [])];
      if (ref && !now.includes(ref)) now.splice(Math.min(idx, now.length), 0, ref);
      onUpdate?.(note.id, { images: now });
      if (cut) sessionRef.current.insertBlock(cut, cut.line);
    });
  }

  return { fileInputRef, handleImageUpload, handleEditPaste, handleEditDragOver, handleEditDrop, addDrawing, removeImage, addDataImages };
}
