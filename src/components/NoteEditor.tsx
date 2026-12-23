import { RecoveredBanner } from "@/components/vault/RecoveredBanner";
import { Bell, Eye, EyeOff, Expand, History, ListChecks, Minimize2, Redo2, Scissors, Undo2, X } from "lucide-react";
import type { Note } from "@/hooks/useNotes";
import type { NoteEditSession } from "@/hooks/useNoteEditSession";
import { cn } from "@/lib/utils";
import { useFeatureFlags } from "@/lib/featureFlags";
import { useNotesContextOptional } from "@/hooks/NotesProvider";
import { TitleField } from "./TitleField";
import { MarkdownRenderer, FormatToolbar } from "./MarkdownRenderer";
import { AttachmentsPanel } from "./AttachmentsPanel";
import { ChecklistConvertButtons, ChecklistEditor } from "./ChecklistEditor";
import { EditorStatsLine } from "./EditorStats";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { findDateInText } from "@/lib/dateInText";
import { htmlToMarkdownWithImages, stripImageMarkers } from "@/lib/htmlToMarkdown";
import { formatReminderShort } from "@/lib/reminderTime";
import { toastWithUndo } from "@/lib/undoToast";
import { dateTimePl } from "@/lib/dateFormat";
import type { NoteVersion } from "@/lib/versionsStore";

/** Pasek „Znajdź i zamień” (Ctrl+F/H) ładowany przy pierwszym użyciu. */
const FindReplaceBar = lazy(() => import("./FindReplaceBar").then((m) => ({ default: m.FindReplaceBar })));

/** Edytor CodeMirror 6 (krok 1a, za flagą `cmEditor`) — ładowany dopiero po włączeniu flagi. */
const CmEditor = lazy(() => import("./editor/CmEditor").then((m) => ({ default: m.CmEditor })));
// K6.3: pliki skarbca — szyfrowanie i podgląd poza paczką startową.
const VaultFilesPanel = lazy(() => import("./vault/VaultFilesPanel"));

// N7: pola notatki — komórki tabeli poza paczką startową.
const NotePropsPanel = lazy(() => import("./NotePropsPanel").then((m) => ({ default: m.NotePropsPanel })));

/**
 * Edytor notatki: tytuł, pasek narzędzi, treść (z podglądem), lista zadań, załączniki
 * i „Zapisz”. Ten sam komponent w kaflu (`full={false}`) i w oknie pełnoekranowym
 * (`full`). Stan siedzi w `useNoteEditSession`, który dostaje przez `session`.
 */
