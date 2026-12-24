import { Suspense, lazy } from "react";
import { StatusPanel } from "@/components/StatusPanel";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ReminderListGroups } from "@/components/reminders/ReminderListGroups";
import { DoneHistory } from "@/components/reminders/DoneHistory";
import { ReminderFilterMenu } from "@/components/reminders/ReminderFilterMenu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isFiltering, NO_REMINDER_FILTER, type ReminderFilter } from "@/lib/reminderFilter";
import { NoteGroupSection } from "@/components/NoteGroupSection";
import { PageActions } from "@/components/PageActions";
import { StudyDueRows } from "@/components/review/TodayCards";
import { setRemindersLayout, effectiveRemindersLayout } from "@/lib/remindersLayout";
import type { AgendaGroup } from "@/lib/reminderAgenda";
import type { AttachReminder, CreateReminder } from "@/lib/reminderWriters";
import type { Note } from "@/hooks/useNotes";
import type { useViewRoute } from "@/hooks/useViewRoute";
import type { useNotesContext } from "@/hooks/NotesProvider";
import type { ReactNode } from "react";

type NotesApi = ReturnType<typeof useNotesContext>;

// Leniwe części widoku Terminy — ładują się dopiero tutaj.
const NewReminderButton = lazy(() => import("@/components/reminders/NewReminderButton"));
const SeriesForecastSection = lazy(() => import("@/components/calendar/SeriesForecastSection"));

interface RemindersViewProps {
  go: ReturnType<typeof useViewRoute>["go"];
  /** Filtr (T3); grupy i archiwum przychodzą już przefiltrowane. */
  filter: ReminderFilter;
  onFilter: (f: ReminderFilter) => void;
  /** `reminderNotes` po filtrze — dla prognozy serii. */
  shownNotes: Note[];
  reminderNotes: Note[];
  reminderGroups: AgendaGroup[];
  archivedRows: Note[];
  remindersLayout: ReturnType<typeof effectiveRemindersLayout>;
  openNote: (id: string) => void;
  updateNote: NotesApi["updateNote"];
  createReminderNote: CreateReminder;
  attachReminder: AttachReminder;
  /** Siatka kafli notatek z obsługą klawiatury — ta sama, co w widokach notatek. */
  renderGrid: (gridNotes: Note[], navOrder: number) => ReactNode;
}

/** Widok Terminy: nowy termin, układ (kafle / lista), grupy według terminu i prognoza serii. */
export function RemindersView({ go, filter, onFilter, shownNotes, reminderNotes, reminderGroups, archivedRows, remindersLayout, openNote, updateNote, createReminderNote, attachReminder, renderGrid }: RemindersViewProps) {
  const filtered = isFiltering(filter);
  // Bez żadnego terminu nie ma czego filtrować ani układać: na telefonie pasek narzędzi ustępuje pustemu ekranowi (2.5).
  const nothingYet = !filtered && !reminderNotes.some((n) => n.reminder !== null);
  return (
    <>
          {/* Terminy z Pracy nie mają etykiet ani serii, więc przy filtrze ich nie ma. Historia „Zrobione” też jest tylko w pełnym widoku. */}
          {!filtered && (
            <Suspense fallback={null}>
              <StudyDueRows onOpenStudy={(siteId) => go("study", siteId ? { site: siteId } : {})} />
            </Suspense>
          )}
          {(
            <div className={cn("flex flex-wrap items-center justify-end gap-2", nothingYet && "max-sm:hidden")}>
              {/* „Nowy termin” stoi w główce (nowy plan 1.1); tu zostaje pasek narzędzi z układem. */}
              <PageActions>
                <Suspense fallback={null}>
                  <NewReminderButton notes={reminderNotes} onCreateNote={createReminderNote} onAttachReminder={attachReminder} />
                </Suspense>
              </PageActions>
              <ReminderFilterMenu notes={reminderNotes} value={filter} onChange={onFilter} />
              {/* Tryb widoku = przełącznik segmentowy (nowy plan 2.2, zasada 4). */}
              <ToggleGroup aria-label="Układ Terminów" value={remindersLayout} onValueChange={(v) => setRemindersLayout(v as "tiles" | "list")}>
                <ToggleGroupItem value="tiles" className="px-3">Kafle</ToggleGroupItem>
                <ToggleGroupItem value="list" className="px-3">Lista</ToggleGroupItem>
              </ToggleGroup>
            </div>
          )}
          {filtered && reminderGroups.length === 0 && archivedRows.length === 0 && (
            <div role="status">
              <StatusPanel
                size="inline"
                tone="no-results"
                title="Żaden termin nie pasuje do filtra."
                actions={<Button variant="outline" size="sm" className="coarse:h-11" onClick={() => onFilter(NO_REMINDER_FILTER)}>Pokaż wszystkie</Button>}
              />
            </div>
          )}
          {remindersLayout === "list" && (
            <>
              {/* Pusta lista dokładała odstęp nad pustym ekranem. */}
              {reminderGroups.length > 0 && <ReminderListGroups groups={reminderGroups} onOpen={openNote} onUpdate={updateNote} />}
              {archivedRows.length > 0 && <ReminderListGroups groups={[{ key: "archive", label: "W archiwum", notes: archivedRows }]} onOpen={openNote} onUpdate={updateNote} />}
            </>
          )}
          {remindersLayout === "tiles" && reminderGroups.map((group, i) => (
            <NoteGroupSection key={group.key} groupKey={`reminders-${group.key}`} label={group.label} count={group.notes.length} tone={group.key === "overdue" || group.key === "missed" ? "alert" : "default"}>
              {renderGrid(group.notes, i)}
            </NoteGroupSection>
          ))}
          {remindersLayout === "tiles" && archivedRows.length > 0 && (
            <NoteGroupSection groupKey="reminders-archive" label="W archiwum" count={archivedRows.length}>
              {renderGrid(archivedRows, reminderGroups.length)}
            </NoteGroupSection>
          )}
          {(
            <Suspense fallback={null}>
              <SeriesForecastSection notes={shownNotes} />
            </Suspense>
          )}
          {!filtered && <DoneHistory notes={reminderNotes} onOpen={openNote} />}

    </>
  );
}
