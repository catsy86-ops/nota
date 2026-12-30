import { dateDMon } from "@/lib/dateFormat";
import { cardVariant } from "@/components/ui/card";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Archive, BellRing, ChevronDown, ExternalLink, FolderInput, Inbox, ListChecks, Pin, PinOff, Sparkles } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import type { Folder, Note } from "@/hooks/useNotes";
import { toastWithUndo } from "@/lib/undoToast";
import { pushAction } from "@/lib/actionHistory";
import { dayDoneReward } from "@/lib/celebrate";
import { pluralPl } from "@/lib/plural";
import { cn } from "@/lib/utils";
import {
  buildWeeklyReview, closeReviewCycle, dueCycleKey, reviewQueue, snoozeReview, useReviewState,
  type ReviewCategory, type ReviewCategoryKey,
} from "@/lib/weeklyReview";
import type { WalkthroughSummary } from "./ReviewWalkthrough";

const ReviewWalkthrough = lazy(() => import("./ReviewWalkthrough"));

interface WeeklyReviewActions {
  notes: Note[];
  folders: Folder[];
  onOpen: (id: string) => void;
  onTogglePin: (id: string) => void;
  /** Archiwizacja z potwierdzeniem i „Cofnij” (istniejący callback z `useNoteActions`). */
  onArchive: (id: string) => void;
  onMoveToFolder: (id: string, folderId: string | null) => void;
  /** Surowe akcje dla trybu „po kolei” (bez dodatkowego dialogu potwierdzenia). */
  archiveNote: (id: string) => void;
  unarchiveNote: (id: string) => void;
  trashNote: (id: string) => void;
  restoreFromTrash: (id: string) => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const ICONS: Record<ReviewCategoryKey, typeof BellRing> = {
  overdue: BellRing,
  openLists: ListChecks,
  stale: Archive,
  unsorted: FolderInput,
  inbox: Inbox,
};

function detail(key: ReviewCategoryKey, n: Note): string {
  if (key === "overdue" && n.reminder !== null) {
    return `termin: ${dateDMon(new Date(n.reminder))}`;
  }
  const days = Math.max(0, Math.floor((Date.now() - n.updatedAt) / DAY_MS));
  if (key === "openLists") {
    const open = (n.checklist ?? []).filter((i) => !i.checked).length;
    return `${open} ${pluralPl(open, ["pozycja", "pozycje", "pozycji"])} do zrobienia${days > 0 ? ` · ${days} ${pluralPl(days, ["dzień", "dni", "dni"])} bez zmian` : ""}`;
  }
  if (key === "inbox") return `w skrzynce · ${days} ${pluralPl(days, ["dzień", "dni", "dni"])} bez zmian`;
  if (key === "unsorted") return days === 0 ? "bez folderu i etykiet · dziś" : `bez folderu i etykiet · ${days} ${pluralPl(days, ["dzień", "dni", "dni"])} temu`;
  return `${days} ${pluralPl(days, ["dzień", "dni", "dni"])} bez zmian`;
}

const noteName = (n: Note) => n.title.trim() || n.content.trim().replace(/\s+/g, " ").slice(0, 50) || "Bez tytułu";

function FolderMenu({ note, folders, onMove }: { note: Note; folders: Folder[]; onMove: (folderId: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const rows: { folder: Folder; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const f of folders.filter((x) => x.parentId === parent).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
      rows.push({ folder: f, depth });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" aria-label="Przenieś do folderu" title="Przenieś do folderu" variant="ghost" size="icon-sm" className={rowBtn}>
          <FolderInput className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 p-2 max-h-72 overflow-y-auto">
        <p className="ui-hint font-semibold px-2 pb-1">Przenieś do folderu</p>
        {rows.length === 0 && <p className="ui-hint px-2 py-1.5">Nie masz jeszcze folderów.</p>}
        {rows.map(({ folder, depth }) => (
          <button
            key={folder.id}
            type="button"
            disabled={note.folderId === folder.id}
            onClick={() => { onMove(folder.id); setOpen(false); }}
            style={{ paddingLeft: 8 + depth * 14 }}
            className="w-full flex items-center gap-2 py-1.5 pr-2 rounded-field text-sm text-left hover:bg-muted/80 disabled:opacity-50"
          >
            <span aria-hidden>{folder.emoji ?? "📁"}</span>
            <span className="truncate">{folder.name}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

const rowBtn = "text-muted-foreground hover:bg-foreground/5";

function CategoryBlock({ cat, a }: { cat: ReviewCategory; a: WeeklyReviewActions }) {
  const Icon = ICONS[cat.key];
  const more = cat.count - cat.examples.length;
  return (
    <section aria-label={cat.label} data-review-category={cat.key} className="min-w-0">
      <h3 className="flex items-center gap-2 section-caps">
        <Icon className="size-3.5" aria-hidden />
        {cat.label}
        <span className="stamp-tag text-2xs normal-case text-primary-ink" data-testid="review-count">{cat.count}</span>
      </h3>
      <ul className="mt-1.5 divide-y divide-border/50">
        {cat.examples.map((n) => (
          <li key={n.id} className="flex items-center gap-2 py-1.5" data-review-note={n.id}>
            <div className="min-w-0 flex-1">
              <p className="truncate ui-label">{noteName(n)}</p>
              <p className="truncate ui-meta">{detail(cat.key, n)}</p>
            </div>
            <div className="flex items-center shrink-0">
              <Button type="button" aria-label="Otwórz" title="Otwórz" variant="ghost" size="icon-sm" className={rowBtn} onClick={() => a.onOpen(n.id)}>
                <ExternalLink className="size-4" />
              </Button>
              <Button
                type="button"
                aria-label={n.pinned ? "Odepnij" : "Przypnij"}
                title={n.pinned ? "Odepnij" : "Przypnij"}
                variant="ghost" size="icon-sm" className={rowBtn}
                onClick={() => {
                  const was = n.pinned;
                  a.onTogglePin(n.id);
                  toastWithUndo(was ? "Odpięto" : "Przypięto", () => a.onTogglePin(n.id), { description: noteName(n), icon: "📌" });
                }}
              >
                {n.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
              </Button>
              <Button type="button" aria-label="Archiwizuj" title="Archiwizuj" variant="ghost" size="icon-sm" className={rowBtn} onClick={() => a.onArchive(n.id)}>
                <Archive className="size-4" />
              </Button>
              <FolderMenu
                note={n}
                folders={a.folders}
                onMove={(folderId) => {
                  const prev = n.folderId;
                  a.onMoveToFolder(n.id, folderId);
                  toastWithUndo("Przeniesiono do folderu", () => a.onMoveToFolder(n.id, prev), { description: noteName(n), icon: "📁" });
                }}
              />
            </div>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="ui-hint mt-1">…i jeszcze {more}. Przejrzyj je trybem „po kolei”.</p>}
    </section>
  );
}

/**
 * Karta „Przegląd tygodnia” w widoku „Dziś”. Sama decyduje, czy się pokazać:
 * tylko w oknie przeglądu (domyślnie niedziela od 17:00 do poniedziałku do 12:00),
 * gdy jest co przejrzeć i gdy nie została odłożona ani zamknięta.
 */
export function WeeklyReviewCard(a: WeeklyReviewActions) {
  const state = useReviewState();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const cycle = dueCycleKey(now, state);
  const review = useMemo(() => buildWeeklyReview(a.notes, now), [a.notes, now]);
  // U2.4: na telefonie listy zwinięte — zaległe terminy i tak stoją wyżej w Dziś, a karta miała ponad ekran.
  const [open, setOpen] = useState(false);
  const [walking, setWalking] = useState<ReturnType<typeof reviewQueue> | null>(null);

  // Ile pozycji ubyło od największej liczby widzianej w tej sesji (patrz domknięcie niżej).
  // Stan pochodny aktualizowany w renderze (wzorzec z dokumentacji Reacta), nie ref czytany w renderze.
  const [peak, setPeak] = useState(0);
  if (review.total > peak) setPeak(review.total);

  const finish = (withReward: boolean, message: string) => {
    if (!cycle) return;
    closeReviewCycle(cycle);
    if (withReward) dayDoneReward();
    toast.success(message, { id: "weekly-review-done", duration: 3500 });
  };

  // Ostatnia pozycja załatwiona ręcznie: przegląd domknięty sam.
  useEffect(() => {
    if (cycle && review.total === 0 && peak > 0) finish(true, "Przegląd tygodnia domknięty — czysto");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- domknięcie tylko przy zmianie liczby pozycji; `peak` i `finish` czytane w chwili zmiany
  }, [cycle, review.total]);

  // Karta znika po domknięciu, ale dialog „po kolei” musi dokończyć podsumowanie.
  const visible = Boolean(cycle) && review.total > 0;
  const handled = Math.max(0, peak - review.total);

  return (
    <>
      {visible && <section
        aria-label="Przegląd tygodnia"
        data-testid="weekly-review"
        className={cn(
          cardVariant("status", "info"),
          "@container relative border-primary/25 shadow-elevation-1 p-4 sm:p-5 pl-5 sm:pl-6",
        )}
      >
        <header className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <span className="size-9 shrink-0 rounded-card bg-primary/15 text-primary-ink grid place-items-center" aria-hidden>
            <Sparkles className="size-icon-nav" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="title-section">Przegląd tygodnia</h2>
            <p className="ui-hint mt-0.5">
              {review.total} {pluralPl(review.total, ["notatka czeka", "notatki czekają", "notatek czeka"])} na szybki rzut oka.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setWalking(reviewQueue(review))} className="max-sm:w-full coarse:h-11">
            Przejrzyj po kolei
          </Button>
        </header>

        <Button size="sm" variant="ghost" aria-expanded={open} aria-controls="weekly-review-lists" onClick={() => setOpen((o) => !o)} className="mt-2 -ml-2 coarse:h-11 sm:hidden">
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
          {open ? "Zwiń listy" : "Pokaż listy"}
        </Button>
        <div id="weekly-review-lists" className={cn("mt-4 grid gap-5", !open && "max-sm:hidden", review.categories.length > 1 && "@2xl:grid-cols-2")}>
          {review.categories.map((c) => <CategoryBlock key={c.key} cat={c} a={a} />)}
        </div>

        <footer className="mt-4 pt-3 border-t border-dashed border-border flex flex-wrap items-center justify-end gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => { snoozeReview(now); toast("Przypomnimy jutro", { duration: 2500 }); }}
            className="coarse:h-11"
          >
            Przypomnij jutro
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => finish(handled > 0, handled > 0 ? "Przegląd tygodnia domknięty" : "Przegląd pominięty do przyszłego tygodnia")}
            className="coarse:h-11"
          >
            Zamknij na ten tydzień
          </Button>
        </footer>
      </section>}

      {walking && (
        <Suspense fallback={null}>
          <ReviewWalkthrough
            queue={walking}
            onClose={() => setWalking(null)}
            onArchive={(id) => {
              const n = a.notes.find((x) => x.id === id);
              a.archiveNote(id);
              const undo = () => a.unarchiveNote(id);
              pushAction({ kind: "archive", label: n ? noteName(n) : "Notatka", count: 1, noteIds: [id], undo });
              toastWithUndo("Zarchiwizowano", undo, { description: n ? noteName(n) : undefined, icon: "📦" });
            }}
            onTrash={(id) => {
              const n = a.notes.find((x) => x.id === id);
              a.trashNote(id);
              const undo = () => a.restoreFromTrash(id);
              pushAction({ kind: "trash", label: n ? noteName(n) : "Notatka", count: 1, noteIds: [id], undo });
              toastWithUndo("Przeniesiono do kosza", undo, { description: n ? noteName(n) : undefined, icon: "🗑️" });
            }}
            onFinish={(s: WalkthroughSummary) => {
              const acted = s.archived + s.trashed + s.kept > 0;
              finish(acted, "Przegląd tygodnia domknięty");
            }}
          />
        </Suspense>
      )}
    </>
  );
}
