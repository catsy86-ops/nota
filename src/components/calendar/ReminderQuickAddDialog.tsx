import { useMemo, useState } from "react";
import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { Repeat, Trash, StickyNote, Plus, Bell, SkipForward, X } from "lucide-react";
import { Dialog, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { Button } from "@/components/ui/button";
import { searchNotes, useSearchVersion } from "@/lib/searchNotes";
import { parseNaturalDate } from "@/lib/parseNaturalDate";
import { parseRepeat } from "@/lib/parseRepeat";
import { requestNotificationPermissionOnIntent } from "@/lib/notificationPermission";
import { composeReminderTimestamp, dayInputValue, isPastReminder, toTimeInputValue, formatReminderShort, defaultReminderTimeFor, DEFAULT_REMINDER_TIME } from "@/lib/reminderTime";
import { endOfDay, REPEAT_KIND_LABELS, type RepeatInput, type RepeatRule } from "@/lib/reminderRepeat";
import { RepeatRuleExtras, RepeatRuleSelect } from "@/components/RepeatRuleFields";
import { ReminderLeadChips } from "@/components/ReminderLeadChips";
import type { Note } from "@/hooks/useNotes";
import { dayKey } from "@/lib/reminderOccurrences";
import { atWorkingHours } from "@/lib/shifts/reminderConflict";
import type { ShiftType } from "@/lib/shifts";
import { cn } from "@/lib/utils";

/** Najdłuższa fraza powtarzania w słowach: „w pierwszy poniedziałek każdego miesiąca”. */
const REPEAT_WORDS_MAX = 5;

/**
 * Dodawanie i edycja terminu z poziomu kalendarza.
 *
 * Przypomnienie jest polem notatki, więc „dodaj termin na piątek” musi
 * rozstrzygnąć, **na czym** ten termin wisi. Dialog daje dwie drogi bez trybów
 * do przełączania: wpisany tekst tworzy nową notatkę (najczęstszy przypadek —
 * „mam coś do zrobienia w piątek”), a lista pod spodem przypina termin do
 * notatki, która już istnieje.
 */

const MAX_SUGGESTIONS = 6;

/**
 * Na telefonie dialog musi się przewijać: z otwartą klawiaturą ekranową treść
 * przekracza wysokość okna, a bez `max-h` + `overflow-y-auto` przyciski
 * zapisu i usuwania zostają poza widokiem — nieosiągalne, bo okno modalne
 * nie przewija się razem ze stroną. `dvh` zamiast `vh`, bo pasek adresu
 * przeglądarki mobilnej zmienia wysokość widoku w trakcie przewijania.
 */
const DIALOG_CLASS =
  "sm:max-w-md max-h-dialog overflow-y-auto pb-[calc(1.5rem+env(safe-area-inset-bottom))]";

export interface ReminderEditTarget {
  noteId: string;
  at: number;
  repeat: RepeatRule;
  isSeries: boolean;
  allDay?: boolean;
  /** Termin serii, gdy edytujemy jedno odłożone wystąpienie — zmiana zostaje w tym wystąpieniu, seria nie przesuwa się. */
  base?: number;
  /** Koniec serii (`reminderRepeatUntil`); `undefined` = bez końca. */
  until?: number;
  /** Sygnał „Wcześniej” w minutach (T1). */
  lead?: number;
}

interface ReminderQuickAddDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Dzień klikniętej komórki — punkt startowy dla nowego terminu. */
  day: Date;
  /** Ustawiony, gdy dialog edytuje istniejący termin zamiast dodawać nowy. */
  edit?: ReminderEditTarget | null;
  notes: Note[];
  /** `lead` — sygnał „Wcześniej” w minutach, `null` = bez niego. */
  onCreateNote: (title: string, reminder: number, repeat: RepeatInput, allDay: boolean, until?: number, lead?: number | null) => void;
  onAttachReminder: (noteId: string, reminder: number, repeat: RepeatInput, allDay: boolean, base: number | undefined, until?: number, lead?: number | null) => void;
  /** Tylko w edycji istniejącego terminu; w nowym brak. */
  onClearReminder?: (noteId: string) => void;
  /** Pomija najbliższe wystąpienie serii, przesuwając termin na kolejne. */
  onSkipOccurrence?: (noteId: string, at: number, repeat: RepeatRule) => void;
  /** Otwiera notatkę tego terminu (K2.1). Brak = przycisku nie ma. */
  onOpenNote?: (noteId: string) => void;
  /** Zmiana dnia z Grafiku — do ostrzeżenia, gdy termin wypada w czasie pracy (K3.4). */
  shiftOf?: (key: string) => ShiftType | undefined;
}

