import { useState, useRef, memo, useEffect, useMemo, Suspense } from "react";
import { lazyPart } from "@/lib/lazyOptional";
import { markNoteOpened } from "@/lib/lastOpened";
import { m as motion, AnimatePresence } from "framer-motion";
import { tween, dur, ease } from "@/lib/motion";
import { cascadeDelay } from "@/lib/cardMotion";
import { Check } from "lucide-react";
import { Pin, PinOff, Archive, ArchiveRestore, X, Ellipsis } from "lucide-react";
import { ColorPicker, colorClasses } from "./ColorPicker";
import { useNoteImages } from "@/hooks/useNoteImages";
import { galleryImages } from "@/lib/imageEmbeds";
import { haptic } from "@/lib/haptics";
import { ActionBtn, MoreActions, PrimaryActions } from "./NoteCardActions";
import { NoteEditor } from "./NoteEditor";
import { useCardGestures } from "@/hooks/useCardGestures";
import { useCardMotion } from "@/hooks/useCardMotion";
import { NoteCardBody } from "./NoteCardBody";
import { ActionSheet, DeleteNoteDialog, ImagePreviewDialog } from "./NoteCardDialogs";
import type { Note, NoteColor } from "@/hooks/useNotes";
import { useNoteEditSession } from "@/hooks/useNoteEditSession";
import { NoteImage } from "./NoteImage";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useSearchTerms } from "@/lib/searchTerms";
import { firstSnippet } from "@/lib/searchHighlight";
// Płótno ładowane przy pierwszym „Rysuj” — nie wchodzi do paczki startowej.
const DrawingCanvas = lazyPart(() => import("./DrawingCanvas").then((m) => ({ default: m.DrawingCanvas })));
import { useTrashCountdown } from "@/hooks/useTrashCountdown";
import { useViewPrefs, readingTimeMin } from "@/lib/viewPrefs";
import { useNotesMeta } from "@/hooks/NotesProvider";
import { useNoteViewActions } from "@/hooks/NoteViewActionsContext";
import { useLatch } from "@/hooks/useLatch";
import { useOriginFromTile } from "@/hooks/useOriginFromTile";
import { backlinksOf } from "@/lib/wikiLinks";
import { toggleChecklistItem } from "@/lib/checklistTree";
import { toast } from "sonner";
import type { DraggableAttributes, DraggableSyntheticListeners } from "@dnd-kit/core";
import { shouldOpenContextMenu } from "@/lib/contextMenu";
import { useIsGridNavTabStop } from "@/lib/gridKeyboardNav";

const NO_TITLES: string[] = [];

interface NoteCardProps {
  note: Note;
  index: number;
  dragAttributes?: DraggableAttributes;
  dragListeners?: DraggableSyntheticListeners;
  selected?: boolean;
}

