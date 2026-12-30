import { Archive, BellRing, CalendarClock, CalendarDays, CalendarRange, HardHat, History, Repeat, type LucideIcon } from "lucide-react";
import type { Note } from "@/hooks/useNotes";
import { ReminderQuickActions } from "@/components/ReminderQuickActions";
import { durationOf, endSuffix } from "@/lib/reminderDuration";
import { formatReminderShort } from "@/lib/reminderTime";
import { noteListTitle } from "@/lib/noteListTitle";
import { REPEAT_KIND_LABELS, ruleOf } from "@/lib/reminderRepeat";
import { cn } from "@/lib/utils";

interface ReminderListGroup {
  key: string;
  label: string;
  notes: Note[];
  tone?: "alert" | "default";
}

interface ReminderListGroupsProps {
  groups: ReminderListGroup[];
  onOpen: (id: string) => void;
  onUpdate: (id: string, patch: Partial<Pick<Note, "reminder" | "reminderDay" | "reminderBase" | "reminderRepeatUntil">>) => void;
  /** Panel szczegółów obok (2.6): kliknięcie i fokus wybierają wiersz, a Enter i dwuklik otwierają notatkę. */
  onSelect?: (id: string) => void;
  selectedId?: string;
}

/**
 * Terminy jako lista (2.6, widok „Lista”): wiersz jak na Dziś — tytuł, termin w mono, odznaka serii,
 * akcje przy terminie. Grupy i kolejność dostaje od rodzica (`groupReminders`).
 */
/** 4.3: ikona i kropka stanu przy nagłówku grupy (kolejność grup ustala `groupReminders`). */
const GROUP_ICON: Record<string, LucideIcon> = {
  overdue: BellRing, missed: History, today: CalendarDays, week: CalendarRange, later: CalendarClock, archive: Archive, work: HardHat,
};
const dotClass = (g: ReminderListGroup) =>
  g.tone === "alert" || g.key === "overdue" || g.key === "missed" ? "bg-destructive" : g.key === "today" ? "bg-primary" : "bg-muted-foreground/50";

export function ReminderListGroups({ groups, onOpen, onUpdate, onSelect, selectedId }: ReminderListGroupsProps) {
  return (
    <div className="space-y-5" data-reminders-list>
      {groups.map((g) => (
        <section key={g.key} data-reminders-list-group={g.key} aria-label={g.label}>
          <h2 className={cn("mb-1.5 flex items-center gap-1.5 text-xs font-medium", g.tone === "alert" ? "text-destructive-ink" : "text-muted-foreground")}>
            <span className={cn("size-1.5 shrink-0 rounded-full", dotClass(g))} aria-hidden />
            {(() => { const Icon = GROUP_ICON[g.key] ?? CalendarClock; return <Icon className="size-3.5 shrink-0" aria-hidden />; })()}
            {g.label}
            <span className="stamp-tag tabular-nums normal-case tracking-normal">{g.notes.length}</span>
          </h2>
          <ul className="divide-y divide-border/50 rounded-card border border-border/70 bg-card">
            {g.notes.map((n) => (
              // `data-note-id-wrap`: po „Gotowe” fokus przechodzi na sąsiedni termin (`ReminderQuickActions`).
              <li key={n.id} data-note-id-wrap={n.id} className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1 coarse:py-2 transition-colors first:rounded-t-card last:rounded-b-card", n.id === selectedId && "bg-primary/10")}>
                <button
                  type="button"
                  aria-current={n.id === selectedId || undefined}
                  onClick={() => (onSelect ?? onOpen)(n.id)}
                  onFocus={onSelect && (() => onSelect(n.id))}
                  onDoubleClick={onSelect && (() => onOpen(n.id))}
                  onKeyDown={onSelect && ((e) => { if (e.key === "Enter") { e.preventDefault(); onOpen(n.id); } })}
                  className="pressable flex min-w-0 flex-1 basis-48 items-center gap-2 text-left min-h-8 coarse:min-h-11">
                  <span className="min-w-0 flex-1 truncate text-sm">{noteListTitle(n)}</span>
                  {ruleOf(n).kind !== "none" && (
                    <span className="inline-flex shrink-0 items-center gap-1 text-2xs text-muted-foreground" title={REPEAT_KIND_LABELS[ruleOf(n).kind]}>
                      <Repeat className="size-3.5" aria-hidden />
                      <span className="sr-only">Seria: {REPEAT_KIND_LABELS[ruleOf(n).kind].toLowerCase()}</span>
                    </span>
                  )}
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                    {n.reminder !== null ? formatReminderShort(n.reminder) + endSuffix(n.reminder, durationOf(n)) : ""}
                  </span>
                </button>
                <ReminderQuickActions note={n} onUpdate={onUpdate} className="ml-auto shrink-0 justify-end" />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
