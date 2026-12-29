import { Fragment, Suspense, lazy, type ReactNode } from "react";
import { lazyPart } from "@/lib/lazyOptional";
import { useNavigate } from "react-router-dom";
import { ViewErrorBoundary } from "@/components/ViewErrorBoundary";
import { CardSkeleton } from "@/components/ViewSkeleton";
import { loadTodayCard } from "@/lib/todayCardModules";
import type { Folder, Note } from "@/hooks/useNotes";
import type { useNotesContext } from "@/hooks/NotesProvider";
import type { useViewRoute } from "@/hooks/useViewRoute";
import type { TodayCardKey, useTodayCards } from "@/lib/todayCards";
import { dailyKey, findDailyNote } from "@/lib/dailyNote";
import { findPeriodNote, periodKey } from "@/lib/periodNote";
import { localDayKey } from "@/lib/dayDone";

type NotesApi = ReturnType<typeof useNotesContext>;

// Leniwe karty widoku Dziś: osobne paczki, pobierane razem (`todayCardModules.ts`).
const TodayShiftCard = lazy(() => loadTodayCard("shift").then((m) => ({ default: m.TodayShiftCard })));
const TodayTimeline = lazy(() => loadTodayCard("timeline").then((m) => ({ default: m.TodayTimeline })));
const TodayDueList = lazy(() => loadTodayCard("due").then((m) => ({ default: m.TodayDueList })));
const TodayListsCard = lazy(() => loadTodayCard("lists").then((m) => ({ default: m.TodayListsCard })));
const TodayHint = lazy(() => loadTodayCard("hint").then((m) => ({ default: m.TodayHint })));
const TodaySiteCard = lazy(() => loadTodayCard("site").then((m) => ({ default: m.TodaySiteCard })));
const TodayInvoiceDue = lazy(() => loadTodayCard("invoiceDue").then((m) => ({ default: m.TodayInvoiceDue })));
const TodayReceivables = lazy(() => loadTodayCard("receivables").then((m) => ({ default: m.TodayReceivables })));
const TodayStudyCard = lazy(() => loadTodayCard("study").then((m) => ({ default: m.TodayStudyCard })));
const BrainTrainingCard = lazy(() => loadTodayCard("brainTraining").then((m) => ({ default: m.BrainTrainingCard })));
const TodayPersonalRows = lazy(() => loadTodayCard("personal").then((m) => ({ default: m.TodayPersonalRows })));
const WeeklyReviewCard = lazy(() => loadTodayCard("weeklyReview").then((m) => ({ default: m.WeeklyReviewCard })));
// Także w Terminach, więc tam nie czeka na resztę kart.
export const StudyDueRows = lazyPart(() => import("@/components/review/StudyDueRows"));

