import { Fragment, Suspense, lazy, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ViewErrorBoundary } from "@/components/ViewErrorBoundary";
import { CardSkeleton } from "@/components/ViewSkeleton";
import type { Folder, Note } from "@/hooks/useNotes";
import type { useNotesContext } from "@/hooks/NotesProvider";
import type { useViewRoute } from "@/hooks/useViewRoute";
import type { TodayCardKey, useTodayCards } from "@/lib/todayCards";
import { dailyKey, findDailyNote } from "@/lib/dailyNote";
import { findPeriodNote, periodKey } from "@/lib/periodNote";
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
}

/** Karty widoku Dziś (Grafik, przypomnienia, Praca, powtórki, przegląd tygodnia). Każda ma własną granicę błędu. */
/** Notatki tego tygodnia i miesiąca, jeśli są (N4 planu rozwoju). Zablokowana prywatna — „w skarbcu” zamiast tytułu. */
function periodNotesNow(notes: Note[]): { label: string; note: Note }[] {
  const out: { label: string; note: Note }[] = [];
  const week = findPeriodNote(notes, periodKey("week"));
  if (week) out.push({ label: "Tydzień", note: week });
  const month = findPeriodNote(notes, periodKey("month"));
  if (month) out.push({ label: "Miesiąc", note: month });
  return out;
}

export function TodayCards({ searching, go, notes, folders, reminderNotes, todayCards, openNote, openDailyNote, addNote, updateNote, togglePin, archiveNote, unarchiveNote, trashNote, restoreFromTrash, handleArchiveSingle, handleMoveToFolderGlow }: TodayCardsProps) {
  const navigate = useNavigate();
  // Każda karta Dziś ma własną granicę: błąd w danych Pracy nie kładzie całego widoku, który jest punktem wejścia.
  // DZ5: kolejność i widoczność ustawia się w Ustawieniach → Wygląd → „Karty na Dziś” (`lib/todayCards.ts`).
  const cards: Record<TodayCardKey, () => ReactNode> = {
    shift: () => (
      <div>
        <ViewErrorBoundary name="Grafik">
          <Suspense fallback={<CardSkeleton variant="hero" />}>
            <TodayShiftCard onOpenShifts={() => go("shifts")} onDailyNote={openDailyNote} dailyNote={findDailyNote(notes, dailyKey()) ?? null}
              reminderNotes={reminderNotes} periodNotes={periodNotesNow(notes)} onOpenNote={openNote} onOpenTomorrow={() => navigate(`/kalendarz?dzien=${localDayKey(((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1))(new Date()))}`)} />
          </Suspense>
        </ViewErrorBoundary>
      </div>
    ),
    // Dziś 2.4: osobna granica, żeby błąd osi nie zabierał karty zmiany.
    timeline: () => (
      <ViewErrorBoundary name="Oś dnia">
        <Suspense fallback={null}><TodayTimeline notes={reminderNotes} onOpen={openNote} /></Suspense>
      </ViewErrorBoundary>
    ),
    due: () => (
      <ViewErrorBoundary name="Przypomnienia">
        <Suspense fallback={<CardSkeleton />}>
          <TodayDueList notes={reminderNotes} onOpen={openNote} onOpenReminders={() => go("reminders")} onUpdate={updateNote} />
        </Suspense>
      </ViewErrorBoundary>
    ),
    // Dziś 4.2: odhaczanie list na dziś bez otwierania notatki.
    lists: () => (
      <ViewErrorBoundary name="Listy na dziś">
        <Suspense fallback={null}><TodayListsCard notes={notes} onOpen={openNote} onUpdate={updateNote} /></Suspense>
      </ViewErrorBoundary>
    ),
    workDue: () => (
      <ViewErrorBoundary name="Praca">
        <Suspense fallback={null}><StudyDueRows onOpenStudy={(siteId) => go("study", siteId ? { site: siteId } : {})} /></Suspense>
      </ViewErrorBoundary>
    ),
    site: () => (
      <ViewErrorBoundary name="Budowa"><Suspense fallback={null}><TodaySiteCard /></Suspense></ViewErrorBoundary>
    ),
    invoiceDue: () => (
      <ViewErrorBoundary name="Do wystawienia"><Suspense fallback={null}><TodayInvoiceDue /></Suspense></ViewErrorBoundary>
    ),
    receivables: () => (
      <ViewErrorBoundary name="Należności"><Suspense fallback={null}><TodayReceivables /></Suspense></ViewErrorBoundary>
    ),
    study: () => (
      <ViewErrorBoundary name="Powtórki">
        <Suspense fallback={<CardSkeleton />}><TodayStudyCard onPractice={() => navigate("/praca?powtorka=1")} /></Suspense>
      </ViewErrorBoundary>
    ),
    brainTraining: () => (
      <ViewErrorBoundary name="Trening mózgu">
        <Suspense fallback={null}>
          <BrainTrainingCard
            onRemind={(at, title) => addNote(title, "", "default", [], at)}
            // Dziś 1.4: ta sama pora i tytuł już mają przypomnienie — bez drugiej notatki.
            hasReminder={(at, title) => reminderNotes.some((n) => !n.trashed && n.reminder === at && n.title === title)}
          />
        </Suspense>
      </ViewErrorBoundary>
    ),
    weeklyReview: () => (
      <ViewErrorBoundary name="Przegląd tygodnia">
        <Suspense fallback={<CardSkeleton />}>
          <WeeklyReviewCard
            notes={notes} folders={folders} onOpen={openNote} onTogglePin={togglePin}
            onArchive={handleArchiveSingle} onMoveToFolder={handleMoveToFolderGlow}
            archiveNote={archiveNote} unarchiveNote={unarchiveNote} trashNote={trashNote} restoreFromTrash={restoreFromTrash}
          />
        </Suspense>
      </ViewErrorBoundary>
    ),
  };
  return (
    // Jedna kolumna: od `xl` to lewa kolumna Dziś (Faza 7 planu wyglądu, `Index`), prawą zajmują Skrzynka i notatki.
    // `today-stagger` (Dziś 3.5): karty wchodzą kolejno przy wejściu w widok (motion.css).
    <div className="today-stagger grid min-w-0 gap-4">
      {!searching && <Suspense fallback={null}><div className="empty:hidden"><TodayHint /></div></Suspense>}
      {!searching && todayCards.order.filter((key) => todayCards[key]).map((key) => <Fragment key={key}>{cards[key]()}</Fragment>)}
    </div>
  );
}

/** Skrzynka, Ćwiczenia i Długi na Dziś — w `Index` na górze prawej kolumny (od `xl`), pod kartami dnia na węższym ekranie. */
export function TodayPersonalCard({ inboxCount, go }: { inboxCount: number; go: ReturnType<typeof useViewRoute>["go"] }) {
  return (
    <ViewErrorBoundary name="Skrzynka i Ćwiczenia">
      <Suspense fallback={null}>
        <TodayPersonalRows inboxCount={inboxCount} onOpenInbox={() => go("inbox")} onOpenCwiczenia={() => go("cwiczenia")} onOpenDebts={() => go("debts")} />
      </Suspense>
    </ViewErrorBoundary>
  );
}
