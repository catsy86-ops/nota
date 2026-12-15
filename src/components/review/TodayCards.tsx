import { Suspense, lazy } from "react";
import { useNavigate } from "react-router-dom";
import { ViewErrorBoundary } from "@/components/ViewErrorBoundary";
import { CardSkeleton } from "@/components/ViewSkeleton";
import type { Folder, Note } from "@/hooks/useNotes";
import type { useNotesContext } from "@/hooks/NotesProvider";
import type { useViewRoute } from "@/hooks/useViewRoute";
import type { useTodayCards } from "@/lib/todayCards";
import { dailyKey, findDailyNote } from "@/lib/dailyNote";
import { localDayKey } from "@/lib/dayDone";

type NotesApi = ReturnType<typeof useNotesContext>;

// Leniwe karty widoku Dziś — każda ładuje się osobno.
const TodayShiftCard = lazy(() => import("@/components/review/TodayShiftCard").then((m) => ({ default: m.TodayShiftCard })));
const TodayTimeline = lazy(() => import("@/components/review/TodayTimeline").then((m) => ({ default: m.TodayTimeline })));
const TodayDueList = lazy(() => import("@/components/review/TodayDueList").then((m) => ({ default: m.TodayDueList })));
const TodayListsCard = lazy(() => import("@/components/review/TodayListsCard").then((m) => ({ default: m.TodayListsCard })));
export const StudyDueRows = lazy(() => import("@/components/review/StudyDueRows"));
const TodayHint = lazy(() => import("@/components/guide/TodayHint").then((m) => ({ default: m.TodayHint })));
const TodaySiteCard = lazy(() => import("@/components/review/TodaySiteCard").then((m) => ({ default: m.TodaySiteCard })));
const TodayInvoiceDue = lazy(() => import("@/components/review/TodayInvoiceDue").then((m) => ({ default: m.TodayInvoiceDue })));
const TodayReceivables = lazy(() => import("@/components/review/TodayReceivables").then((m) => ({ default: m.TodayReceivables })));
const TodayStudyCard = lazy(() => import("@/components/review/TodayStudyCard").then((m) => ({ default: m.TodayStudyCard })));
const BrainTrainingCard = lazy(() => import("@/components/review/BrainTrainingCard").then((m) => ({ default: m.BrainTrainingCard })));
const TodayPersonalRows = lazy(() => import("@/components/review/TodayPersonalRows").then((m) => ({ default: m.TodayPersonalRows })));
const WeeklyReviewCard = lazy(() => import("@/components/review/WeeklyReviewCard").then((m) => ({ default: m.WeeklyReviewCard })));

interface TodayCardsProps {
  /** Wyszukiwanie w toku — karty Dziś chowają się, jak dotąd. */
  searching: boolean;
  go: ReturnType<typeof useViewRoute>["go"];
  notes: Note[];
  folders: Folder[];
  reminderNotes: Note[];
  todayCards: ReturnType<typeof useTodayCards>;
  openNote: (id: string) => void;
  openDailyNote: () => void;
  addNote: NotesApi["addNote"];
  updateNote: NotesApi["updateNote"];
  togglePin: NotesApi["togglePin"];
  archiveNote: NotesApi["archiveNote"];
  unarchiveNote: NotesApi["unarchiveNote"];
  trashNote: NotesApi["trashNote"];
  restoreFromTrash: NotesApi["restoreFromTrash"];
  handleArchiveSingle: (id: string) => void;
  handleMoveToFolderGlow: (id: string, folderId: string | null) => void;
  /** Dziś 4.4: notatki w Skrzynce (licznik z `Index`). */
  inboxCount: number;
}

