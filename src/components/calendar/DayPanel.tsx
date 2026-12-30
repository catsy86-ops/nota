import { clockRange } from "@/lib/reminderDuration";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ReminderQuickActions } from "@/components/ReminderQuickActions";
import type { Note } from "@/hooks/useNotes";
import { format, isSameDay } from "date-fns";
import { clockOf } from "@/lib/dayTimeline";
import { pl } from "date-fns/locale";
import { useState } from "react";
import { CalendarPlus, Plus, Pencil, ArrowRight, Download, Clock, Copy, List, HardHat, SkipForward, StickyNote } from "lucide-react";
import { studySummary, type StudyDayMarks } from "@/lib/study/calendarMarks";
import { ReminderChip } from "./ReminderChip";
import { DayTimeline } from "./DayTimeline";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { dayKey, type Occurrence } from "@/lib/reminderOccurrences";
import { REPEAT_KIND_LABELS } from "@/lib/reminderRepeat";
import { shiftInk, shiftLabel, shiftTextOnCard, type DayShiftType, type ShiftType, isWorkType } from "@/lib/shifts";
import { DZIEN } from "@/lib/storage/names";

/**
 * Terminy wybranego dnia — tu mieszczą się pełne tytuły, których komórka siatki
 * nie pomieści. Dwa widoki: lista (domyślna) i oś godzin (`DayTimeline`). Oś rysuje
 * zmianę z Grafiku jako blok, bo ma godziny, a przypomnienia jako punkty w swojej godzinie.
 *
 * Wszystkie akcje (dodaj, edytuj) siedzą tutaj, a nie w komórkach siatki:
 * siatka zostaje jednym przystankiem tabulatora z nawigacją strzałkami,
 * a przyciski w komórkach rozbiłyby ten model obsługi klawiaturą.
 */

interface DayPanelProps {
  day: Date;
  /** Nazwa święta (warstwa „Święta”) — na telefonie komórka pokazuje tylko kropkę, więc nazwa jest tu. */
  holiday?: string;
  occurrences: Occurrence[];
  titleOf: (noteId: string) => string;
  /** Zmiana z Grafiku w tym dniu — pokazana nad terminami, żeby „co mam tego dnia” było w jednym miejscu. */
  shift?: DayShiftType;
  /** Notatka dnia z Grafiku (często adres budowy); pusta = wiersza nie ma. */
  shiftNote?: string;
  /** Zmiana z poprzedniego dnia — do osi godzin (nocka po północy). */
  prevShift?: ShiftType;
  /** Wizyty i dostawy z Pracy tego dnia — w komórce są tylko liczniki, tu pełna informacja (1d planu). */
  study?: StudyDayMarks;
  /** `time` — godzina „15:00” ze stuknięcia w oś (K1). */
  onAdd: (time?: string) => void;
  onEdit: (occurrence: Occurrence) => void;
  /** Shift+←/→ na terminie — klawiaturowy odpowiednik przeciągania (WCAG 2.5.7). */
  onMoveByDays: (occurrence: Occurrence, days: number) => void;
  /** Pobiera `.ics` z tym terminem — kalendarz systemowy przypomni przy zamkniętej aplikacji. */
  onExport: (occurrence: Occurrence) => void;
  /** Otwiera notatkę tego terminu (K2.1). Brak = przycisku nie ma. */
  onOpenNote?: (noteId: string) => void;
  /** Pomija wystąpienie serii bez otwierania dialogu. Brak = przycisku nie ma. */
  onSkip?: (occurrence: Occurrence) => void;
  /** Notatka wystąpienia — potrzebna do „Gotowe / Jutro / +1 h” przy aktualnym terminie. Brak = bez akcji. */
  noteOf?: (noteId: string) => Note | undefined;
  onUpdateNote?: (id: string, patch: Partial<Note>) => void;
  /** Klik w prognozę serii — prowadzi do najbliższego, zapisanego terminu. */
  onOpenSeriesSource: (occurrence: Occurrence) => void;
  /** Otwiera okno dnia z Grafiku (rodzaj zmiany i godziny wpisane ręcznie). Brak = tylko podgląd. */
  onEditShift?: () => void;
  /** Wpisuje zmianę z poprzedniego dnia; podane tylko, gdy dzień jest pusty, a poprzedni ma zmianę. */
  onCopyPrevShift?: () => void;
}

type DayView = "list" | "axis";

const DAY_VIEW_KEY = DZIEN.calendarDayView;

/** Wybór listy/osi zapamiętany w tej przeglądarce (2c planu). Błąd dostępu = domyślna lista. */
function readDayView(): DayView {
  try {
    return localStorage.getItem(DAY_VIEW_KEY) === "axis" ? "axis" : "list";
  } catch {
    return "list";
  }
}

function writeDayView(view: DayView) {
  try { localStorage.setItem(DAY_VIEW_KEY, view); } catch { /* bez zapisu zostaje wybór na czas sesji */ }
}

