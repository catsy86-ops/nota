import { barFill } from "@/lib/barFill";
import { cardVariant } from "@/components/ui/card";
import { Suspense, useMemo, useState } from "react";
import { Archive, Bell, Clock, PencilLine, Plus, RotateCcw, Trash } from "lucide-react";
import { m } from "framer-motion";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useNotesContext } from "@/hooks/NotesProvider";
import type { Note } from "@/hooks/useNotes";
import { isInboxNote, triageHeadline } from "@/lib/inbox";
import { pluralPl } from "@/lib/plural";
import { cleanLabelPath } from "@/lib/labelTree";
import { requestNotificationPermissionOnIntent } from "@/lib/notificationPermission";
import { reminderFields } from "@/lib/reminderActions";
import { filterTriageChips, hasExact, rankTriageChips, triageQuery, TRIAGE_TOP, type TriageChip } from "@/lib/triageChips";
import { QuickReminderInput } from "@/components/QuickReminderInput";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { tween } from "@/lib/motion";
import { useImageUrl } from "@/hooks/useImageUrl";
import { SnoozeUntilDialog } from "@/components/SnoozeUntilDialog";
import { SortedStamp } from "@/components/SortedStamp";
import { useFeatureFlags } from "@/lib/featureFlags";
import { lazyOptional } from "@/lib/lazyOptional";

// Faza 9: podpowiedź folderu i etykiety z podobnych notatek — tylko przy fladze `meaningSearch`.
const TriageSuggest = lazyOptional(() => import("@/components/TriageSuggest"));
// A-1 planu końcowego: pary prawie identycznych notatek do scalenia — też tylko przy `meaningSearch`.
const InboxDuplicates = lazyOptional(() => import("@/components/InboxDuplicates"));

interface InboxTriageProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 3.2: „Otwórz notatkę” — zamyka okno i otwiera notatkę w edytorze. */
  onOpenNote?: (id: string) => void;
}


/** Skrót 1–9 dotyczy pierwszych dziewięciu widocznych chipów (najczęściej używane, 3.1). */
const SHORTCUT_COUNT = TRIAGE_TOP;

type Chip = TriageChip;
/** DZ3: skróty akcji — pierwsza litera nazwy na przycisku (D = „dalej”, czyli Zostaw). */
function Key({ k }: { k: string }) {
  return <kbd className="font-mono text-2xs text-muted-foreground coarse:hidden" aria-hidden>{k}</kbd>;
}

const chipKey = (c: Chip) => (c.kind === "folder" ? `f-${c.id}` : `l-${c.label}`);

/** Szybkie terminy „Przypomnij…” (3.4): dziś 18:00 (tylko przed 18:00) i jutro 9:00. */
function quickReminders(now: Date): { label: string; at: number }[] {
  const evening = new Date(now);
  evening.setHours(18, 0, 0, 0);
  const morning = new Date(now);
  morning.setDate(morning.getDate() + 1);
  morning.setHours(9, 0, 0, 0);
  return [
    ...(now.getTime() < evening.getTime() ? [{ label: "Dziś 18:00", at: evening.getTime() }] : []),
    { label: "Jutro 9:00", at: morning.getTime() },
  ];
}

/** 4.6: okładka karty — pierwsze zdjęcie notatki (bez zdjęcia na tym urządzeniu nic nie rysujemy). */
function TriageCover({ imageRef }: { imageRef: string }) {
  const url = useImageUrl(imageRef, "lg");
  if (!url) return null;
  return <img src={url} alt="" decoding="async" className="-mx-4 -mt-4 mb-3 h-36 w-[calc(100%+2rem)] max-w-none rounded-t-[inherit] bg-muted object-cover" />;
}

interface UndoStep {
  /** Cofa jedną akcję (przywraca notatkę do poprzedniego stanu). */
  undo: () => void;
  /** Indeks w kolejce, do którego wraca okno po cofnięciu. */
  index: number;
}

/**
 * Tryb porządkowania Skrzynki: notatka po notatce. Foldery i etykiety przenoszą notatkę z Skrzynki
 * (reguła `isInboxNote`), Archiwizuj i Kosz też, „Zostaw” przechodzi dalej bez zmian. Kolejka jest
 * zamrożona na otwarcie okna, więc notatka znika z ekranu dopiero po własnej akcji.
 */
