import type { ComponentProps } from "react";
import { formatNoteDate } from "@/lib/noteDate";
import { Clock, CornerLeftUp, ExternalLink, Hourglass, Link2, Lock, RotateCcw, Trash } from "lucide-react";
import { inboxAgeDays, inboxAgeLabel, INBOX_STALE_DAYS, isSnoozed } from "@/lib/inbox";
import { formatSnoozeUntil } from "@/lib/reminderTime";
import { format } from "date-fns";
import { pl } from "date-fns/locale";
import type { Note } from "@/hooks/useNotes";
import type { useNoteViewActions } from "@/hooks/NoteViewActionsContext";
import { trashCountdownShort } from "@/lib/trashCountdownLabels";
import type { useTrashCountdown } from "@/hooks/useTrashCountdown";
import { backlinksOf } from "@/lib/wikiLinks";
import { celebrate } from "@/lib/celebrate";
import { repeatUpdate } from "@/lib/reminderRepeat";
import { pluralPl } from "@/lib/plural";
import { parsePastedUrl } from "@/lib/urlTitle";
import { observeClip } from "@/lib/clipObserver";
import { cn } from "@/lib/utils";
import { firstSnippet } from "@/lib/searchHighlight";
import { Marked } from "@/components/SearchMarks";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { ReminderQuickActions } from "./ReminderQuickActions";
import { ChecklistCount, ChecklistPreview } from "./ChecklistEditor";
import { LabelBadges } from "./LabelPicker";
import { durationOf } from "@/lib/reminderDuration";
import { ReminderBadge, ReminderPicker } from "./ReminderPicker";
import { useReminderPassed } from "@/hooks/useReminderPassed";
import { PriorityBadge } from "./PriorityPicker";
import { AttachmentsBadge } from "./AttachmentsBadge";
import { NoteCoverStrip } from "./NoteLookPicker";

type Actions = ReturnType<typeof useNoteViewActions>;

/** Na kaflu jeden link zwrotny i „+N” — pełna lista jest w czytniku. */
const BACKLINKS_SHOWN = 1;

/**
 * Zawartość kafla w trybie podglądu (nie edycji): okładka, tytuł, treść (albo fragment
 * trafienia wyszukiwania), lista zadań, etykiety i terminy, linki zwrotne, podstrony,
 * odliczanie kosza i stopka z datą. Akcje kafla są osobno (`NoteCardActions`).
 */
