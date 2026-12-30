import { Input } from "@/components/ui/input";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Repeat, X } from "lucide-react";
import { isSameDay as sameDay } from "date-fns";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { LazyCalendar as Calendar } from "@/components/ui/lazy-calendar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { endOfDay, type RepeatInput, type RepeatRule, type ReminderRepeat } from "@/lib/reminderRepeat";
import { RepeatRuleExtras, RepeatRuleSelect } from "@/components/RepeatRuleFields";
import { requestNotificationPermissionOnIntent } from "@/lib/notificationPermission";
import { composeReminderTimestamp, dayInputValue, formatReminderShort, isPastReminder, toTimeInputValue, DEFAULT_REMINDER_TIME, readLastReminderTime, writeLastReminderTime } from "@/lib/reminderTime";
import { QuickReminderInput } from "@/components/QuickReminderInput";
import { useShiftPresets } from "@/hooks/useShiftPresets";
import { leadShort } from "@/lib/reminderLead";
import { ReminderLeadChips } from "@/components/ReminderLeadChips";
import { ReminderDurationField } from "@/components/ReminderDurationField";
import { durationOf, endSuffix } from "@/lib/reminderDuration";
import { ReminderUntilField } from "@/components/ReminderUntilField";
import { NotificationReachHint } from "@/components/NotificationReachHint";
import { exportChosenReminder } from "@/components/calendar/calendarExport";
import type { Note } from "@/lib/types/note";

export interface ReminderFields {
  reminder: number | null;
  reminderRepeat?: ReminderRepeat;
  /** Pełna reguła powtarzania (3.1); bez niej rodzaj bierzemy z `reminderRepeat`. */
  reminderRule?: RepeatRule;
  reminderRepeatUntil?: number;
  /** Cały dzień: termin to 9:00 wybranego dnia, bez pola godziny. */
  reminderAllDay?: boolean;
  /** Wcześniejszy sygnał w minutach (T 3.2). */
  reminderLead?: number;
  /** Notatka terminu: z nią okno daje „Zapisz i dodaj do kalendarza telefonu”. Nowa, jeszcze niezapisana jej nie ma. */
  note?: Note;
  /**
   * `until` — koniec serii (koniec dnia) albo `undefined` = bez końca. `allDay` tylko gdy włączony.
   * `lead` — minuty wcześniejszego sygnału albo `undefined` = bez niego.
   * `duration` — czas trwania w minutach albo `undefined` = bez niego; do wyboru tylko przy zapisanej notatce (`note`).
   */
  onSet: (timestamp: number | null, repeat: RepeatInput, until?: number, allDay?: boolean, lead?: number, duration?: number) => void;
}

export interface ReminderPanelProps extends ReminderFields {
  onClose: () => void;
}

/** Szybkie terminy: pierwszy przyszły z listy trafia do pól daty i godziny. */
function presets(now = new Date(), shiftList: { label: string; at: Date }[] = [], quickHour = false): { label: string; at: Date }[] {
  const at = (days: number, h: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, h, 0, 0, 0);
  // Q4: na telefonie po 8:00 pierwszy szybki termin to „Za godzinę”, zaokrąglony w górę do 5 minut.
  const inAnHour = new Date(now.getTime() + 60 * 60_000);
  inAnHour.setSeconds(0, 0);
  inAnHour.setMinutes(Math.ceil(inAnHour.getMinutes() / 5) * 5);
  const list = [
    ...(quickHour && now.getHours() >= 8 ? [{ label: "Za godzinę", at: inAnHour }] : []),
    { label: "Dziś wieczorem", at: at(0, 18) },
    { label: "Jutro rano", at: at(1, 9) },
    { label: "Za tydzień", at: at(7, 9) },
    ...shiftList,
  ];
  return list.filter((p) => p.at.getTime() > now.getTime());
}


/** Chipy dnia (F2.2): offset w dniach od dziś; „Wybierz…” otwiera kalendarz. */
const DAY_CHIPS = [
  { label: "Dziś", days: 0 },
  { label: "Jutro", days: 1 },
  { label: "Pojutrze", days: 2 },
];
/** Chipy godzin (F2.2): ustawiają pole godziny; pole zostaje do dowolnej wartości. */
const HOUR_CHIPS = ["08:00", "12:00", "15:00", "18:00", "20:00"];

/** Etykieta kroku w pickerze (zeszytowa, z przerywaną linią): kolejność dnia, godziny i powtarzania. */
function StepLabel({ children }: { children: ReactNode }) {
  return (
    <p aria-hidden className="ui-hint kicker flex items-center gap-2">
      <span>{children}</span>
      <span className="h-px flex-1 border-t border-dashed border-border/70" />
    </p>
  );
}