interface TodayCardsProps {
  /** Prawa kolumna jest obok (od `xl`) — „Przegląd tygodnia” stoi tam, nie tutaj. */
  hasSide: boolean;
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

type WeeklyCardProps = Pick<TodayCardsProps, "notes" | "folders" | "openNote" | "togglePin" | "archiveNote" | "unarchiveNote" | "trashNote" | "restoreFromTrash" | "handleArchiveSingle" | "handleMoveToFolderGlow">;

/** U4.3: od `xl` stoi w prawej kolumnie Dziś (`Index`), bo lewa miała dwa ekrany, a prawa była pusta; węziej w kolejności kart. */
export function TodayWeeklyCard({ notes, folders, openNote, togglePin, archiveNote, unarchiveNote, trashNote, restoreFromTrash, handleArchiveSingle, handleMoveToFolderGlow }: WeeklyCardProps) {
  return (
    <ViewErrorBoundary name="Przegląd tygodnia">
      <Suspense fallback={null}>
        <WeeklyReviewCard
          notes={notes} folders={folders} onOpen={openNote} onTogglePin={togglePin}
          onArchive={handleArchiveSingle} onMoveToFolder={handleMoveToFolderGlow}
          archiveNote={archiveNote} unarchiveNote={unarchiveNote} trashNote={trashNote} restoreFromTrash={restoreFromTrash}
        />
      </Suspense>
    </ViewErrorBoundary>
  );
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

export function TodayCards({ hasSide, searching, go, notes, folders, reminderNotes, todayCards, openNote, openDailyNote, addNote, updateNote, togglePin, archiveNote, unarchiveNote, trashNote, restoreFromTrash, handleArchiveSingle, handleMoveToFolderGlow }: TodayCardsProps) {
  const navigate = useNavigate();
  // Każda karta Dziś ma własną granicę: błąd w danych Pracy nie kładzie całego widoku, który jest punktem wejścia.
  // DZ5: kolejność i widoczność ustawia się w Ustawieniach → Wygląd → „Karty na Dziś” (`lib/todayCards.ts`).
  const cards: Record<TodayCardKey, () => ReactNode> = {
    shift: () => (
      <div>
        <ViewErrorBoundary name="Grafik">
          <TodayShiftCard onOpenShifts={() => go("shifts")} onDailyNote={openDailyNote} dailyNote={findDailyNote(notes, dailyKey()) ?? null}
            reminderNotes={reminderNotes} periodNotes={periodNotesNow(notes)} onOpenNote={openNote} onOpenWeek={() => go("week")} onOpenTomorrow={() => navigate(`/kalendarz?dzien=${localDayKey(((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1))(new Date()))}`)} />
        </ViewErrorBoundary>
      </div>
    ),
    // Dziś 2.4: osobna granica, żeby błąd osi nie zabierał karty zmiany.
    timeline: () => (
      <ViewErrorBoundary name="Oś dnia">
        <TodayTimeline notes={reminderNotes} onOpen={openNote} />
      </ViewErrorBoundary>
    ),
    due: () => (
      <ViewErrorBoundary name="Przypomnienia">
        <TodayDueList notes={reminderNotes} onOpen={openNote} onOpenReminders={() => go("reminders")} onUpdate={updateNote} />
      </ViewErrorBoundary>
    ),
    // Dziś 4.2: odhaczanie list na dziś bez otwierania notatki.
    lists: () => (
      <ViewErrorBoundary name="Listy na dziś">
        <TodayListsCard notes={notes} onOpen={openNote} onUpdate={updateNote} />
      </ViewErrorBoundary>
    ),
    workDue: () => (
      <ViewErrorBoundary name="Praca">
        <StudyDueRows onOpenStudy={(siteId) => go("study", siteId ? { site: siteId } : {})} />
      </ViewErrorBoundary>
    ),
    site: () => (
      <ViewErrorBoundary name="Budowa"><TodaySiteCard /></ViewErrorBoundary>
    ),
    invoiceDue: () => (
      <ViewErrorBoundary name="Do wystawienia"><TodayInvoiceDue /></ViewErrorBoundary>
    ),
    receivables: () => (
      <ViewErrorBoundary name="Należności"><TodayReceivables /></ViewErrorBoundary>
    ),
    study: () => (
      <ViewErrorBoundary name="Powtórki">
        <TodayStudyCard onPractice={() => navigate("/praca?powtorka=1")} />
      </ViewErrorBoundary>
    ),
    brainTraining: () => (
      <ViewErrorBoundary name="Trening mózgu">
        <BrainTrainingCard
          onRemind={(at, title) => addNote(title, "", "default", [], at)}
          // Dziś 1.4: ta sama pora i tytuł już mają przypomnienie — bez drugiej notatki.
          hasReminder={(at, title) => reminderNotes.some((n) => !n.trashed && n.reminder === at && n.title === title)}
        />
      </ViewErrorBoundary>
    ),
    weeklyReview: () => (
      <TodayWeeklyCard {...{ notes, folders, openNote, togglePin, archiveNote, unarchiveNote, trashNote, restoreFromTrash, handleArchiveSingle, handleMoveToFolderGlow }} />
    ),
  };
  return (
    // Jedna kolumna: od `xl` to lewa kolumna Dziś (Faza 7 planu wyglądu, `Index`), prawą zajmują Skrzynka i notatki.
    // `today-stagger` (Dziś 3.5): karty wchodzą kolejno przy wejściu w widok (motion.css).
    <div className="today-stagger grid min-w-0 gap-4">
      {!searching && (
        // Jedna granica dla wszystkich kart, bo pobierają się razem. Wysokość ekranu trzyma notatki pod kartami poza
        // widokiem — bez niej było je widać przez chwilę, a potem karty spychały je w dół (CLS).
        <Suspense fallback={<div className="grid min-h-dvh content-start gap-4"><CardSkeleton variant="hero" /><CardSkeleton /></div>}>
          <div className="empty:hidden"><TodayHint /></div>
          {todayCards.order.filter((key) => todayCards[key] && !(hasSide && key === "weeklyReview")).map((key) => <Fragment key={key}>{cards[key]()}</Fragment>)}
        </Suspense>
      )}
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