/** Karty widoku Dziś (Grafik, przypomnienia, Praca, powtórki, przegląd tygodnia). Każda ma własną granicę błędu. */
export function TodayCards({ searching, go, notes, folders, reminderNotes, todayCards, openNote, openDailyNote, addNote, updateNote, togglePin, archiveNote, unarchiveNote, trashNote, restoreFromTrash, handleArchiveSingle, handleMoveToFolderGlow, inboxCount }: TodayCardsProps) {
  const navigate = useNavigate();
  return (
    // Od `lg` dwie kolumny (nowyplan.md, Etap 3.2): przy pustym dniu cały Dziś mieści się na 1440 px.
    // `today-stagger` (Dziś 3.5): karty wchodzą kolejno przy wejściu w widok (motion.css).
    <div className="today-stagger grid gap-4 lg:grid-cols-2 lg:items-start">
          {/* Każda karta Dziś ma własną granicę: błąd w danych Pracy nie kładzie całego widoku, który jest punktem wejścia. */}
          {!searching && <Suspense fallback={null}><div className="empty:hidden lg:col-span-2"><TodayHint /></div></Suspense>}
          {!searching && (
            <div className="lg:col-span-2">
              <ViewErrorBoundary name="Grafik">
                <Suspense fallback={<CardSkeleton variant="hero" />}>
                  <TodayShiftCard onOpenShifts={() => go("shifts")} onDailyNote={openDailyNote} dailyNote={findDailyNote(notes, dailyKey()) ?? null}
                    reminderNotes={reminderNotes} onOpenTomorrow={() => navigate(`/kalendarz?dzien=${localDayKey(((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1))(new Date()))}`)} />
                </Suspense>
              </ViewErrorBoundary>
            </div>
          )}

          {/* Dziś 2.4: oś dnia pod kartą zmiany — osobna granica, żeby błąd osi nie zabierał karty zmiany. */}
          {!searching && (
            <ViewErrorBoundary name="Oś dnia">
              <Suspense fallback={null}>
                <TodayTimeline notes={reminderNotes} onOpen={openNote} />
              </Suspense>
            </ViewErrorBoundary>
          )}

          {!searching && (
            <ViewErrorBoundary name="Przypomnienia">
              <Suspense fallback={<CardSkeleton />}>
                <TodayDueList notes={reminderNotes} onOpen={openNote} onOpenReminders={() => go("reminders")} onUpdate={updateNote} />
              </Suspense>
            </ViewErrorBoundary>
          )}

          {/* Dziś 4.2: odhaczanie list na dziś bez otwierania notatki. */}
          {!searching && (
            <ViewErrorBoundary name="Listy na dziś">
              <Suspense fallback={null}>
                <TodayListsCard notes={notes} onOpen={openNote} onUpdate={updateNote} />
              </Suspense>
            </ViewErrorBoundary>
          )}

          {!searching && (
            <ViewErrorBoundary name="Praca">
              <Suspense fallback={null}>
                <StudyDueRows onOpenStudy={(siteId) => go("study", siteId ? { site: siteId } : {})} />
                <TodaySiteCard />
                <TodayInvoiceDue />
                <TodayReceivables />
              </Suspense>
            </ViewErrorBoundary>
          )}

          {!searching && (
            <ViewErrorBoundary name="Powtórki">
              <Suspense fallback={<CardSkeleton />}>
                <TodayStudyCard onPractice={() => navigate("/praca?powtorka=1")} />
              </Suspense>
              <Suspense fallback={null}>
                {todayCards.brainTraining && <BrainTrainingCard
                  onRemind={(at, title) => addNote(title, "", "default", [], at)}
                  // Dziś 1.4: ta sama pora i tytuł już mają przypomnienie — bez drugiej notatki.
                  hasReminder={(at, title) => reminderNotes.some((n) => !n.trashed && n.reminder === at && n.title === title)}
                />}
              </Suspense>
            </ViewErrorBoundary>
          )}

          {!searching && (
            <ViewErrorBoundary name="Skrzynka i Ćwiczenia">
              <Suspense fallback={null}>
                <TodayPersonalRows inboxCount={inboxCount} onOpenInbox={() => go("inbox")} onOpenCwiczenia={() => go("cwiczenia")} onOpenDebts={() => go("debts")} />
              </Suspense>
            </ViewErrorBoundary>
          )}

          {!searching && (
            <ViewErrorBoundary name="Przegląd tygodnia">
              <Suspense fallback={<CardSkeleton />}>
                {todayCards.weeklyReview && <WeeklyReviewCard
                  notes={notes} folders={folders} onOpen={openNote} onTogglePin={togglePin}
                  onArchive={handleArchiveSingle} onMoveToFolder={handleMoveToFolderGlow}
                  archiveNote={archiveNote} unarchiveNote={unarchiveNote} trashNote={trashNote} restoreFromTrash={restoreFromTrash}
                />}
              </Suspense>
            </ViewErrorBoundary>
          )}

    </div>
  );
}