export function ReminderQuickAddDialog({
  open, onOpenChange, day, edit, notes, onCreateNote, onAttachReminder, onClearReminder, onSkipOccurrence, onOpenNote, shiftOf,
}: ReminderQuickAddDialogProps) {
  const editedNote = edit ? notes.find((n) => n.id === edit.noteId) : undefined;

  const [query, setQuery] = useState("");
  const [time, setTime] = useState(() => (edit ? toTimeInputValue(edit.at) : defaultReminderTimeFor(day)));
  const [repeat, setRepeatState] = useState<RepeatRule>(() => edit?.repeat ?? { kind: "none" });
  // Reguła z wpisu obowiązuje do pierwszego ręcznego wyboru w polu „Powtarzanie” — także wyboru „Nigdy”.
  const [repeatTouched, setRepeatTouched] = useState(false);
  const setRepeat = (rule: RepeatRule) => { setRepeatState(rule); setRepeatTouched(true); };
  // Cały dzień: termin stoi na 9:00 i nie pokazuje godziny (2d planu, jak w `ReminderPicker`).
  const [allDay, setAllDay] = useState(() => edit?.allDay === true);
  // Koniec serii jak w `ReminderPicker`: pusty = bez końca, dzień włącznie.
  const [untilText, setUntilText] = useState(() => (edit?.until !== undefined ? dayInputValue(edit.until) : ""));
  const [lead, setLead] = useState(edit?.lead);
  // Dzień może przesunąć język naturalny („jutro”, „w piątek”) wpisany w pole.
  const [dayOverride, setDayOverride] = useState<Date | null>(null);
  // Ręczna zmiana pola godziny wygrywa z godziną z języka naturalnego („jutro 15:00”) — K0.2.
  const [timeTouched, setTimeTouched] = useState(false);

  const isEdit = !!edit;

  // Dialog zostaje zamontowany: przy każdym otwarciu na nowy dzień godzina startowa liczy się od nowa.
  const timeKey = `${open}|${day.getTime()}|${edit ? "e" : ""}`;
  // Otwarcie albo inny dzień ustawia domyślną godzinę. Korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie (react-hooks/set-state-in-effect).
  const [seenTimeKey, setSeenTimeKey] = useState(timeKey);
  if (seenTimeKey !== timeKey) {
    setSeenTimeKey(timeKey);
    if (open && !edit) setTime(defaultReminderTimeFor(day));
  }

  /**
   * Język naturalny bierzemy z **początku** wpisu: „jutro zadzwonić do Ani”
   * ma dać termin na jutro i tytuł „zadzwonić do Ani”. Gdy nic się nie parsuje,
   * całość zostaje tytułem — nie zgadujemy.
   */
  const parsed = useMemo(() => {
    const words = query.trim().split(/\s+/).filter(Boolean);
    // Powtarzanie od najdłuższego prefiksu i przed datą: „co 10 dni od wykonania” to nie „co 10 dni”, a w „w pierwszy
    // poniedziałek miesiąca” sam poniedziałek jest też datą. `parseRepeat` wymaga całej frazy, więc nie zje tytułu.
    let repLen = Math.min(REPEAT_WORDS_MAX, words.length);
    let rep = parseRepeat(words.slice(0, repLen).join(" "));
    while (!rep && --repLen > 0) rep = parseRepeat(words.slice(0, repLen).join(" "));
    // Od najkrótszego prefiksu: `parseNaturalDate` znajduje datę także w dłuższym
    // zdaniu, więc szukanie od najdłuższego zjadłoby cały wpis jako „datę”
    // i zostawiło notatkę bez tytułu.
    for (let take = rep ? repLen : 1; take <= Math.min(rep ? repLen : 3, words.length); take++) {
      // Fala 2.8: przy regule powtarzania dzień jest tylko wtedy, gdy fraza go ma.
      const date = rep ? null : parseNaturalDate(words.slice(0, take).join(" "));
      if (!date && !rep) continue;
      // Godzina zaraz po dacie („jutro 15:00 dentysta”, „jutro o 15 dentysta”) zostaje w polu czasu, nie w tytule.
      // Samotna liczba („jutro 2 kupić”) to nie godzina — wymagamy „:” / minut albo słowa „o”.
      let end = take;
      let clock: string | null = null;
      const withO = /^o$/i.test(words[end] ?? "");
      const at = withO ? end + 1 : end;
      const m = at < words.length ? /^(\d{1,2})(?::(\d{2}))?$/.exec(words[at]) : null;
      if (m && Number(m[1]) <= 23 && (m[2] !== undefined || withO)) {
        clock = `${m[1].padStart(2, "0")}:${m[2] ?? "00"}`;
        end = at + 1;
      }
      return { date: date ?? rep?.date ?? null, rule: rep?.rule ?? null, title: words.slice(end).join(" "), clock };
    }
    return null;
  }, [query]);

  const effectiveRepeat: RepeatRule = !repeatTouched && repeat.kind === "none" && parsed?.rule ? parsed.rule : repeat;
  const effectiveDay = dayOverride ?? parsed?.date ?? day;
  const title = (parsed ? parsed.title : query).trim();
  // Pole pokazuje dokładnie tę godzinę, którą zapisze (K0.2).
  const effectiveTime = !timeTouched && parsed?.clock ? parsed.clock : time;
  const timestamp = composeReminderTimestamp(effectiveDay, allDay ? DEFAULT_REMINDER_TIME : effectiveTime);
  const past = isPastReminder(timestamp);
  // K3.4: termin w godzinach zmiany z Grafiku — tylko ostrzeżenie, zapis zostaje dozwolony.
  const workShift = timestamp !== null && shiftOf ? shiftOf(dayKey(new Date(timestamp))) : undefined;
  const inWorkHours = timestamp !== null && atWorkingHours(timestamp, workShift);
  const [uy, um, ud] = untilText.split("-").map(Number);
  const until = effectiveRepeat.kind !== "none" && untilText ? endOfDay(new Date(uy, um - 1, ud)) : undefined;
  const untilTooEarly = until !== undefined && timestamp !== null && until < timestamp;

  const searchVersion = useSearchVersion();
  const suggestions = useMemo(() => {
    if (isEdit) return [];
    const pool = notes.filter((n) => !n.trashed && !n.archived);
    const found = query.trim() ? searchNotes(pool, title || query) : pool;
    // Notatki bez terminu na górze — przypięcie do nich niczego nie nadpisze.
    return [...found]
      .sort((a, b) => Number(!!a.reminder) - Number(!!b.reminder) || b.updatedAt - a.updatedAt)
      .slice(0, MAX_SUGGESTIONS);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `searchVersion`: przeliczenie po odpowiedzi Workera wyszukiwania
  }, [isEdit, notes, query, title, searchVersion]);

  function reset() {
    setQuery("");
    setTime(defaultReminderTimeFor(day));
    setTimeTouched(false);
    setRepeatState({ kind: "none" });
    setRepeatTouched(false);
    setAllDay(false);
    setUntilText("");
    setLead(undefined);
    setDayOverride(null);
  }

  function close() {
    onOpenChange(false);
    reset();
  }

  function handleCreate() {
    if (timestamp === null || !title || untilTooEarly) return;
    requestNotificationPermissionOnIntent();
    onCreateNote(title, timestamp, effectiveRepeat, allDay, until, lead ?? null);
    close();
  }

  function handleAttach(noteId: string) {
    if (timestamp === null || untilTooEarly) return;
    requestNotificationPermissionOnIntent();
    onAttachReminder(noteId, timestamp, effectiveRepeat, allDay, undefined, until, lead ?? null);
    close();
  }

  function handleSaveEdit() {
    if (!edit || timestamp === null || untilTooEarly) return;
    requestNotificationPermissionOnIntent();
    onAttachReminder(edit.noteId, timestamp, effectiveRepeat, allDay, edit.base, until, lead ?? null);
    close();
  }

  function handleDelete() {
    if (!edit) return;
    onClearReminder?.(edit.noteId);
    close();
  }

  function handleSkip() {
    if (!edit) return;
    onSkipOccurrence?.(edit.noteId, edit.at, edit.repeat);
    close();
  }

  /**
   * Ctrl/⌘+Enter z dowolnego pola okna (także godziny i powtarzania) zapisuje — to samo co
   * główny przycisk. Zwykły Enter zostaje w polu tekstu jak dotąd.
   */
  function handleShortcut(e: React.KeyboardEvent) {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    if (timestamp === null || untilTooEarly) return;
    if (isEdit) handleSaveEdit();
    else if (title) handleCreate();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? onOpenChange(true) : close())}>
      <ResponsiveDialogContent
        className={DIALOG_CLASS}
        onOpenAutoFocus={isEdit ? (e) => e.preventDefault() : undefined}
        onKeyDown={handleShortcut}
      >
        <DialogHeader>
          <DialogTitle className="font-display flex items-center gap-2">
            <Bell className="size-4 text-primary-ink" />
            {isEdit ? "Termin przypomnienia" : "Nowy termin"}
          </DialogTitle>
          <DialogDescription className="first-letter:uppercase">
            {isEdit
              ? editedNote?.title?.trim() || "Notatka bez tytułu"
              : format(effectiveDay, "EEEE, d MMMM yyyy", { locale: pl })}
          </DialogDescription>
        </DialogHeader>

        {!isEdit && (
          <div className="space-y-1.5">
            <input
              autoFocus
              value={query}
              onChange={(e) => { setQuery(e.target.value); setDayOverride(null); }}
              onKeyDown={(e) => { if (e.key === "Enter" && title) { e.preventDefault(); handleCreate(); } }}
              placeholder="Co masz do zrobienia?"
              aria-label="Treść nowej notatki z terminem"
              className="w-full bg-muted/60 border border-border rounded-card px-3 py-2 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            />
            {parsed && (
              <p className="ui-hint">
                {parsed.date ? <>Rozpoznano datę: <span className="text-primary-ink font-medium">{format(parsed.date, "d MMMM", { locale: pl })}</span></> : "Rozpoznano powtarzanie"}
                {parsed.rule && <>, <span className="text-primary-ink font-medium">{REPEAT_KIND_LABELS[parsed.rule.kind].toLowerCase()}</span></>}
                {parsed.clock && !timeTouched && <> o <span className="text-primary-ink font-medium tabular-nums">{parsed.clock}</span></>}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-muted-foreground coarse:min-h-11">
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="size-4 accent-primary coarse:size-5" />
            Cały dzień
          </label>
          {/* Dzień wybiera się tutaj (kalendarz przeglądarki), a nie przez przeciąganie — telefon tego nie obsługuje (P0 planu). Działa też przy nowym terminie, także z Terminów, które nie mają siatki dni. */}
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            Dzień:
            <input
              type="date"
              value={format(effectiveDay, "yyyy-MM-dd")}
              onChange={(e) => {
                const [y, m, d] = e.target.value.split("-").map(Number);
                if (y && m && d) setDayOverride(new Date(y, m - 1, d));
              }}
              aria-label="Dzień przypomnienia"
              className="text-sm bg-muted/60 border border-border rounded-field px-2 py-1 coarse:min-h-11 outline-hidden focus-visible:ring-2 focus-visible:ring-ring text-foreground"
            />
          </label>
          {!allDay && (
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            Godzina:
            <input
              type="time"
              value={effectiveTime}
              onChange={(e) => { setTime(e.target.value); setTimeTouched(true); }}
              aria-label="Godzina przypomnienia"
              className="text-sm bg-muted/60 border border-border rounded-field px-2 py-1 coarse:min-h-11 outline-hidden focus-visible:ring-2 focus-visible:ring-ring text-foreground"
            />
          </label>
          )}
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Repeat className="size-3.5" />
            <span className="sr-only">Powtarzanie</span>
            <RepeatRuleSelect
              id="quick-add-repeat"
              value={effectiveRepeat}
              onChange={setRepeat}
              date={timestamp !== null ? new Date(timestamp) : day}
              ariaLabel="Powtarzanie"
              className="text-xs bg-muted/60 border border-border rounded-field px-2 py-1 coarse:min-h-11 outline-hidden focus-visible:ring-2 focus-visible:ring-ring text-foreground"
            />
          </label>
        </div>
        <RepeatRuleExtras id="quick-add-repeat" value={effectiveRepeat} onChange={setRepeat} />

        {effectiveRepeat.kind !== "none" && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <label htmlFor="quick-add-until">Do kiedy:</label>
            <input
              id="quick-add-until"
              type="date"
              value={untilText}
              min={timestamp !== null ? dayInputValue(timestamp) : undefined}
              onChange={(e) => setUntilText(e.target.value)}
              aria-describedby="quick-add-until-hint"
              className="text-xs bg-muted/60 border border-border rounded-field px-2 py-1 coarse:min-h-11 outline-hidden focus-visible:ring-2 focus-visible:ring-ring text-foreground"
            />
            {untilText && (
              <Button type="button" onClick={() => setUntilText("")} aria-label="Bez końca serii" variant="ghost" size="icon-sm" className="text-muted-foreground [&_svg]:size-3">
                <X className="size-3.5" />
              </Button>
            )}
          </div>
        )}
        {effectiveRepeat.kind !== "none" && (
          <p id="quick-add-until-hint" className={cn("text-2xs", untilTooEarly ? "text-destructive-ink" : "text-muted-foreground")}>
            {untilTooEarly ? "Koniec serii musi być po pierwszym terminie." : untilText ? "Ostatni termin serii najpóźniej tego dnia." : "Puste pole — seria bez końca."}
          </p>
        )}

        <ReminderLeadChips value={lead} onChange={setLead} />

        {/* Godzina wpisana poprawnie, ale nieistniejąca tego dnia (przeskok zmiany czasu): zapis jest zablokowany, więc mówimy dlaczego. */}
        {time && timestamp === null && /^\d{1,2}:\d{2}$/.test(time) && (
          <p className="text-xs text-destructive-ink">Tej godziny nie ma tego dnia — przestawiono zegar (zmiana czasu). Wybierz inną.</p>
        )}

        {inWorkHours && workShift && (
          <p className="ui-hint">
            Ten termin wypada w czasie zmiany: {workShift.name} ({workShift.start}–{workShift.end}). Przypomnienie zadzwoni w pracy.
          </p>
        )}

        {past && (
          <p className="text-xs text-destructive-ink">
            Ten termin jest w przeszłości — przypomnienie odezwie się przy najbliższym otwarciu aplikacji.
          </p>
        )}

        {isEdit ? (
          <div className="space-y-2">
            {onOpenNote && edit && (
              <Button size="sm" variant="outline" onClick={() => { onOpenNote(edit.noteId); close(); }} className="w-full coarse:h-11">
                Otwórz notatkę
              </Button>
            )}
            {edit?.isSeries && (
              <p className="ui-hint">
                To najbliższy termin serii „{REPEAT_KIND_LABELS[edit.repeat.kind].toLowerCase()}”.
                {edit.base !== undefined
                  ? "Zmiana zostaje w tym jednym wystąpieniu, reszta serii bez zmian."
                  : "Zmiana godziny lub dnia przesuwa całą serię — model zapisuje jeden termin, a kolejne wylicza od niego."}
              </p>
            )}
            <Button size="sm" onClick={handleSaveEdit} disabled={timestamp === null || untilTooEarly} className="w-full coarse:h-11" aria-keyshortcuts="Control+Enter Meta+Enter">
              Zapisz termin
            </Button>
            <div className="flex flex-col sm:flex-row gap-2">
              {edit?.isSeries && onSkipOccurrence && (
                <Button size="sm" variant="outline" onClick={handleSkip} className="flex-1">
                  <SkipForward className="size-3.5 mr-1" />
                  Pomiń to wystąpienie
                </Button>
              )}
              {onClearReminder && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleDelete}
                  className="flex-1 text-destructive-ink hover:text-destructive-ink"
                >
                  <Trash className="size-3.5 mr-1" />
                  {edit?.isSeries ? "Usuń całą serię" : "Usuń termin"}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <>
            <Button size="sm" onClick={handleCreate} disabled={timestamp === null || !title || untilTooEarly} className="w-full coarse:h-11" aria-keyshortcuts="Control+Enter Meta+Enter">
              <Plus className="size-3.5 mr-1" />
              Utwórz notatkę z terminem
            </Button>

            {suggestions.length > 0 && (
              <div className="space-y-1.5">
                <p className="ui-hint">
                  albo przypnij do istniejącej
                </p>
                <ul className="space-y-1 max-h-44 overflow-y-auto">
                  {suggestions.map((n) => (
                    <li key={n.id}>
                      <button
                        onClick={() => handleAttach(n.id)}
                        disabled={timestamp === null}
                        className={cn(
                          "w-full flex items-center gap-2 text-left rounded-field px-2 py-1.5 coarse:min-h-11 text-sm",
                          "hover:bg-muted/60 transition-colors disabled:opacity-50 outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                        )}
                      >
                        <StickyNote className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{n.locked ? "Notatka prywatna" : n.title.trim() || n.content.slice(0, 40) || "Bez tytułu"}</span>
                        {n.reminder && (
                          <span className="ml-auto shrink-0 text-2xs text-muted-foreground">
                            zastąpi termin: {formatReminderShort(n.reminder)}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </ResponsiveDialogContent>
    </Dialog>
  );
}
