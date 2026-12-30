import { Suspense, lazy, useState } from "react";
import { StatusPanel } from "@/components/StatusPanel";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ReminderDetail } from "@/components/reminders/ReminderDetail";
import { ReminderListGroups } from "@/components/reminders/ReminderListGroups";
import { DoneHistory } from "@/components/reminders/DoneHistory";
import { ReminderFilterMenu } from "@/components/reminders/ReminderFilterMenu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isFiltering, NO_REMINDER_FILTER, type ReminderFilter } from "@/lib/reminderFilter";
import { NoteGroupSection } from "@/components/NoteGroupSection";
import { PageActions } from "@/components/PageActions";
import { StudyDueRows } from "@/components/review/studyDueRowsPart";
import { setRemindersLayout, effectiveRemindersLayout } from "@/lib/remindersLayout";
import type { AgendaGroup } from "@/lib/reminderAgenda";
import type { AttachReminder, CreateReminder } from "@/lib/reminderWriters";
import { reminderFields } from "@/lib/reminderActions";
import { toastWithUndo } from "@/lib/undoToast";
import { useMediaQuery } from "@/hooks/useMediaQuery";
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
  /** Przypięcie zastępuje dotychczasowy termin notatki, więc ma „Cofnij” jak w Kalendarzu. */
  const attachWithUndo: AttachReminder = (id, ...rest) => {
    const target = reminderNotes.find((n) => n.id === id);
    const before = target && reminderFields(target);
    attachReminder(id, ...rest);
    toastWithUndo("Zapisano termin", () => { if (before) updateNote(id, before); }, { icon: "🔔", rows: [id] });
  };
  // Bez żadnego terminu nie ma czego filtrować ani układać: na telefonie pasek narzędzi ustępuje pustemu ekranowi (2.5).
  const nothingYet = !filtered && !reminderNotes.some((n) => n.reminder !== null);
  // 2.6: na szerokim ekranie obok listy stoją szczegóły — wybranego terminu, a bez wyboru (albo po „Gotowe”) pierwszego.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const wide = useMediaQuery("(min-width: 1280px)");
  const rows = [
    ...reminderGroups.flatMap((g) => g.notes.map((note) => ({ note, group: g.label, alert: g.key === "overdue" || g.key === "missed" }))),
    ...archivedRows.map((note) => ({ note, group: "W archiwum", alert: false })),
  ];
  const detail = wide && remindersLayout === "list" ? rows.find((r) => r.note.id === selectedId) ?? rows[0] : undefined;
  const selection = detail && { onSelect: setSelectedId, selectedId: detail.note.id };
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
                  <NewReminderButton notes={reminderNotes} onCreateNote={createReminderNote} onAttachReminder={attachWithUndo} />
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
          {/* Bez panelu oba opakowania znikają z układu (`contents`), a zmiana szerokości okna niczego nie montuje od nowa. */}
          <div className={detail ? "grid grid-cols-[minmax(0,1fr)_20rem] items-start gap-6 min-[1400px]:grid-cols-[minmax(0,1fr)_24rem] min-[1400px]:gap-8" : "contents"}>
          <div className={detail ? "flex min-w-0 flex-col gap-stack" : "contents"}>
          {remindersLayout === "list" && (
            <>
              {/* Pusta lista dokładała odstęp nad pustym ekranem. */}
              {reminderGroups.length > 0 && <ReminderListGroups groups={reminderGroups} onOpen={openNote} onUpdate={updateNote} {...selection} />}
              {archivedRows.length > 0 && <ReminderListGroups groups={[{ key: "archive", label: "W archiwum", notes: archivedRows }]} onOpen={openNote} onUpdate={updateNote} {...selection} />}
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
          </div>
          {detail && (
            <aside aria-label="Szczegóły terminu" className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto overscroll-contain pb-2">
              <ReminderDetail key={detail.note.id} {...detail} onOpen={openNote} onUpdate={updateNote} />
            </aside>
          )}
          </div>
    </>
  );
}