/**
 * Treść okna terminu (`ReminderPicker`), osobna paczka. Montuje się od nowa przy każdym otwarciu, więc stan zawsze
 * bierze z bieżącej notatki — seria mogła przeskoczyć albo ktoś zmienił termin na drugim telefonie.
 */
export function ReminderPickerPanel({ reminder, reminderRepeat, reminderRule, reminderRepeatUntil, reminderAllDay, reminderLead, note, onSet, onClose }: ReminderPanelProps) {
  const uid = useId();
  const [date, setDate] = useState<Date | undefined>(reminder ? new Date(reminder) : undefined);
  const [time, setTime] = useState(reminder ? toTimeInputValue(reminder) : readLastReminderTime());
  const [repeat, setRepeat] = useState<RepeatRule>(reminderRule ?? { kind: reminderRepeat ?? "none" });
  const [allDay, setAllDay] = useState(reminderAllDay === true);
  const [lead, setLead] = useState<number | undefined>(reminderLead);
  const [length, setLength] = useState(note && durationOf(note));
  const duration = allDay ? undefined : length;
  const [untilText, setUntilText] = useState(reminderRepeatUntil !== undefined ? dayInputValue(reminderRepeatUntil) : "");
  const shiftList = useShiftPresets(new Date());
  // F2.2: na telefonie kalendarz pokazuje się po „Wybierz…” albo gdy wybrano dzień spoza chipów.
  // Na komputerze jest zawsze (jest na niego miejsce, a testy i nawyki tego oczekują).
  const mobile = useMediaQuery("(max-width: 639px)");
  const [pickingDate, setPickingDate] = useState(false);
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const chipDay = (offset: number) => new Date(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate() + offset);
  const isChipDate = (d: Date | undefined) => !!d && DAY_CHIPS.some((c) => sameDay(d, chipDay(c.days)));
  const showCalendar = !mobile || pickingDate || (!!date && !isChipDate(date));

  // Paczka doszła po otwarciu okna: Radix postawił fokus na samym oknie albo na „Zamknij”, a powinien być na pierwszym polu.
  const firstRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = firstRef.current;
    if (document.activeElement?.closest('[role="dialog"]')?.contains(row)) row?.querySelector("button")?.focus({ preventScroll: true });
  }, []);

  function handleQuickParsed(parsed: Date) {
    setDate(parsed);
    setTime(toTimeInputValue(parsed.getTime()));
  }

  // Wpisany tekst („jutro 15”) zapisuje się od razu po Enter, gdy termin jest poprawny (QoL: bez drugiego kliku).
  const [saveAfterTyping, setSaveAfterTyping] = useState(false);
  function handleTypedParsed(parsed: Date) {
    handleQuickParsed(parsed);
    setSaveAfterTyping(true);
  }

  // `null` = godzina niepełna (pole `type="time"` da się wyczyścić); wtedy
  // nie ma czego zapisać, a wcześniej szło w dane `NaN`.
  const timestamp = date ? composeReminderTimestamp(date, allDay ? DEFAULT_REMINDER_TIME : time) : null;
  const pastTime = isPastReminder(timestamp);
  const [uy, um, ud] = untilText.split("-").map(Number);
  const until = repeat.kind !== "none" && untilText ? endOfDay(new Date(uy, um - 1, ud)) : undefined;
  // Koniec serii przed pierwszym terminem nie ma sensu — seria nie miałaby żadnego wystąpienia.
  const untilTooEarly = until !== undefined && timestamp !== null && until < timestamp;

  useEffect(() => {
    if (!saveAfterTyping) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- zapis po wpisaniu daty: łańcuch zdarzeń kończy się w efekcie, gdy znany jest wyliczony termin
    setSaveAfterTyping(false);
    if (timestamp === null || untilTooEarly) return;
    requestNotificationPermissionOnIntent();
    if (!allDay) writeLastReminderTime(time);
    onSet(timestamp, repeat, until, allDay || undefined, lead, duration);
    onClose();
  }, [saveAfterTyping, timestamp, untilTooEarly, repeat, until, allDay, lead, duration, time, onSet, onClose]);

  function handleSave(toCalendar = false) {
    if (timestamp === null || untilTooEarly) return;
    requestNotificationPermissionOnIntent();
    if (!allDay) writeLastReminderTime(time);
    onSet(timestamp, repeat, until, allDay || undefined, lead, duration);
    if (toCalendar && note) exportChosenReminder(note, { at: timestamp, repeat, until, allDay, lead, duration });
    onClose();
  }

  function handleClear() {
    onSet(null, { kind: "none" }, undefined);
    setUntilText("");
    setDate(undefined);
    setTime(DEFAULT_REMINDER_TIME);
    setRepeat({ kind: "none" });
    setAllDay(false);
    setLead(undefined);
    onClose();
  }

  return (
    <>
        <p className="ui-hint font-semibold font-display">Przypomnienie</p>
        <div ref={firstRef} className="flex flex-wrap gap-1.5" role="group" aria-label="Szybkie terminy">
          {presets(new Date(), shiftList, mobile).map((p) => (
            <Button key={p.label} type="button" variant="chip" size="chip" onClick={() => handleQuickParsed(p.at)}>
              {p.label}
            </Button>
          ))}
        </div>
        <QuickReminderInput
          onParsed={handleTypedParsed}
          onPreview={(d) => { setDate(d); setTime(toTimeInputValue(d.getTime())); }}
        />
        <StepLabel>Dzień</StepLabel>
        <div role="group" aria-label="Dzień terminu" className="flex flex-wrap gap-1.5">
          {DAY_CHIPS.map((c) => (
            <Button
              key={c.label}
              type="button"
              variant="chip"
              size="chip"
              aria-pressed={!!date && sameDay(date, chipDay(c.days))}
              onClick={() => { setDate(chipDay(c.days)); setPickingDate(false); }}
            >
              {c.label}
            </Button>
          ))}
          {mobile && (
            <Button type="button" variant="chip" size="chip" aria-pressed={showCalendar} onClick={() => setPickingDate((v) => !v)}>
              Wybierz…
            </Button>
          )}
        </div>
        {/* Przeszłe dni zostają do wyboru (K-1): zapis jest dozwolony z ostrzeżeniem, jak w dialogu Kalendarza (K1.4). */}
        {showCalendar && <Calendar
          mode="single"
          selected={date}
          onSelect={setDate}
          className={cn("p-3 pointer-events-auto")}
        />}
        <label htmlFor={`${uid}-allday`} className="flex items-center gap-2 text-xs text-muted-foreground coarse:min-h-11">
          <input id={`${uid}-allday`} type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="size-4 accent-primary" />
          Cały dzień (o 9:00)
        </label>
        {!allDay && (
          <div className="space-y-2">
            <StepLabel>Godzina</StepLabel>
            <div className="flex items-center gap-2">
              <label htmlFor={`${uid}-time`} className="text-xs text-muted-foreground">Godzina:</label>
              <Input
                id={`${uid}-time`}
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="h-9 w-auto text-foreground coarse:h-11"
              />
            </div>
            <div role="group" aria-label="Godzina terminu" className="flex flex-wrap gap-1.5">
              {HOUR_CHIPS.map((h) => (
                <Button key={h} type="button" variant="chip" size="chip" aria-pressed={time === h} onClick={() => setTime(h)}>
                  {h}
                </Button>
              ))}
            </div>
            {note && timestamp !== null && <ReminderDurationField id={`${uid}-duration`} start={time} value={length} onChange={setLength} />}
          </div>
        )}
        <div className="flex items-center gap-2">
          <label htmlFor={`${uid}-repeat`} className="text-xs text-muted-foreground flex items-center gap-1"><Repeat className="size-3.5" />Powtarzaj:</label>
          <RepeatRuleSelect
            id={`${uid}-repeat`}
            value={repeat}
            onChange={setRepeat}
            date={date}
          />
        </div>
        <RepeatRuleExtras id={uid} value={repeat} onChange={setRepeat} />
        {repeat.kind !== "none" && (
          <ReminderUntilField id={`${uid}-until`} value={untilText} onChange={setUntilText} first={timestamp} tooEarly={untilTooEarly} />
        )}
        {/* T 3.2: drugi sygnał przed terminem; termin dalej dzwoni o swojej porze. */}
        <ReminderLeadChips value={lead} onChange={setLead} />
        {pastTime && (
          <p aria-live="polite" className="text-sm text-destructive-ink">Ten termin jest w przeszłości — przypomnienie odezwie się przy najbliższym otwarciu aplikacji.</p>
        )}
        {/* Wynik przed zapisem: to samo co „Termin” wyżej, ale tuż nad przyciskiem, który to zapisze. */}
        <p aria-live="polite" data-testid="reminder-preview" className="rounded-field border border-dashed border-border/70 bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {timestamp !== null
            ? <>Termin: <span className="font-semibold text-foreground">{formatReminderShort(timestamp)}{endSuffix(timestamp, duration)}</span>{allDay ? " · cały dzień" : ""}{lead !== undefined ? ` · sygnał ${leadShort(lead)}` : ""}</>
            : "Wybierz dzień i godzinę."}
        </p>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => handleSave()} disabled={timestamp === null || untilTooEarly} className="flex-1">
            Zapisz
          </Button>
          {reminder && (
            <Button size="sm" variant="outline" onClick={handleClear} aria-label="Usuń przypomnienie">
              <X className="size-3.5" />
            </Button>
          )}
        </div>
        <NotificationReachHint onLeave={onClose} disabled={timestamp === null || untilTooEarly} onCalendar={note && (() => handleSave(true))} />
    </>
  );
}