export function InboxTriage({ open, onOpenChange, onOpenNote }: InboxTriageProps) {
  const { notes, folders, allLabels, updateNote, archiveNote, unarchiveNote, trashNote, restoreFromTrash, addFolder, addLabel: createLabel } = useNotesContext();
  const meaningOn = useFeatureFlags().meaningSearch;
  // Kolejka zamrożona przy otwarciu: akcja usuwa notatkę z Skrzynki, ale nie zmienia listy pod spodem.
  const [queue, setQueue] = useState<Note[]>([]);
  const [index, setIndex] = useState(0);
  const [undoStack, setUndoStack] = useState<UndoStep[]>([]);
  // Przesunięcie karty tylko na dotyku; myszą karta stoi w miejscu (przyciski wystarczają).
  const [coarse] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches);

  // 3.1: kolejność wg użycia zamrożona przy otwarciu (skróty 1–9 nie skaczą po każdej akcji);
  // folder albo etykieta dodane w trakcie idą na koniec.
  const [order, setOrder] = useState<Map<string, number>>(new Map());
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const baseChips = useMemo<Chip[]>(() => [
    ...folders.map((f) => ({ kind: "folder" as const, id: f.id, label: f.name })),
    ...allLabels.map((l) => ({ kind: "label" as const, label: l })),
  ], [folders, allLabels]);
  const chips = useMemo(() => [...baseChips].sort((a, b) => (order.get(chipKey(a)) ?? Infinity) - (order.get(chipKey(b)) ?? Infinity)), [baseChips, order]);
  const filtered = useMemo(() => filterTriageChips(chips, query), [chips, query]);
  const q = triageQuery(query);
  const visible = q ? filtered : showAll ? chips : chips.slice(0, TRIAGE_TOP);
  const hidden = q ? 0 : chips.length - visible.length;
  const newFolder = q && !hasExact(chips, q, "folder") ? q : null;
  const cleanQ = q ? cleanLabelPath(q) : "";
  const newLabel = cleanQ && !hasExact(chips, cleanQ, "label") ? cleanQ : null;

  // Kolejka i stos cofania liczone przy każdym otwarciu (rodzic otwiera okno ustawiając `open`).
  // Tylko przy otwarciu: zmiany notatek w trakcie porządkowania nie przebudowują kolejki. // Korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie (react-hooks/set-state-in-effect).
  const [wasOpen, setWasOpen] = useState(false);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setQueue(notes.filter(isInboxNote));
      setIndex(0);
      setUndoStack([]);
      setOrder(new Map(rankTriageChips(baseChips, notes).map((c, i) => [chipKey(c), i])));
    }
  }

  const current = queue[index];
  const done = queue.length > 0 && index >= queue.length;
  const position = Math.min(index + 1, queue.length);
  // Ile notatek jest teraz w Skrzynce (ta sama reguła co licznik i pieczątka) — od tego zależy tekst na końcu.
  const left = notes.filter(isInboxNote).length;
  const doneText = left > 0
    ? `Gotowe — w skrzynce ${pluralPl(left, ["została", "zostały", "zostało"])} ${left} ${pluralPl(left, ["notatka", "notatki", "notatek"])}.`
    : "Gotowe — skrzynka opróżniona.";

  // Filtr i panel terminu dotyczą jednej notatki — przy następnej zaczynamy od czysta.
  // Następna notatka: czyste wyszukiwanie i zwinięte pola. // Korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie (react-hooks/set-state-in-effect).
  const [seenIndex, setSeenIndex] = useState(index);
  if (seenIndex !== index) {
    setSeenIndex(index);
    setQuery("");
    setShowAll(false);
    setReminderOpen(false);
  }

  function advance(undo: () => void) {
    setUndoStack((s) => [...s, { undo, index }]);
    setIndex((i) => i + 1);
  }

  function assignFolder(folderId: string) {
    if (!current) return;
    const id = current.id;
    const prev = { folderId: current.folderId };
    updateNote(id, { folderId });
    advance(() => updateNote(id, prev));
  }

  function tagLabel(label: string) {
    if (!current) return;
    const id = current.id;
    const prevLabels = current.labels;
    updateNote(id, { labels: [...prevLabels.filter((l) => l !== label), label] });
    advance(() => updateNote(id, { labels: prevLabels }));
  }

  function archive() {
    if (!current) return;
    const id = current.id;
    archiveNote(id);
    advance(() => unarchiveNote(id));
  }

  function trash() {
    if (!current) return;
    const id = current.id;
    trashNote(id);
    advance(() => restoreFromTrash(id));
  }

  /** S-1 „Odłóż”: notatka znika ze Skrzynki do północy wskazanego dnia; „Cofnij” zdejmuje odłożenie. */
  function snooze(days: number) {
    const until = new Date();
    until.setDate(until.getDate() + days);
    until.setHours(0, 0, 0, 0);
    snoozeTo(until.getTime());
  }

  /** DZ2 „Odłóż do…”: wybrana chwila z tego samego parsera co terminy. */
  function snoozeTo(at: number) {
    if (!current) return;
    const id = current.id;
    const prev = current.snoozedUntil ?? 0;
    updateNote(id, { snoozedUntil: at });
    advance(() => updateNote(id, { snoozedUntil: prev }));
  }

  function leave() {
    if (!current) return;
    // Notatka się nie zmienia, więc „Cofnij” tylko wraca do niej w kolejce.
    advance(() => {});
  }

  function undo() {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    last.undo();
    setUndoStack((s) => s.slice(0, -1));
    setIndex(last.index);
  }

  function chooseChip(chip: Chip) {
    if (chip.kind === "folder") assignFolder(chip.id);
    else tagLabel(chip.label);
  }

  /** 3.1: „Nowy folder „…”” — tworzy folder i od razu przenosi do niego notatkę. */
  function chooseNewFolder(name: string) {
    assignFolder(addFolder(name));
  }

  function chooseNewLabel(label: string) {
    createLabel(label);
    tagLabel(label);
  }

  /** 3.4: termin z porządkowania. Notatka z terminem wychodzi ze Skrzynki (DZ1, reguła `isInboxNote`), kolejka idzie dalej. */
  function remind(at: number) {
    if (!current) return;
    const id = current.id;
    // Cała migawka terminu: nowy termin czyści m.in. `reminderBase`, więc Cofnij musi je przywrócić.
    const prev = reminderFields(current);
    updateNote(id, { reminder: at });
    requestNotificationPermissionOnIntent();
    advance(() => updateNote(id, prev));
  }

  // Skróty 1–9 i litery (DZ3) działają tylko w otwartym oknie, a nie w polu tekstowym.
  function onKeyDown(e: React.KeyboardEvent) {
    // Zdarzenia z „Odłóż do…” dochodzą tu przez drzewo Reacta, choć okno stoi w osobnym portalu.
    if (snoozeOpen) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "z") {
      // Okno ma własny stos: bez zatrzymania zdarzenia cofnęłaby się też ostatnia akcja aplikacji.
      e.preventDefault();
      e.stopPropagation();
      undo();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const actions: Record<string, () => void> = { a: archive, k: trash, j: () => snooze(1), d: leave, r: () => setReminderOpen((o) => !o) };
    const act = current ? actions[e.key.toLowerCase()] : undefined;
    if (act) { e.preventDefault(); act(); return; }
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= Math.min(SHORTCUT_COUNT, visible.length)) {
      e.preventDefault();
      chooseChip(visible[n - 1]);
    }
  }

  const { title, preview } = current ? triageHeadline(current) : { title: "", preview: "" };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" onKeyDown={onKeyDown} aria-describedby="inbox-triage-desc">
        <DialogHeader>
          <DialogTitle>Porządkowanie skrzynki</DialogTitle>
          <DialogDescription id="inbox-triage-desc" className="text-xs tabular-nums">
            {queue.length === 0 ? "Skrzynka jest pusta." : done ? doneText : `${position} z ${queue.length}`}
          </DialogDescription>
          {/* 4.6: postęp jako pasek — ile notatek już za nami. */}
          {queue.length > 0 && (
            <div role="progressbar" aria-label="Postęp porządkowania" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={Math.min(index, queue.length)}
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-transform duration-(--dur-base) ease-out motion-reduce:transition-none" style={barFill((Math.min(index, queue.length) / queue.length) * 100)} />
            </div>
          )}
        </DialogHeader>

        {meaningOn && queue.length > 0 && (
          <Suspense fallback={null}><InboxDuplicates notes={queue} /></Suspense>
        )}

        {current && !done && (
          <div className="space-y-4 pt-2">
            {/* 4.6: każda notatka to nowa karta — wjeżdża z prawej (przy ograniczonym ruchu MotionConfig ją wycisza). */}
            <m.div
              key={current.id}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0, transition: tween.enter }}
              className={cn(cardVariant(), "overflow-hidden p-4 note-shadow")}
              drag={coarse ? "x" : false}
              dragDirectionLock
              dragElastic={0.25}
              dragConstraints={{ left: -160, right: 160 }}
              dragSnapToOrigin
              style={coarse ? { touchAction: "pan-y" } : undefined}
              onDragEnd={(_, info: { offset: { x: number }; velocity: { x: number } }) => {
                // Próg jak przy kaflach: 110 px, a 60 px przy szybkim ruchu. W lewo archiwizuje, w prawo zostawia.
                const threshold = Math.abs(info.velocity.x) > 500 ? 60 : 110;
                if (info.offset.x < -threshold) { haptic("tap"); archive(); }
                else if (info.offset.x > threshold) { haptic("tap"); leave(); }
              }}
            >
              {current.images[0] && <TriageCover imageRef={current.images[0]} />}
              <p className="font-display font-semibold text-lg leading-snug wrap-anywhere">{title}</p>
              {preview && <p className="mt-1 line-clamp-6 text-sm text-muted-foreground whitespace-pre-line wrap-anywhere">{preview}</p>}
            </m.div>
            {coarse && <p className="ui-hint -mt-2">Przesuń w lewo: archiwizuj. W prawo: zostaw.</p>}

            <div className="space-y-2">
              {meaningOn && (
                <Suspense fallback={null}>
                  <TriageSuggest key={current.id} note={current} onFolder={assignFolder} onLabel={tagLabel} />
                </Suspense>
              )}
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  if (q && filtered[0]) chooseChip(filtered[0]);
                  else if (newLabel) chooseNewLabel(newLabel);
                }}
                placeholder="Folder lub etykieta…"
                aria-label="Szukaj folderu lub etykiety"
                className="h-9 w-full rounded-field border border-border bg-background px-3 text-base outline-hidden placeholder:text-muted-foreground focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm"
              />
              <div role="group" aria-label="Przenieś do folderu lub nadaj etykietę" className="flex flex-wrap gap-1.5">
                {visible.map((chip, i) => {
                  const shortcut = i < SHORTCUT_COUNT ? String(i + 1) : null;
                  return (
                    <Button
                      key={chipKey(chip)}
                      type="button"
                      variant="outline"
                      size="sm"
                      className={cn("coarse:h-11 gap-1.5", chip.kind === "label" && "border-dashed")}
                      onClick={() => chooseChip(chip)}
                      aria-keyshortcuts={shortcut ?? undefined}
                    >
                      {shortcut && <kbd className="font-mono text-2xs text-muted-foreground" aria-hidden>{shortcut}</kbd>}
                      {chip.kind === "label" ? `#${chip.label}` : chip.label}
                    </Button>
                  );
                })}
                {hidden > 0 && (
                  <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={() => setShowAll(true)}>
                    Więcej ({hidden})
                  </Button>
                )}
                {newFolder && (
                  <Button type="button" variant="ghost" size="sm" className="coarse:h-11 gap-1.5" onClick={() => chooseNewFolder(newFolder)}>
                    <Plus className="size-4" aria-hidden /> Nowy folder „{newFolder}”
                  </Button>
                )}
                {newLabel && (
                  <Button type="button" variant="ghost" size="sm" className="coarse:h-11 gap-1.5" onClick={() => chooseNewLabel(newLabel)}>
                    <Plus className="size-4" aria-hidden /> Nowa etykieta #{newLabel}
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-3">
              <Button type="button" variant="ghost" size="sm" className="coarse:h-11 gap-1.5" onClick={archive} aria-keyshortcuts="a">
                <Archive className="size-4" aria-hidden /> Archiwizuj <Key k="A" />
              </Button>
              <Button type="button" variant="ghost" size="sm" className="coarse:h-11 gap-1.5 text-destructive-ink" onClick={trash} aria-keyshortcuts="k">
                <Trash className="size-4" aria-hidden /> Kosz <Key k="K" />
              </Button>
              <Button type="button" variant="ghost" size="sm" className="coarse:h-11 gap-1.5" onClick={() => snooze(1)} aria-keyshortcuts="j">
                <Clock className="size-4" aria-hidden /> Jutro <Key k="J" />
              </Button>
              <Button type="button" variant="ghost" size="sm" className="coarse:h-11 gap-1.5" onClick={() => snooze(7)}>
                <Clock className="size-4" aria-hidden /> Za tydzień
              </Button>
              <Button type="button" variant="ghost" size="sm" className="coarse:h-11 gap-1.5" onClick={() => setSnoozeOpen(true)}>
                <Clock className="size-4" aria-hidden /> Odłóż do…
              </Button>
              <Button type="button" variant="ghost" size="sm" className="coarse:h-11 gap-1.5" aria-expanded={reminderOpen} aria-keyshortcuts="r" onClick={() => setReminderOpen((o) => !o)}>
                <Bell className="size-4" aria-hidden /> Przypomnij… <Key k="R" />
              </Button>
              <Button type="button" variant="ghost" size="sm" className="coarse:h-11 gap-1.5" onClick={leave} aria-keyshortcuts="d">
                Zostaw w skrzynce <Key k="D" />
              </Button>
              {onOpenNote && (
                <Button type="button" variant="ghost" size="sm" className="coarse:h-11 gap-1.5" onClick={() => { const id = current.id; onOpenChange(false); onOpenNote(id); }}>
                  <PencilLine className="size-4" aria-hidden /> Otwórz notatkę
                </Button>
              )}
              <Button type="button" variant="ghost" size="sm" className="coarse:h-11 gap-1.5 ml-auto" onClick={undo} disabled={undoStack.length === 0} aria-keyshortcuts="Control+Z">
                <RotateCcw className="size-4" aria-hidden /> Cofnij
              </Button>
            </div>
            {reminderOpen && (
              <div role="group" aria-label="Termin przypomnienia" className={cn(cardVariant("inset"), "space-y-2 p-3")}>
                <div className="flex flex-wrap gap-1.5">
                  {quickReminders(new Date()).map((r) => (
                    <Button key={r.label} type="button" variant="outline" size="sm" className="coarse:h-11" onClick={() => remind(r.at)}>{r.label}</Button>
                  ))}
                </div>
                <QuickReminderInput onParsed={(d) => remind(d.getTime())} />
                <p className="ui-hint">Notatka z terminem wychodzi ze Skrzynki. Znajdziesz ją w Terminach.</p>
              </div>
            )}
          </div>
        )}

        <SnoozeUntilDialog open={snoozeOpen} onOpenChange={setSnoozeOpen} onPick={snoozeTo} effect="Do tego czasu notatki nie będzie w Skrzynce." />

        {done && (
          <div className="space-y-3 pt-2">
            {/* 4.4: pieczątka, gdy Skrzynka naprawdę jest pusta („Zostaw” zostawia notatki — wtedy bez pieczątki). */}
            {left === 0 && <SortedStamp />}
            <p className="text-sm text-muted-foreground">
              {left > 0
                ? "Notatka wychodzi ze skrzynki, gdy dostanie folder, etykietę albo termin."
                : "Wszystko, co było w skrzynce, ma już folder, etykietę, termin albo zostało zarchiwizowane."}
            </p>
            {undoStack.length > 0 && (
              <Button type="button" variant="outline" size="sm" className="coarse:h-11 gap-1.5" onClick={undo}>
                <RotateCcw className="size-4" aria-hidden /> Cofnij ostatnią akcję
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