export function DayPanel({ day, holiday, occurrences, titleOf, shift, shiftNote, prevShift, study, onAdd, onEdit, onMoveByDays, onExport, onOpenNote, onSkip, onOpenSeriesSource, onEditShift, onCopyPrevShift, noteOf, onUpdateNote }: DayPanelProps) {
  const [view, setViewState] = useState<DayView>(readDayView);
  function setView(next: DayView) {
    setViewState(next);
    writeDayView(next);
  }
  const emptyHint = (
    <p className="text-sm text-muted-foreground flex items-center gap-2">
      <CalendarPlus className="size-4 shrink-0 text-faint" />
      Brak terminów tego dnia.
    </p>
  );
  return (
    <section aria-label="Terminy wybranego dnia" className={cn(cardVariant(), "p-4")}>
      <div className="flex items-center gap-2 mb-3">
        <div className="min-w-0">
          <h3 className="font-display font-semibold text-sm first-letter:uppercase">
            {format(day, "EEEE, d MMMM", { locale: pl })}
          </h3>
          {holiday && <p className="text-xs text-destructive-ink" data-testid="day-panel-holiday">{holiday}</p>}
        </div>
        <Button
          onClick={() => onAdd()}
          variant="ghost" size="sm" className="ml-auto text-primary-ink hover:bg-primary/10 hover:text-primary-ink h-8 gap-1 px-2 text-xs coarse:min-h-11 coarse:px-3 [&_svg]:size-3.5"
        >
          <Plus className="size-3.5" />
          Dodaj termin
        </Button>
      </div>

      {/* Ten sam przełącznik segmentowy co reszta trybów widoku (nowy plan 2.2). */}
      <ToggleGroup value={view} onValueChange={(v) => setView(v as DayView)} aria-label="Widok terminów dnia" className="mb-3 inline-grid">
        <ToggleGroupItem value="list" className="inline-flex items-center justify-center gap-1 px-3">
          <List className="size-3.5" aria-hidden />
          Lista
        </ToggleGroupItem>
        <ToggleGroupItem value="axis" className="inline-flex items-center justify-center gap-1 px-3">
          <Clock className="size-3.5" aria-hidden />
          Oś godzin
        </ToggleGroupItem>
      </ToggleGroup>

      {studySummary(study) && (
        <p className="flex items-center gap-2 text-sm mb-3">
          <HardHat className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span>{studySummary(study)}</span>
        </p>
      )}

      {shift && (
        <p className="flex items-center gap-2 text-sm mb-3">
          <span
            aria-hidden
            className={`rounded px-1.5 font-display font-bold text-xs leading-5 ${!isWorkType(shift) ? "border" : ""}`}
            style={!isWorkType(shift)
              ? { borderColor: shift.color, backgroundColor: `color-mix(in srgb, ${shift.color} 16%, transparent)`, color: shiftTextOnCard(shift.color) }
              : { backgroundColor: shift.color, color: shiftInk(shift.color) }}
          >
            {shift.short}
          </span>
          {shift.second && (
            <span aria-hidden className="rounded px-1.5 font-display font-bold text-xs py-0.5"
            style={{ backgroundColor: shift.second.color, color: shiftInk(shift.second.color) }}>
              {shift.second.short}
            </span>
          )}
          <span><span className="sr-only">Zmiana w Grafiku: </span>{shiftLabel(shift)}</span>
          {onEditShift && (
            <Button
              type="button"
              onClick={onEditShift}
              aria-keyshortcuts="Z"
              title="Zmień rodzaj zmiany i godziny tego dnia (Z)"
              variant="ghost" size="sm" className="ml-auto text-primary-ink hover:bg-primary/10 hover:text-primary-ink h-8 gap-1 px-2 text-xs coarse:min-h-11 coarse:px-3 [&_svg]:size-3.5"
            >
              <Clock className="size-3.5" aria-hidden />
              Zmień godziny
            </Button>
          )}
        </p>
      )}
      {!shift && onEditShift && (
        <div className="flex flex-wrap items-center gap-1 mb-3 -mx-2">
          <Button
            type="button"
            onClick={onEditShift}
            aria-keyshortcuts="Z"
            title="Wpisz zmianę z Grafiku w tym dniu (Z)"
            variant="ghost" size="sm" className="text-primary-ink hover:bg-primary/10 hover:text-primary-ink h-8 gap-1 px-2 text-xs coarse:min-h-11 coarse:px-3 [&_svg]:size-3.5"
          >
            <Clock className="size-3.5" aria-hidden />
            Dodaj zmianę
          </Button>
          {onCopyPrevShift && (
            <Button
              type="button"
              onClick={onCopyPrevShift}
              variant="ghost" size="sm" className="text-muted-foreground h-8 gap-1 px-2 text-xs coarse:min-h-11 coarse:px-3 [&_svg]:size-3.5"
            >
              <Copy className="size-3.5" aria-hidden />
              Jak poprzedni dzień
            </Button>
          )}
        </div>
      )}
      {shiftNote?.trim() && <p className="-mt-1 mb-3 whitespace-pre-line text-sm [overflow-wrap:anywhere]" data-testid="day-panel-shift-note">{shiftNote.trim()}</p>}

      {view === "axis" ? (
        <>
          {occurrences.length === 0 && emptyHint}
          {/* Klucz dnia: rozwinięte puste godziny nie przechodzą na następny wybrany dzień. */}
          <DayTimeline
            key={dayKey(day)}
            showNow={isSameDay(day, new Date())}
            occurrences={occurrences}
            titleOf={titleOf}
            shift={shift}
            prevShift={prevShift}
            onEdit={onEdit}
            onMoveByDays={onMoveByDays}
            onOpenSeriesSource={onOpenSeriesSource}
            onAddAt={(h) => onAdd(clockOf(h * 60))}
          />
        </>
      ) : occurrences.length === 0 ? (
        emptyHint
      ) : (
        <ul className="space-y-1.5">
          {occurrences.map((occ, i) => {
            const title = titleOf(occ.noteId);
            const forecast = occ.isSeries && !occ.isNext;
            return (
              // Wejście ze stagger 40 ms — przy zmianie dnia klucze są nowe, więc lista wjeżdża na nowo.
              <li key={`${occ.noteId}-${occ.at}`} data-row-id={occ.noteId} className="rise-in" style={{ "--i": Math.min(i, 6) } as React.CSSProperties}>
                {forecast ? (
                  <>
                    <button
                      onClick={() => onOpenSeriesSource(occ)}
                      aria-label={`Prognoza serii: ${occ.allDay ? "cały dzień" : clockRange(occ.at, occ.duration)} ${title.trim() || "Bez tytułu"} — przejdź do najbliższego terminu`}
                      className="group w-full flex items-center gap-2 rounded-field hover:bg-muted/60 transition-colors p-1 -m-1 coarse:min-h-11 outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ReminderChip occurrence={occ} title={title} detailed className="min-w-0 flex-1" />
                      <ArrowRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 coarse:opacity-100 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity" />
                    </button>
                    <p className="ui-hint pl-2 mt-0.5">
                      Prognoza serii — zapisany jest tylko najbliższy termin.
                    </p>
                  </>
                ) : (
                  <div className="flex flex-wrap items-center gap-1">
                  <button
                    onClick={() => onEdit(occ)}
                    onKeyDown={(e) => {
                      if (!e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
                      e.preventDefault();
                      onMoveByDays(occ, e.key === "ArrowRight" ? 1 : -1);
                    }}
                    aria-label={`Edytuj termin: ${occ.allDay ? "cały dzień" : clockRange(occ.at, occ.duration)} ${title.trim() || "Bez tytułu"}${occ.repeat.kind !== "none" ? `, powtarza się: ${REPEAT_KIND_LABELS[occ.repeat.kind].toLowerCase()}` : ""}`}
                    aria-keyshortcuts="Shift+ArrowLeft Shift+ArrowRight"
                    title="Shift+←/→ — przesuń o dzień"
                    className="group w-full flex items-center gap-2 rounded-field hover:bg-muted/60 transition-colors p-1 -m-1 coarse:min-h-11 outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ReminderChip occurrence={occ} title={title} detailed className="min-w-0 flex-1" />
                    <Pencil className="size-3.5 shrink-0 text-muted-foreground opacity-0 coarse:opacity-100 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity" />
                  </button>
                  {onOpenNote && (
                    <Button
                      onClick={() => onOpenNote(occ.noteId)}
                      aria-label={`Otwórz notatkę: ${title.trim() || "Bez tytułu"}`}
                      title="Otwórz notatkę"
                      variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground [&_svg]:size-3.5"
                    >
                      <StickyNote className="size-3.5" aria-hidden />
                    </Button>
                  )}
                  <Button
                    onClick={() => onExport(occ)}
                    aria-label={`Dodaj do kalendarza systemowego: ${title.trim() || "Bez tytułu"}`}
                    title="Pobierz .ics — dodaj do kalendarza Google, Apple lub Outlook"
                    variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground [&_svg]:size-3.5"
                  >
                    <Download className="size-3.5" />
                  </Button>
                  {/* Pominięcie bez wchodzenia w edycję — w wierszu serii, a nie tylko w dialogu (2b planu). */}
                  {onSkip && occ.repeat.kind !== "none" && (
                    <Button
                      onClick={() => onSkip(occ)}
                      aria-label={`Pomiń to wystąpienie: ${title.trim() || "Bez tytułu"}`}
                      title="Pomiń to wystąpienie — seria przesunie się na następne"
                      variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground [&_svg]:size-3.5"
                    >
                      <SkipForward className="size-3.5" />
                    </Button>
                  )}
                  {/* Akcje tylko przy aktualnym terminie notatki — odłożenie zawsze dotyczy `note.reminder`. */}
                  {(() => { const note = noteOf?.(occ.noteId); return note && onUpdateNote && note.reminder === occ.at ? <ReminderQuickActions note={note} onUpdate={onUpdateNote} className="w-full pl-1" /> : null; })()}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