export const NoteCard = memo(function NoteCard({ note, index, dragAttributes, dragListeners, selected }: NoteCardProps) {
  const { folders, allLabels, addLabel: onCreateLabel } = useNotesMeta();
  const {
    onUpdate, onDelete, onTogglePin, onArchive, onUnarchive, onDuplicate, onMoveToFolder,
    isArchived, getVersions, onSaveVersion, onRestoreVersion, onPresent, knownTitles, onWikiClick,
    wikiIndex, onOpenNote, selectionMode, onToggleSelect, animateLayout = true, reminderActions, inboxAge,
  } = useNoteViewActions();
  const noteVersions = getVersions?.(note.id);
  const prefs = useViewPrefs();
  const session = useNoteEditSession({
    note,
    autosaveSeconds: prefs.autosaveSeconds,
    onUpdate,
    onSaveVersion,
    wikiTitles: wikiIndex?.titles ?? NO_TITLES,
  });
  const { isEditing, fullEditor, setFullEditor, wiki, slash, handleSave, begin } = session;
  const tabStop = useIsGridNavTabStop(note.id);
  const [showColors, setShowColors] = useState(false);
  const [showMore, setShowMore] = useState(false);
  // Dotyk: „⋯” otwiera arkusz akcji od dołu zamiast rozkładać ~18 ikon w wąskim kaflu.
  const [sheetOpen, setSheetOpen] = useState(false);
  const searchTerms = useSearchTerms();
  const snippet = searchTerms.length ? firstSnippet(note.content || "", searchTerms) : null;
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showDrawing, setShowDrawing] = useState(false);
  const editorMounted = useLatch(isEditing && fullEditor);
  // Pełny edytor rośnie z kafla (jak czytnik); nagłówek dostaje cień, gdy coś pod nim przewinięto.
  // Element w stanie (ref-callback): treść okna montuje się w portalu Radix render po otwarciu.
  const [editorPanel, setEditorPanel] = useState<HTMLDivElement | null>(null);
  useOriginFromTile(editorPanel, note.id, isEditing && fullEditor, 0.9);
  const [editorScrolled, setEditorScrolled] = useState(false);
  useEffect(() => { if (!isEditing || !fullEditor) setEditorScrolled(false); }, [isEditing, fullEditor]);
  const previewMounted = useLatch(!!previewImage);
  const deleteMounted = useLatch(showDeleteConfirm);
  const drawingMounted = useLatch(showDrawing);
  const sheetMounted = useLatch(sheetOpen);
  const { fileInputRef, handleImageUpload, handleEditPaste, handleEditDragOver, handleEditDrop, addDrawing, removeImage, addDataImages } = useNoteImages({ note, onUpdate, session });
  // B2.2: galeria kafla pokazuje obrazy, których widok nie rysuje w treści. Kafel i zwykłe pole edycji ich nie rysują
  // (w polu osadzenie to tekst), więc wtedy galeria ma wszystkie; edytor CM rysuje je w treści sam.
  const galleryContent = isEditing && session.showsInlineImages ? session.editContent : "";
  const shownImages = useMemo(() => galleryImages(note.images, galleryContent), [note.images, galleryContent]);
  const cardRef = useRef<HTMLDivElement>(null);

  const wordCount = note.content.trim() ? note.content.trim().split(/\s+/).length : 0;
  const trashCountdown = useTrashCountdown(note.trashed ? note.trashedAt : null, cardRef);
  const readMin = readingTimeMin(note.content);

  const backlinks = prefs.showBacklinks && wikiIndex ? backlinksOf(note, wikiIndex) : [];
  const subpage = wikiIndex?.tree.get(note.id);

  function handleChecklistToggle(itemId: string) {
    // 2.2: rodzic odhacza też swoje podzadania (jak w edytorze).
    const updated = toggleChecklistItem(note.checklist || [], itemId).items;
    haptic(updated.every((i) => i.checked) ? "success" : "selection");
    onUpdate?.(note.id, { checklist: updated });
  }

  const { reduce, fx, tilt, showFx, cardVariants, pinFx, setPinFx, stampKey, setStampKey } = useCardMotion({ note, isEditing });
  const {
    isTouch, canSwipePin, canSwipeArchive, swipeEnabled, swipeX, swiping, swipeLabels,
    pinOpacity, archiveOpacity, handleSwipeDown, handleSwipeMove, handleSwipeUp, handleLongPressStart, handleLongPressMove,
    cancelLongPress, longPressed, rotX, rotY, handleMove, handleLeave,
  } = useCardGestures({
    note, isArchived, isEditing, selectionMode, cardRef, tilt, pinSparkle: showFx && fx.sparkle,
    onToggleSelect, onTogglePin, onArchive, onUnarchive, onLongPress: () => setSheetOpen(true),
  });

  // Ten sam zestaw w rozwinięciu „Więcej opcji” i w arkuszu — jeden element, dwa miejsca.
  const moreActions = (
    <MoreActions
      note={note}
      isArchived={isArchived}
      noteVersions={noteVersions}
      folders={folders}
      allLabels={allLabels}
      onCreateLabel={onCreateLabel}
      onAddImage={() => fileInputRef.current?.click()}
      onDraw={() => setShowDrawing(true)}
      onUpdate={onUpdate}
      onMoveToFolder={onMoveToFolder}
      onRestoreVersion={onRestoreVersion}
      onPresent={onPresent}
      onDuplicate={onDuplicate}
      onOpenNote={onOpenNote}
    />
  );

  // Jeden edytor, dwa miejsca: kafel i okno pełnoekranowe. Ten sam stan,
  // autosave i sesja Yjs — rozwinięcie nie zmienia ścieżki zapisu.
  function renderEditor(full: boolean) {
    return (
      <NoteEditor full={full} note={note} session={session} spellcheck={prefs.spellcheck} editorScrolled={editorScrolled} knownTitles={knownTitles} onWikiClick={onWikiClick} onUpdate={onUpdate} onPaste={handleEditPaste} onPasteImages={(urls) => void addDataImages(urls)} onFileDragOver={handleEditDragOver} onFileDrop={handleEditDrop} versions={note.locked ? undefined : noteVersions} />
    );
  }

  return (
    <>
      <div className={cn("relative", tilt && "perspective-[1000px]")}>
      {/* Tła gestu tylko w trakcie przeciągania — 300 kafli nie trzyma 600 elementów framer-motion. */}
      {swipeEnabled && swiping && (
        <>
          {canSwipePin && (
            <motion.div style={{ opacity: pinOpacity }} data-swipe-bg="pin" className="absolute inset-y-0 left-0 w-1/2 rounded-card bg-primary/15 flex items-center justify-start gap-2 pl-5 pointer-events-none text-primary-ink">
              {note.pinned ? <PinOff className="size-6" aria-hidden /> : <Pin className="size-6" aria-hidden />}
              {swipeLabels && <span className="text-sm font-semibold">{note.pinned ? "Odepnij" : "Przypnij"}</span>}
            </motion.div>
          )}
          {canSwipeArchive && (
            <motion.div style={{ opacity: archiveOpacity }} data-swipe-bg="archive" className="absolute inset-y-0 right-0 w-1/2 rounded-card bg-secondary flex items-center justify-end gap-2 pr-5 pointer-events-none text-foreground">
              {swipeLabels && <span className="text-sm font-semibold">{isArchived ? "Przywróć" : "Archiwizuj"}</span>}
              {isArchived ? <ArchiveRestore className="size-6" aria-hidden /> : <Archive className="size-6" aria-hidden />}
            </motion.div>
          )}
        </>
      )}

      <motion.div
        ref={cardRef}
        layout={animateLayout}
        variants={cardVariants}
        // R5 (Faza 5 planu wyglądu): karta kładzie się na kratce — z 8 px wyżej i skali 0,98; sąsiednie przesuwa `layout`.
        // Kaskada tylko dla pierwszych kart (`cascadeDelay`).
        // Wyjście zależy od intencji (kosz/archiwum) — patrz `cardExit`.
        // Opóźnienie tylko dla wejścia: `layout` ma własny tor, więc rozciąganie kafla
        // w edycji i przesuwanie sąsiadów nie czekają w kolejce.
        initial={{ opacity: 0, y: -8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit="exit"
        transition={{
          default: { ...tween.enter, delay: cascadeDelay(index, reduce) },
          layout: { duration: dur.base, ease: ease.out },
        }}
        onMouseMove={tilt ? handleMove : undefined}
        onMouseLeave={tilt ? handleLeave : undefined}
        onPointerDown={(e) => {
          handleLongPressStart(e);
          handleSwipeDown(e);
        }}
        onPointerMove={(e) => { handleLongPressMove(e); handleSwipeMove(e); }}
        onPointerUp={(e) => { cancelLongPress(); handleSwipeUp(e); }}
        onPointerCancel={(e) => { cancelLongPress(); handleSwipeUp(e); }}
        // Dotyk: przytrzymanie otwiera arkusz „⋯” (albo zaznacza w trybie zaznaczania), więc bez menu przeglądarki. Mysz (Q5.3): prawy przycisk rozwija to samo
        // „Więcej opcji” co „⋯” — poza edytorem, linkami i zaznaczonym tekstem (`shouldOpenContextMenu`).
        onContextMenu={isTouch ? (e) => e.preventDefault() : !isTouch && !isEditing ? (e) => {
          if (!shouldOpenContextMenu(e, window.getSelection()?.toString() ?? "")) return;
          e.preventDefault();
          setShowMore(true);
        } : undefined}
        style={{
          ...(tilt ? { rotateX: rotX, rotateY: rotY } : {}),
          // `pan-y`: ruch w bok należy do gestu, a nie przewija strony/tablicy.
          ...(swipeEnabled ? { x: swipeX, touchAction: "pan-y" } : {}),
          ...(tilt ? { transformStyle: "preserve-3d" as const } : {}),
        }}

        role="article"
        aria-label={note.locked ? "Notatka prywatna" : note.title.trim() || "Notatka bez tytułu"}
        data-note-id={note.id}
        data-note-color={note.color}
        data-selected={selected || undefined}
        data-pinned={note.pinned || undefined}
        // Notatka nieruszana od 30 dni — Miedź kładzie na kafel patynę (plan motywów 2.2, signatures.css).
        data-aged={Date.now() - (note.updatedAt ?? note.createdAt) > 30 * 86_400_000 || undefined}
        // Siatka (`NoteGrid`) rozciąga kafel w edycji na dwie kolumny.
        data-tile-editing={isEditing && !fullEditor ? "" : undefined}
        className={cn(
          "group note-card relative rounded-card border note-shadow transition-[box-shadow,border-color,translate] duration-base ease-out-soft overflow-hidden",
          colorClasses[note.color],
          selected ? "note-glow-active border-transparent" : "border-border/50"
        )}
      >
        {/* Animowana ramka (index.css, `.note-frame`): pojawia się przy najechaniu, fokusie i zaznaczeniu. */}
        <span className="note-frame" aria-hidden />
        {/* Stempel przypięcia i pieczątka „gotowe” — czysto dekoracyjne, bez zdarzeń. */}
        {pinFx > 0 && (
          <span key={pinFx} className="pin-stamp" aria-hidden onAnimationEnd={() => setPinFx(0)}>
            <span className="pin-stamp-ripple" />
            <Pin className="size-4 fill-current" />
          </span>
        )}
        {stampKey > 0 && (
          <span key={stampKey} className="card-stamp" aria-hidden onAnimationEnd={() => setStampKey(0)}>
            gotowe
          </span>
        )}

        {/* Selection checkbox */}
        {!isEditing && onToggleSelect && (
          <button
            onClick={(e) => { e.stopPropagation(); onToggleSelect(note.id, e.shiftKey); }}
            className={cn(
              "absolute top-2 right-2 z-sticky size-6 rounded-control border-2 flex items-center justify-center transition-[color,background-color,border-color,opacity] coarse:after:absolute coarse:after:-inset-2.5 coarse:after:content-['']",
              // Start zaznaczania bez Ctrl+A: pole pojawia się po najechaniu / fokusie, a na dotyku jest zawsze lekko widoczne.
              // Plan nowy V12 / NP-2: na dotyku pole ukryte do trybu zaznaczania; ukryte nie łapie stuknięć.
              !(selectionMode || selected) && "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto",
              selected ? "bg-primary border-primary text-primary-foreground" : "bg-background/80 border-border hover:border-primary"
            )}
            aria-label={selected ? "Odznacz notatkę" : "Zaznacz notatkę"}
          >
            {selected && <Check className="size-3.5" strokeWidth={3} />}
          </button>
        )}

        {/* Drag handle — poziomy, na środku górnej krawędzi, żeby nie nachodził na tytuł.
            W edycji schowany: przeciąganie i tak nie ma wtedy sensu. */}
        {dragListeners && !isEditing && (
          <div
            {...dragAttributes}
            {...dragListeners}
            // Q5.1: uchwyt nieaktywnego kafla poza kolejką Tab (dnd-kit daje mu tabIndex 0).
            tabIndex={tabStop ? 0 : -1}
            aria-label="Przeciągnij, aby zmienić kolejność"
            data-drag-handle
            // Na dotyku tylko przy sortowaniu ręcznym — przy innym porządku był szumem na każdym kaflu.
            // W tablicy zawsze: przeniesienie kafla do innej kolumny nie zależy od porządku.
            className={cn((inboxAge ? prefs.inboxSortKey : prefs.sortKey) !== "manual" && prefs.layout !== "board" && "coarse:hidden", "absolute top-0 left-1/2 -translate-x-1/2 z-raised px-3 pt-0.5 pb-0 coarse:px-6 coarse:pt-1.5 coarse:pb-3 coarse:touch-none coarse:opacity-50 cursor-grab active:cursor-grabbing rounded-b-md opacity-0 group-hover:opacity-60 hover:opacity-100! focus-visible:opacity-100 transition-opacity")}
          >
            {/* 10 px wysokości — mieści się w górnym marginesie karty i nie łapie kliknięć w tytuł. */}
            <div className="grid grid-cols-3 gap-[2px]" aria-hidden>
              {Array.from({ length: 6 }, (_, i) => <div key={i} className="w-[3px] h-[3px] rounded-full bg-muted-foreground" />)}
            </div>
          </div>
        )}

        {/* Images */}
        {shownImages.length > 0 && (
          // Poza edycją jedna miniatura 16:9 i „+N” — siatka czterech zdjęć wydłużała kafel.
          // W edycji wszystkie (do 4), bo każde ma przycisk usuwania.
          <div className={cn("grid gap-0.5", isEditing && shownImages.length > 1 && "grid-cols-2")}>
            {shownImages.slice(0, isEditing ? shownImages.length : 1).map(({ ref: img, index }, i) => (
              <div
                key={index}
                className="relative group/img cursor-pointer overflow-hidden rounded-control focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setPreviewImage(img)}
                role={isEditing ? undefined : "button"}
                tabIndex={isEditing ? undefined : tabStop ? 0 : -1}
                aria-label={isEditing ? undefined : `Powiększ obraz ${i + 1} z ${shownImages.length}`}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); setPreviewImage(img); }
                }}
              >
                <NoteImage thumb="md" imageRef={img} alt={`Obraz ${i + 1} z ${shownImages.length}`} className={cn("w-full object-cover transition-transform duration-base group-hover/img:scale-105 motion-reduce:transition-none", isEditing ? "h-24" : "aspect-video")} />
                {!isEditing && shownImages.length > 1 && (
                  <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-control bg-foreground/60 text-background text-2xs font-semibold tabular-nums">
                    +{shownImages.length - 1}
                  </span>
                )}
                {isEditing && (
                  <button
                    onClick={(e) => { e.stopPropagation(); removeImage(index); }}
                    aria-label="Usuń obrazek"
                    className="absolute top-1 right-1 p-1 coarse:p-3 rounded-full bg-foreground/60 text-background opacity-0 coarse:opacity-100 group-hover/img:opacity-100 focus-visible:opacity-100 transition-opacity"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <div
          // Klawiatura (§audyt 8): treść kafla dostaje fokus, a Enter/Spacja wykonuje to samo co klik.
          // Q5.1: w siatce tylko jeden kafel jest punktem `Tab` (`useIsGridNavTabStop`), resztę osiąga się strzałkami.
          tabIndex={isEditing ? undefined : tabStop ? 0 : -1}
          data-grid-tab=""
          // Grupa „notatka”, nie przycisk (axe 4.14, WCAG 2.5.3): nazwa przycisku musiałaby zawierać cały widoczny
          // tekst kafla. W trybie zaznaczania zostaje przycisk z `aria-pressed`.
          role={isEditing ? undefined : selectionMode ? "button" : "group"}
          aria-roledescription={!isEditing && !selectionMode ? "notatka" : undefined}
          aria-keyshortcuts={!isEditing && !selectionMode ? "Enter" : undefined}
          // Krótka nazwa zamiast całej treści kafla: bez niej czytnik czytał przy fokusie wszystko, łącznie z nazwami
          // zagnieżdżonych przycisków (termin, „Gotowe”, linki), a te same nazwy dublowały się w drzewie dostępności.
          aria-label={isEditing ? undefined : cardLabel(note)}
          aria-pressed={!isEditing && selectionMode ? !!selected : undefined}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); e.currentTarget.click(); }
          }}
          className={cn("cursor-pointer rounded-control focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", isEditing && !fullEditor ? "p-4" : "card-body px-3.5 pt-3 pb-2.5 leading-normal", note.largeText ? "text-base" : "text-sm")}
          onClick={(e) => {
            if (longPressed.current) { longPressed.current = false; return; }
            if (swiping || Math.abs(swipeX.get()) > 4) return;
            if (selectionMode && onToggleSelect) { onToggleSelect(note.id, e.shiftKey); return; }

            // Na telefonie kafel ma pół ekranu — edycja w nim ucinała tytuł i układała ikony w kolumnę.
            // Od razu pełny edytor (na `< sm` zajmuje cały ekran); z myszą zostaje edycja w kaflu.
            if (note.readOnly && !isEditing) {
              toast("Notatka jest zablokowana do edycji", { action: { label: "Odblokuj", onClick: () => onUpdate?.(note.id, { readOnly: undefined }) } });
              return;
            }
            if (!isEditing && window.matchMedia("(max-width: 639px)").matches) setFullEditor(true);
            if (!isEditing) { markNoteOpened(note.id); begin(); }
          }}
        >
          {isEditing && !fullEditor ? renderEditor(false) : (
            <NoteCardBody
              note={note}
              isArchived={isArchived}
              reminderActions={reminderActions}
              inboxAge={inboxAge}
              selectable={!!onToggleSelect}
              snippet={snippet}
              searchTerms={searchTerms}
              knownTitles={knownTitles}
              onWikiClick={onWikiClick}
              onUpdate={onUpdate}
              onOpenNote={onOpenNote}
              onUnarchive={onUnarchive}
              handleChecklistToggle={handleChecklistToggle}
              backlinks={backlinks}
              subpage={subpage}
              trashCountdown={trashCountdown}
              showReadingTime={prefs.showReadingTime}
              wordCount={wordCount}
              readMin={readMin}
            />
          )}
        </div>

        {/* Actions — 4 główne, reszta pod „więcej” */}
        {/* Z myszą akcje pokazują się dopiero po najechaniu lub fokusie — treść
            karty jest ważniejsza niż sześć ikon. Na dotyku (brak hovera) zostają
            widoczne, za to z celami 44 px. Klasa CSS, nie `animate` framer-motion:
            styl inline `opacity: 1` nadpisywał wcześniej ukrywanie. */}
        {/* Na dotyku główne akcje są schowane za „⋯” (CSS `.card-primary`), żeby
            kafel nie kończył się rzędem sześciu dużych ikon. */}
        <div className="card-actions flex items-center gap-0.5 px-2 pb-2 flex-wrap" data-open={showColors || showMore || undefined} data-more={showMore || undefined} data-editing={isEditing || undefined}>
          <div className="card-primary contents">
            {/* Dotyk: te akcje są w arkuszu „⋯” — w stopce i tak niewidoczne (CSS), więc bez renderu. */}
            {!isTouch && (
              <PrimaryActions
                note={note}
                isArchived={isArchived}
                inSheet={false}
                pinSparkle={showFx && fx.sparkle}
                onToggleColors={() => setShowColors(!showColors)}
                onAskDeleteConfirm={() => setShowDeleteConfirm(true)}
                onUpdate={onUpdate}
                onTogglePin={onTogglePin}
                onArchive={onArchive}
                onUnarchive={onUnarchive}
                onDelete={onDelete}
              />
            )}
          </div>

          <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleImageUpload} />

          <ActionBtn
            icon={<Ellipsis className="size-4" />}
            onClick={() => (isTouch ? setSheetOpen(true) : setShowMore((v) => !v))}
            title={showMore ? "Mniej opcji" : "Więcej opcji"}
            aria-expanded={isTouch ? sheetOpen : showMore}
            className={cn("ml-auto", showMore && "text-primary-ink bg-primary/10")}
          />
        </div>

        <AnimatePresence initial={false}>
          {showMore && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="px-3 pb-3 overflow-hidden"
            >
              <div className="flex items-center gap-0.5 flex-wrap border-t border-border/40 pt-2">
                {moreActions}
              </div>
            </motion.div>
          )}
        </AnimatePresence>


        {showColors && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="px-4 pb-3">
            <ColorPicker selected={note.color} onSelect={(c: NoteColor) => { onUpdate?.(note.id, { color: c }); setShowColors(false); }} />
          </motion.div>
        )}
      </motion.div>
      </div>

      {sheetMounted && <ActionSheet open={sheetOpen} onOpenChange={setSheetOpen} note={note} isArchived={isArchived} pinSparkle={showFx && fx.sparkle} onAskDeleteConfirm={() => setShowDeleteConfirm(true)} more={moreActions} onUpdate={onUpdate} onTogglePin={onTogglePin} onArchive={onArchive} onUnarchive={onUnarchive} onDelete={onDelete} onSelect={onToggleSelect && !selectionMode ? () => onToggleSelect(note.id, false) : undefined} />}

      {/* Dialogi montowane przy pierwszym otwarciu — 150 kart nie trzyma czterech nieużywanych okien. */}
      {editorMounted && <Dialog open={isEditing && fullEditor} onOpenChange={(open) => { if (!open) handleSave(); }}>
        <DialogContent
          ref={setEditorPanel}
          // Pasek koloru notatki u góry okna (ta sama reguła `--note-ink` co na kaflu).
          data-note-color={note.color}
        data-selected={selected || undefined}
        data-pinned={note.pinned || undefined}
          // Przewinięcie czegokolwiek w oknie (treść, lista, podgląd) — zdarzenie `scroll` nie bąbelkuje.
          onScrollCapture={(e) => setEditorScrolled((e.target as HTMLElement).scrollTop > 0)}
          // Telefon: od krawędzi do krawędzi, bez prześwitu nawigacji; od `sm` okno. `max-sm:max-w-none` i `max-h-none`
          // zdejmują margines 2rem z bazowego `DialogContent` — bez nich spod okna wystawał dolny pasek i „+” (plan wyglądu, U3).
          className="max-sm:[--close-inset:env(safe-area-inset-top)] w-full max-w-(--page-read) max-sm:max-w-none max-sm:max-h-none h-[calc(100dvh-var(--kb-inset,0px))] max-sm:top-0 max-sm:translate-y-0 rounded-none border-0 p-4 pt-[max(1rem,env(safe-area-inset-top))] flex flex-col sm:w-[calc(100vw-2rem)] sm:h-[85vh] sm:rounded-card sm:border sm:p-6"
          // Esc przy otwartych podpowiedziach `[[` chowa listę, nie zamyka edytora.
          onEscapeKeyDown={(e) => { if (slash.isOpen) { e.preventDefault(); slash.dismiss(); } else if (wiki.isOpen) { e.preventDefault(); wiki.dismiss(); } }}
        >
          <DialogTitle className="sr-only">Edycja notatki</DialogTitle>
          {isEditing && fullEditor && renderEditor(true)}
        </DialogContent>
      </Dialog>}

      {previewMounted && <ImagePreviewDialog imageRef={previewImage} onClose={() => setPreviewImage(null)} />}

      {deleteMounted && <DeleteNoteDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm} note={note} onDelete={onDelete} />}

      {drawingMounted && <Suspense fallback={null}><DrawingCanvas open={showDrawing} onOpenChange={setShowDrawing} onSave={addDrawing} /></Suspense>}
    </>
  );
});

/** Nazwa dostępna kafla: tytuł, a bez niego pierwsza niepusta linia treści (do 60 znaków). */
function cardLabel(note: Pick<Note, "title" | "content">): string {
  const title = note.title.trim();
  if (title) return title;
  // Bez przedrostków Markdown: nagłówek, cytat, punkt listy (z polem wyboru), numeracja.
  const line = note.content.split("\n")
    .map((l) => l.trim().replace(/^(#{1,6}\s+|>\s*|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, "").trim())
    .find(Boolean);
  if (!line) return "Notatka bez tytułu";
  return line.length > 60 ? `${line.slice(0, 59)}…` : line;
}