export function NoteEditor({
  full,
  note,
  session,
  spellcheck,
  editorScrolled,
  knownTitles,
  onWikiClick,
  onUpdate,
  onPaste,
  onPasteImages,
  onFileDragOver,
  onFileDrop,
  versions,
}: {
  full: boolean;
  note: Note;
  session: NoteEditSession;
  spellcheck: boolean;
  /** Przewinięto treść okna — nagłówek dostaje cień. */
  editorScrolled: boolean;
  knownTitles: Set<string> | undefined;
  onWikiClick: ((title: string) => void) | undefined;
  onUpdate: ((id: string, updates: Partial<Omit<Note, "id" | "createdAt">>) => void) | undefined;
  onPaste: (e: React.ClipboardEvent<Element>) => void;
  /** B2.1: obrazy `data:` z wklejonego HTML (do obrazów notatki). */
  onPasteImages?: (dataUrls: string[]) => void;
  /** Pliki przeciągnięte na edytor (plan 2.6) — przechwytywane, zanim dojdą do pola tekstu. */
  onFileDragOver?: (e: React.DragEvent<Element>) => void;
  onFileDrop?: (e: React.DragEvent<Element>) => void;
  /** Zapisane wersje notatki, od najnowszej — „Poprzednia wersja” na pasku (NN-1). */
  versions?: NoteVersion[];
}) {
  const {
    editTitle, setEditTitle,
    editContent, setEditContent, writeContent, collabText,
    editChecklist, setEditChecklist,
    showChecklist, setShowChecklist,
    showPreview, setShowPreview,
    setFullEditor,
    findOpen, setFindOpen,
    textareaRef,
    wiki,
    slash,
    handleEditSelect,
    handleEditKeyDown,
    handleFormatInsert,
    handleExtractSelection,
    undo, redo, canUndo, canRedo,
    commitDraft,
    handleSave,
  } = session;

  // NN-1: najnowsza wersja inna niż szkic — zwykle treść sprzed tej edycji. Przywrócenie idzie przez `writeContent`, więc „Wycofaj zmianę” je cofa.
  const prevVersion = versions?.find((v) => v.content !== editContent);

  // Pełny ekran z listą: lista zaraz pod treścią i to ona wypełnia okno —
  // inaczej pusta treść zajmowała ekran, a pozycje lądowały na dole.
  const [phoneTab, setPhoneTab] = useState<"edit" | "preview">("edit");
  // Terminy 3.4: pierwszy termin z treści (np. „w piątek o 10”); ukrycie dotyczy tej jednej frazy.
  const dateHint = useMemo(() => (note.reminder === null ? findDateInText(editContent) : null), [editContent, note.reminder]);
  const [dismissedHint, setDismissedHint] = useState<string | null>(null);
  const contentFills = full && !showChecklist;
  const textareaCls = full
    ? cn("w-full bg-transparent text-base leading-relaxed text-foreground/90 outline-hidden resize-none", contentFills && "h-full")
    : "w-full bg-transparent text-sm text-foreground/80 outline-hidden resize-none";
  // Pole treści: zwykłe `textarea` albo CodeMirror za flagą `cmEditor` (plan rozbudowy, Faza 1a).
  // Oba dostają to samo `textareaRef` (`TextControl`) i te same zdarzenia, więc reszta edytora nie zależy od silnika.
  const cmOn = useFeatureFlags().cmEditor;
  const propDefs = useNotesContextOptional()?.propDefs ?? [];
  // Enter w tytule zanim CM zamontuje się (chunk ładuje się leniwie): fokus wejdzie przy montażu.
  const [bodyFocusPending, setBodyFocusPending] = useState(false);
  // Chunk CM ładujemy od razu przy otwarciu edytora, a nie dopiero przy pierwszym renderze pola —
  // inaczej szybki Enter w tytule trafia przed montażem i fokus nie wchodzi do treści.
  useEffect(() => { if (cmOn) void import("./editor/CmEditor"); }, [cmOn]);
  /** B2.1: to samo co w CodeMirror — HTML ze schowka jako Markdown w miejscu kursora (tryb bez CM). */
  function pasteHtmlInTextarea(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const html = e.clipboardData.getData("text/html");
    if (!html.trim()) return;
    const { markdown, images } = htmlToMarkdownWithImages(html);
    const md = stripImageMarkers(markdown).trim();
    if ((!md && images.length === 0) || (md === e.clipboardData.getData("text/plain").trim() && images.length === 0)) return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart, end = el.selectionEnd;
    if (md) {
      setEditContent(editContent.slice(0, start) + md + editContent.slice(end));
      requestAnimationFrame(() => el.setSelectionRange(start + md.length, start + md.length));
    }
    if (images.length) onPasteImages?.(images.map((i) => i.src));
  }

  function renderEditor(cls: string) {
    if (cmOn) {
      return (
        <Suspense fallback={<div className={cn(cls, "min-h-15")} aria-busy="true" />}>
          <CmEditor
            key={collabText ? `${note.id}:collab` : `${note.id}:plain`}
            value={editContent}
            onChange={setEditContent}
            onSelect={handleEditSelect}
            onKeyDown={handleEditKeyDown}
            onPaste={onPaste}
            onPasteImages={onPasteImages}
            textControlRef={textareaRef}
            autoFocus={bodyFocusPending}
            yText={collabText ?? undefined}
            spellcheck={spellcheck}
            placeholder="Treść notatki..."
            ariaLabel="Treść notatki"
            className={cls}
          />
        </Suspense>
      );
    }
    return (
      <textarea
        spellCheck={spellcheck}
        ref={(el) => { textareaRef.current = el; }}
        value={editContent}
        onChange={(e) => setEditContent(e.target.value)}
        {...wiki.textareaProps}
        onSelect={handleEditSelect}
        onKeyDown={handleEditKeyDown}
        onPaste={(e) => { onPaste(e); if (!e.defaultPrevented) pasteHtmlInTextarea(e); }}
        className={cls}
        placeholder="Treść notatki..."
      />
    );
  }

  return (
    <div
      data-note-editor=""
      className={full ? "flex flex-col gap-3 h-full min-h-0" : "space-y-2"}
      onClick={(e) => e.stopPropagation()}
      onDragOverCapture={note.locked ? undefined : onFileDragOver}
      onDropCapture={note.locked ? undefined : onFileDrop}
      // Wyjście fokusem poza edytor zapisuje, ale go nie zamyka —
      // zamknięcie przy kliknięciu w paletę kolorów byłoby zaskoczeniem.
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commitDraft();
      }}
    >
      {/* Pełny ekran: tytuł i pasek narzędzi jako nagłówek — cień dopiero po przewinięciu treści. */}
      <div
        data-editor-header={full ? "" : undefined}
        data-scrolled={full && editorScrolled ? "" : undefined}
        className={full ? cn(
          "sticky top-0 z-raised -mx-4 -mt-1 space-y-2 bg-background px-4 pt-1 pb-2 transition-shadow duration-fast sm:-mx-6 sm:px-6",
          editorScrolled && "shadow-elevation-1",
        ) : "space-y-2"}
      >
      {/* W oknie `pr-*` zostawia miejsce na ✕ w prawym górnym rogu. */}
      <TitleField spellCheck={spellcheck} autoFocus value={editTitle} onChange={setEditTitle} onEnter={() => { if (textareaRef.current) textareaRef.current.focus(); else setBodyFocusPending(true); }} className={cn("w-full bg-transparent font-display font-semibold text-foreground outline-hidden", full && "text-2xl pr-8 coarse:pr-12")} placeholder="Tytuł" />
      {findOpen && <Suspense fallback={null}><FindReplaceBar value={editContent} onChange={writeContent} textareaRef={textareaRef} onClose={() => setFindOpen(false)} /></Suspense>}
      <div className="flex items-center gap-1">
        {/* NN-1: na telefonie nie ma Ctrl+Z — cofanie tekstu i zmian listy pod palcem. */}
        <IconButton size="sm" onClick={undo} disabled={!canUndo} title="Wycofaj zmianę (Ctrl+Z)" aria-label="Wycofaj zmianę">
          <Undo2 className="size-3.5" />
        </IconButton>
        <IconButton size="sm" onClick={redo} disabled={!canRedo} title="Ponów zmianę (Ctrl+Shift+Z)" aria-label="Ponów zmianę">
          <Redo2 className="size-3.5" />
        </IconButton>
        {prevVersion && (
          <IconButton
            size="sm"
            onClick={() => {
              const before = editContent;
              if (!writeContent(prevVersion.content)) return;
              toastWithUndo(`Przywrócono treść z ${dateTimePl(prevVersion.timestamp)}`, () => writeContent(before));
            }}
            title={`Przywróć poprzednią wersję (${dateTimePl(prevVersion.timestamp)})`}
            aria-label="Poprzednia wersja"
          >
            <History className="size-3.5" />
          </IconButton>
        )}
        <FormatToolbar onInsert={handleFormatInsert} />
        <IconButton
          size="sm"
          onClick={handleExtractSelection}
          title="Wyodrębnij zaznaczenie do nowej notatki"
          aria-label="Wyodrębnij zaznaczenie do nowej notatki"
        >
          <Scissors className="size-3.5" />
        </IconButton>
        <IconButton
          size="sm"
          tone={showPreview ? "active" : "muted"}
          // Na telefonie włączenie podglądu od razu pokazuje zakładkę „Podgląd” — inaczej oko nic widocznego nie robiło.
          onClick={() => { if (!showPreview) setPhoneTab("preview"); setShowPreview(!showPreview); }}
          className="ml-auto"
          title={showPreview ? "Ukryj podgląd" : "Podgląd Markdown"}
          aria-label={showPreview ? "Ukryj podgląd" : "Podgląd Markdown"}
        >
          {showPreview ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
        </IconButton>
        <IconButton
          size="sm"
          onClick={() => setFullEditor(!full)}
          // Na telefonie edycja jest zawsze pełnoekranowa — powrót do wąskiego kafla nie ma sensu.
          className="max-sm:hidden"
          title={full ? "Wróć do kafla" : "Pełny ekran"}
          aria-label={full ? "Wróć do kafla" : "Pełny ekran"}
        >
          {full ? <Minimize2 className="size-3.5" /> : <Expand className="size-3.5" />}
        </IconButton>
      </div>
      </div>

      {/* `relative`: tu kotwiczy się lista podpowiedzi `[[` (pozycja karetki). */}
      <div className={cn("relative", contentFills && "flex-1 min-h-0")}>
        {showPreview ? (
          <>
            {/* A3 (plan mobile 1.1): na telefonie Edycja i Podgląd to zakładki, obok siebie dopiero od sm. */}
            <div role="tablist" aria-label="Edycja i podgląd" className="mb-2 flex gap-1 sm:hidden">
              {(["edit", "preview"] as const).map((t) => (
                <Button
                  key={t}
                  type="button"
                  variant="outline"
                  size="sm"
                  role="tab"
                  aria-selected={phoneTab === t}
                  onClick={() => setPhoneTab(t)}
                  className={cn("h-8 flex-1 text-xs font-normal coarse:h-11", phoneTab === t ? "border-primary/60 bg-primary/10 text-primary-ink" : "text-muted-foreground")}
                >
                  {t === "edit" ? "Edycja" : "Podgląd"}
                </Button>
              ))}
            </div>
            <div className={cn("grid grid-cols-1 gap-2 sm:grid-cols-2", contentFills && "h-full")}>
              <div className={cn("min-w-0", phoneTab === "preview" && "max-sm:hidden", contentFills && "h-full")}>
                {renderEditor(cn(textareaCls, "border border-border/30 rounded-field p-2", !contentFills && "min-h-20"))}
              </div>
              <div className={cn("bg-muted/20 rounded-field p-2 overflow-y-auto border border-border/30", contentFills ? "h-full" : "min-h-20", phoneTab === "edit" && "max-sm:hidden")}>
                {editContent ? <MarkdownRenderer content={editContent} knownTitles={knownTitles} onWikiClick={onWikiClick} /> : <p className="ui-hint italic">Podgląd…</p>}
              </div>
            </div>
          </>
        ) : (
          renderEditor(cn(textareaCls, !full && "min-h-15"))
        )}
        {wiki.popup()}{slash.popup()}
      </div>

      {/* Checklist toggle + konwersja tekst ↔ lista */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowChecklist(!showChecklist)}
          className={cn("-ml-2 h-7 gap-1.5 px-2 text-xs font-normal coarse:h-11 [&_svg]:size-3.5", showChecklist ? "text-primary-ink hover:text-primary-ink" : "text-muted-foreground")}
        >
          <ListChecks />
          {showChecklist ? "Lista zadań" : "Dodaj listę"}
        </Button>
        <ChecklistConvertButtons
          content={editContent}
          checklist={editChecklist}
          onConvert={(r, toList) => { if (writeContent(r.content)) { setEditChecklist(r.checklist); setShowChecklist(toList); } }}
        />
      </div>

      {showChecklist && (
        <div className={full ? "flex-1 min-h-0 overflow-y-auto" : undefined}>
          <ChecklistEditor noteId={note.id} items={editChecklist} onChange={setEditChecklist} />
        </div>
      )}

      {note.locked && <RecoveredBanner noteId={note.id} className="rounded-control" />}

      {/* Terminy 3.4: data w treści jako podpowiedź — nic nie ustawia się samo. */}
      {!note.locked && !note.trashed && note.reminder === null && onUpdate && dateHint && dismissedHint !== dateHint.phrase && (
        // Telefon: zdanie na cały rząd, przyciski pod nim (obok przycisku łamało się co słowo); od `sm` jeden rząd.
        <div data-testid="date-hint" className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-control border border-border/60 bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground">
          <p className="flex min-w-0 basis-full items-start gap-2 sm:basis-0 sm:flex-1 sm:items-center">
            <Bell className="mt-px size-3.5 shrink-0 sm:mt-0" aria-hidden />
            <span className="min-w-0">
              W treści jest termin: „{dateHint.phrase}” — <span className="font-mono tabular-nums text-foreground">{formatReminderShort(dateHint.date.getTime())}</span>
            </span>
          </p>
          <Button type="button" size="sm" variant="outline" className="h-7 max-sm:ml-5.5 coarse:h-11"
            onClick={() => {
              const at = dateHint.date.getTime();
              onUpdate(note.id, { reminder: at });
              toastWithUndo(`Ustawiono przypomnienie: ${formatReminderShort(at)}`, () => onUpdate(note.id, { reminder: null }));
            }}>
            Ustaw przypomnienie
          </Button>
          <IconButton size="sm" onClick={() => setDismissedHint(dateHint.phrase)} aria-label="Ukryj podpowiedź terminu">
            <X className="size-3.5" aria-hidden />
          </IconButton>
        </div>
      )}

      {note.locked && <Suspense fallback={null}><VaultFilesPanel noteId={note.id} editable={!note.trashed} /></Suspense>}
      {!note.locked && <AttachmentsPanel attachments={note.attachments ?? []} onChange={(attachments) => onUpdate?.(note.id, { attachments })} showAddButton />}

      {/* Notatka prywatna nie ma pól: zamknięcie w skarbcu je usuwa. */}
      {!note.locked && propDefs.length > 0 && onUpdate && (
        <Suspense fallback={null}><NotePropsPanel note={note} defs={propDefs} onUpdate={onUpdate} /></Suspense>
      )}

      <div className="flex items-center justify-between">
        <EditorStatsLine textareaRef={textareaRef} value={editContent} />
        <Button variant="ghost" size="sm" onClick={handleSave} className="h-8 text-primary-ink hover:bg-primary/10 hover:text-primary-ink coarse:h-11">Zapisz</Button>
      </div>
    </div>
  );
}
