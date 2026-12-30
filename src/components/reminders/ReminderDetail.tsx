import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { BellRing, CalendarClock, NotebookText, Repeat } from "lucide-react";
import type { Note } from "@/hooks/useNotes";
import { ChecklistPreview } from "@/components/ChecklistEditor";
import { LabelBadges } from "@/components/LabelPicker";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { PriorityBadge } from "@/components/PriorityPicker";
import { ReminderPicker } from "@/components/ReminderPicker";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { noteListTitle } from "@/lib/noteListTitle";
import { clockRange, durationOf } from "@/lib/reminderDuration";
import { leadShort } from "@/lib/reminderLead";
import { REPEAT_KIND_LABELS, repeatUpdate, ruleOf } from "@/lib/reminderRepeat";
import { cn } from "@/lib/utils";

interface ReminderDetailProps {
  note: Note;
  /** Nazwa grupy z listy („Zaległe”, „Dziś”…). */
  group: string;
  alert: boolean;
  onOpen: (id: string) => void;
  onUpdate: (id: string, patch: Partial<Note>) => void;
}

/** „czwartek, 24 grudnia”, a w innym roku z rokiem. */
const dayLine = (at: number, now: Date) => format(at, new Date(at).getFullYear() === now.getFullYear() ? "EEEE, d MMMM" : "EEEE, d MMMM yyyy", { locale: pl });

/**
 * Szczegóły terminu obok listy (2.6, od 1280 px): kiedy, co i jak się powtarza, bez otwierania notatki.
 * „Gotowe” i odkładanie zostają w wierszu listy — drugi komplet tych samych przycisków tylko by mylił.
 */
export function ReminderDetail({ note, group, alert, onOpen, onUpdate }: ReminderDetailProps) {
  const rule = ruleOf(note);
  const until = note.reminderRepeatUntil;
  const at = note.reminder;
  const editable = !note.locked && !note.archived;
  const checklist = note.checklist ?? [];
  const empty = !note.locked && !note.content.trim() && checklist.length === 0;

  return (
    <article aria-label={noteListTitle(note)} className={cn(cardVariant(), "p-5")}>
      <p className={cn("text-xs font-medium", alert ? "text-destructive-ink" : "text-muted-foreground")}>{group}</p>
      {at !== null && (
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2.5">
          <span className={cn("text-3xl text-foreground", note.reminderAllDay ? "font-display" : "font-mono tabular-nums tracking-tight")}>
            {note.reminderAllDay ? "Cały dzień" : clockRange(at, durationOf(note))}
          </span>
          <span className="text-sm text-muted-foreground">{dayLine(at, new Date())}</span>
        </p>
      )}
      <h2 className="title-section mt-3 wrap-anywhere">
        {note.icon && <span className="mr-1.5" aria-hidden>{note.icon}</span>}
        {noteListTitle(note)}
      </h2>

      {(rule.kind !== "none" || !!note.reminderLead) && (
        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
          {rule.kind !== "none" && (
            <li className="flex items-center gap-1.5">
              <Repeat className="size-3.5 shrink-0" aria-hidden />
              {REPEAT_KIND_LABELS[rule.kind]}{until ? `, do ${format(until, "d MMMM yyyy", { locale: pl })}` : ""}
            </li>
          )}
          {!!note.reminderLead && (
            <li className="flex items-center gap-1.5"><BellRing className="size-3.5 shrink-0" aria-hidden />Sygnał {leadShort(note.reminderLead)}</li>
          )}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2 empty:hidden *:mt-0!">
        <LabelBadges labels={note.labels} />
        <PriorityBadge priority={note.priority ?? "none"} />
      </div>

      <div className="mt-4 border-t border-border/60 pt-4 empty:hidden">
        {note.locked && <p className="ui-hint">Treść zobaczysz po otwarciu i odblokowaniu skarbca.</p>}
        {!note.locked && note.content.trim() && <MarkdownRenderer content={note.content} headingOffset={2} inlineImages={false} />}
        {!note.locked && checklist.length > 0 && <ChecklistPreview items={checklist} />}
        {empty && <p className="ui-hint">Notatka nie ma treści.</p>}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" className="gap-1.5 coarse:h-11" onClick={() => onOpen(note.id)}><NotebookText className="size-4" aria-hidden />Otwórz notatkę</Button>
        {editable && (
          <ReminderPicker
            note={note}
            reminder={note.reminder}
            reminderRepeat={note.reminderRepeat}
            reminderRule={note.reminderRule}
            reminderRepeatUntil={note.reminderRepeatUntil}
            reminderAllDay={note.reminderAllDay}
            reminderLead={note.reminderLead}
            onSet={(r, repeat, end, allDay, lead, duration) => onUpdate(note.id, { reminder: r, ...repeatUpdate(repeat), reminderRepeatUntil: end, reminderAllDay: allDay, reminderLead: lead, reminderDuration: duration })}
            trigger={<Button variant="outline" size="sm" className="gap-1.5 coarse:h-11"><CalendarClock className="size-4" aria-hidden />Zmień termin</Button>}
          />
        )}
      </div>
    </article>
  );
}