export function NoteCardBody({
  note,
  isArchived,
  selectable,
  snippet,
  searchTerms,
  knownTitles,
  onWikiClick,
  onUpdate,
  onOpenNote,
  onUnarchive,
  handleChecklistToggle,
  backlinks,
  subpage,
  trashCountdown,
  showReadingTime,
  wordCount,
  readMin,
  reminderActions,
  inboxAge,
}: {
  note: Note;
  isArchived: boolean | undefined;
  /** Widok Terminy — „Gotowe” przy każdym terminie. */
  reminderActions?: boolean;
  /** Skrzynka 4.3: wiek notatki zamiast daty zmiany. */
  inboxAge?: boolean;
  /** Kafel ma zaznaczanie — tytuł zostawia miejsce na pole wyboru. */
  selectable: boolean;
  snippet: ReturnType<typeof firstSnippet>;
  searchTerms: ComponentProps<typeof Marked>["terms"];
  knownTitles: ComponentProps<typeof MarkdownRenderer>["knownTitles"];
  onWikiClick: ComponentProps<typeof MarkdownRenderer>["onWikiClick"];
  handleChecklistToggle: (itemId: string) => void;
  backlinks: ReturnType<typeof backlinksOf>;
  subpage: { parentId?: string | null; parentTitle?: string | null; childCount: number } | undefined;
  trashCountdown: ReturnType<typeof useTrashCountdown>;
  showReadingTime: boolean;
  wordCount: number;
  readMin: number;
} & Pick<Actions, "onUpdate" | "onOpenNote" | "onUnarchive">) {
  // Termin mija w trakcie oglądania listy — przycisk „Gotowe” pojawia się wtedy bez odświeżania.
  const reminderPassed = useReminderPassed(note.reminder ?? 0);
  return (
    <>
              <NoteCoverStrip cover={note.cover} className="-mx-3.5 -mt-3 mb-2.5 w-[calc(100%+1.75rem)] rounded-t-[inherit]" />
              {(note.title || note.icon) && (
                // Prawy margines: tytuł nie wchodzi pod pole zaznaczenia (right-2 + w-6 = 32 px od krawędzi).
                <h3 className={cn("font-display font-semibold text-base leading-snug tracking-[-0.01em] text-foreground mb-1 line-clamp-2 wrap-anywhere", selectable && "pr-5")}>
                  {note.icon && <span className="mr-1.5" aria-hidden>{note.icon}</span>}
                  {parsePastedUrl(note.content) && <ExternalLink className="inline-block size-3.5 mr-1.5 -mt-0.5 text-muted-foreground" aria-label="Zapisany link" />}
                  <Marked text={note.title} terms={searchTerms} />
                  {note.readOnly && <Lock className="inline-block size-3.5 ml-1.5 -mt-0.5 text-muted-foreground" aria-label="Zablokowana do edycji" />}
                  <ChecklistCount items={note.checklist || []} />
                </h3>
              )}
              {/* Pusta notatka: ten sam zastępnik co w tabeli, zamiast kafla z samą datą. */}
              {!note.title && !note.icon && !note.content.trim() && !(note.checklist || []).length && !(note.images || []).length && (
                <p className="font-display text-base leading-snug italic text-muted-foreground mb-1">Bez tytułu</p>
              )}
              {note.content && (
                // Kafel to zapowiedź, nie lektura: 4 linie (na telefonie 3) i zwykła interlinia — pełny tekst jest w czytniku.
                // Plan Notatek 4.2: ostatnia linia gaśnie (`tile-fade`, index.css) zamiast urywać się wielokropkiem w pół zdania.
                // Nagłówki z treści w rozmiarze treści — duże i pogrubione konkurowały z tytułem kafla.
                <div ref={observeClip} className="tile-fade text-foreground/85 [&_p]:leading-normal [&_li]:leading-normal [&_p]:mb-0.5 [&_:is(h1,h2,h3,h4,h5,h6)]:text-[1em]! [&_:is(h1,h2,h3,h4,h5,h6)]:leading-normal! [&_:is(h1,h2,h3,h4,h5,h6)]:m-0! [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold!">
                  {snippet ? (
                    // Szukasz: zamiast początku treści pokazujemy fragment z trafieniem.
                    <p className="text-sm leading-normal">{snippet.before}<mark className="rounded bg-primary/25 px-0.5 text-foreground">{snippet.match}</mark>{snippet.after}</p>
                  ) : (
                    <MarkdownRenderer content={note.content} knownTitles={knownTitles} onWikiClick={onWikiClick} headingOffset={3} inlineImages={false} />
                  )}
                </div>
              )}
              {(note.checklist || []).length > 0 && (
                <ChecklistPreview items={note.checklist} onToggle={handleChecklistToggle} showProgress={!note.title} />
              )}
              {/* Etykiety, przypomnienie i priorytet w jednym rzędzie — każde w osobnej linii robiło z kafla wieżę. */}
              <div className="flex items-center gap-1 flex-wrap mt-1.5 empty:hidden *:mt-0!">
                <LabelBadges labels={note.labels} />
                {onUpdate && !note.trashed && !isArchived && !note.locked ? (
                  <ReminderPicker
                    note={note}
                    reminder={note.reminder}
                    reminderRepeat={note.reminderRepeat}
                    reminderRule={note.reminderRule}
                    reminderRepeatUntil={note.reminderRepeatUntil}
                    reminderAllDay={note.reminderAllDay}
                    reminderLead={note.reminderLead}
                    onSet={(r, repeat, until, allDay, lead, duration) => onUpdate(note.id, { reminder: r, ...repeatUpdate(repeat), reminderRepeatUntil: until, reminderAllDay: allDay, reminderLead: lead, reminderDuration: duration })}
                    trigger={<ReminderBadge interactive reminder={note.reminder} reminderRepeat={note.reminderRepeat} reminderAllDay={note.reminderAllDay} reminderLead={note.reminderLead} duration={durationOf(note)} />}
                  />
                ) : (
                  <ReminderBadge reminder={note.reminder} reminderRepeat={note.reminderRepeat} reminderAllDay={note.reminderAllDay} reminderLead={note.reminderLead} duration={durationOf(note)} />
                )}
                <PriorityBadge priority={note.priority ?? "none"} />
                <AttachmentsBadge attachments={note.attachments} />
              </div>
              {/* Termin: odhaczenie i odłożenie bez otwierania notatki. W Terminach dotyczy każdego terminu (D2), w innych tylko zaległych. */}
              {onUpdate && note.reminder !== null && (reminderActions || reminderPassed) && !note.trashed && !isArchived && !note.locked && (
                <div className="@container mt-2"><ReminderQuickActions note={note} onUpdate={onUpdate} /></div>
              )}
              {backlinks.length > 0 && (
                <div className="mt-1.5 flex items-center gap-1 min-w-0 text-2xs text-muted-foreground" title="Linkują tu">
                  <Link2 className="size-3.5 shrink-0" aria-hidden />
                  <span className="sr-only">Linkują tu:</span>
                  {backlinks.slice(0, BACKLINKS_SHOWN).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onOpenNote?.(b.id); }}
                      className="min-w-0 px-1.5 py-0.5 rounded-full bg-muted hover:bg-primary/10 hover:text-primary-ink truncate transition-colors"
                    >
                      {b.title || "Bez tytułu"}
                    </button>
                  ))}
                  {backlinks.length > BACKLINKS_SHOWN && <span className="shrink-0">+{backlinks.length - BACKLINKS_SHOWN}</span>}
                </div>
              )}
              {subpage && (
                <div className="mt-1.5 flex items-center gap-1.5 min-w-0 text-2xs text-muted-foreground" data-subpage-row="">
                  {subpage.parentId && (
                    <button
                      type="button"
                      title="Notatka nadrzędna"
                      onClick={(e) => { e.stopPropagation(); onOpenNote?.(subpage.parentId!); }}
                      className="flex min-w-0 items-center gap-1 px-1.5 py-0.5 rounded-full bg-muted hover:bg-primary/10 hover:text-primary-ink transition-colors"
                    >
                      <CornerLeftUp className="size-3.5 shrink-0" aria-hidden />
                      <span className="truncate">{subpage.parentTitle || "Bez tytułu"}</span>
                    </button>
                  )}
                  {subpage.childCount > 0 && (
                    <span className="shrink-0">{subpage.childCount} {pluralPl(subpage.childCount, ["podstrona", "podstrony", "podstron"])}</span>
                  )}
                </div>
              )}
              {trashCountdown && (
                <div className="flex flex-wrap items-center gap-1 mt-2">
                  <div title={trashCountdown.label} className={cn(
                    "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-medium whitespace-nowrap",
                    trashCountdown.urgent ? "bg-destructive/15 text-destructive-ink" : "bg-muted text-muted-foreground"
                  )}>
                    <Trash className="size-3.5" />
                    <span className="sr-only">{trashCountdown.label}</span>
                    <span aria-hidden>{trashCountdownShort(trashCountdown.days)}</span>
                  </div>
                  {onUnarchive && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        celebrate(r.left + r.width / 2, r.top + r.height / 2);
                        onUnarchive(note.id);
                      }}
                      className="pressable inline-flex items-center gap-1 px-2 py-0.5 coarse:py-2.5 rounded-full text-2xs font-medium whitespace-nowrap bg-primary/10 text-primary-ink hover:bg-primary/20 transition-colors"
                      title="Przywróć notatkę"
                    >
                      <RotateCcw className="size-3.5" />
                      Przywróć
                    </button>
                  )}
                </div>
              )}
              {/* Liczba słów jest w czytniku — na wąskim kaflu łamała stopkę na trzy linie. */}
              <div className="card-meta flex items-center gap-1.5 mt-1.5 font-mono text-2xs text-muted-foreground whitespace-nowrap">
                {showReadingTime && wordCount > 0 && readMin >= 2 && <><span>~{readMin} min</span><span aria-hidden>·</span></>}
                {inboxAge ? (
                  // Ile notatka czeka na posortowanie; po 14 dniach klepsydra w kolorze akcentu (dyskretny znacznik).
                  <span className={cn("inline-flex items-center gap-1 tabular-nums", inboxAgeDays(note.createdAt) >= INBOX_STALE_DAYS && "text-primary-ink")}
                    title={`Zapisano ${format(new Date(note.createdAt), "d MMM, HH:mm", { locale: pl })}`} data-inbox-age>
                    {inboxAgeDays(note.createdAt) >= INBOX_STALE_DAYS && <><Hourglass className="size-3.5" aria-hidden /><span className="sr-only">Czeka długo: </span></>}
                    {inboxAgeLabel(note.createdAt)}
                  </span>
                ) : note.snoozedUntil && isSnoozed(note) ? (
                  // DZ2: odłożona ze Skrzynki — zamiast daty zmiany mówi, kiedy wróci.
                  <span className="inline-flex items-center gap-1 tabular-nums" data-snoozed>
                    <Clock className="size-3.5" aria-hidden />wraca {formatSnoozeUntil(note.snoozedUntil)}
                  </span>
                ) : (
                  <time dateTime={new Date(note.updatedAt).toISOString()} className="tabular-nums">{formatNoteDate(note.updatedAt)}</time>
                )}
              </div>
    </>
  );
}
