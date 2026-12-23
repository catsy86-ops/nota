import { Select } from "@/components/ui/select";
import { cardVariant } from "@/components/ui/card";
import { ArrowDown, ArrowUp, Bell, ChevronDown, Columns3, Flag, Pin } from "lucide-react";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { AnimatePresence, m as motion } from "framer-motion";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { useMotionPref } from "@/hooks/useMotionPref";
import { dur, ease } from "@/lib/motion";
import type { Folder, Note } from "@/hooks/useNotes";
import { PRIORITY_COLOR_CLASS, PRIORITY_LABELS } from "@/lib/notePriority";
import { getViewPrefs, setViewPref, setViewSort, useViewPrefs, type SortDir, type SortKey } from "@/lib/viewPrefs";
import { safeHref } from "@/lib/safeUrl";
import {
  filledPropEntries,
  isReadOnlyPropType,
  parsePropInput,
  propDisplayText,
  propValueFor,
  withPropValue,
  type PropDef,
  type PropValue,
} from "@/lib/noteProps";

interface NoteTableProps {
  notes: Note[];
  folders: Folder[];
  sortKey: SortKey;
  sortDir: SortDir;
  /** Skrzynka zapisuje sortowanie osobno (DZ6). */
  inbox?: boolean;
  onOpen: (id: string) => void;
  selectedIds?: Set<string>;
  /** Własne właściwości: kolumna na każde pole. Pusta lista = tabela jak dotąd. */
  propDefs?: PropDef[];
  onUpdate?: (id: string, updates: Partial<Pick<Note, "props">>) => void;
  /** Przyciski obok „Kolumny” (np. „Pola”) — jeden pasek nad tabelą zamiast dwóch wierszy. */
  actions?: ReactNode;
}

/** Kolumny, po których da się sortować — pozostałe nagłówki są tylko opisem. */
const COLUMNS: { key: string; label: string; sort?: SortKey; className?: string }[] = [
  { key: "title", label: "Tytuł", sort: "title" },
  { key: "folder", label: "Folder", className: "hidden md:table-cell" },
  { key: "labels", label: "Etykiety", className: "hidden lg:table-cell" },
  { key: "priority", label: "Priorytet", sort: "priority", className: "hidden sm:table-cell" },
  { key: "reminder", label: "Termin", className: "hidden sm:table-cell" },
  { key: "updated", label: "Zmieniono", sort: "updated" },
];

function noteLabel(n: Note): string {
  if (n.locked) return "Notatka prywatna";
  const first = n.content.split("\n").find((l) => l.trim());
  return n.title.trim() || first?.trim().slice(0, 80) || "Bez tytułu";
}

const CELL_INPUT = "h-8 w-full min-w-0 rounded-control border border-input bg-background px-2 text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/50";

/**
 * Komórka właściwości: edycja na miejscu. Pole tekstowe zapisuje się przy wyjściu
 * (Enter też), Escape cofa. Niepoprawna wartość (np. liczba z literą) nie zapisuje się.
 * Zdarzenia zatrzymane tu, żeby klawisz w komórce nie otwierał notatki wiersza.
 */
export function PropCell({ def, note, onUpdate }: { def: PropDef; note: Note; onUpdate?: NoteTableProps["onUpdate"] }) {
  const value = propValueFor(def, note.props, note);
  const current = propDisplayText(def, value);
  const editable = !!onUpdate && !note.locked && !note.readOnly;
  const label = `${def.name}: ${noteLabel(note)}`;
  const save = (next: PropValue | null) => onUpdate?.(note.id, { props: withPropValue(note.props, def.id, next) });

  // „Utworzono” i „Zmieniono” liczą się z notatki — nie ma czego edytować.
  const readOnly = isReadOnlyPropType(def.type);
  if (!editable || readOnly) {
    if (def.type === "url" && current) {
      return (
        <a href={safeHref(current)} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer"
          onClick={(e) => e.stopPropagation()} className="break-all text-sm text-accent underline underline-offset-2">{current}</a>
      );
    }
    return <span className={cn("text-sm", !current && "text-muted-foreground")}>{current || "—"}</span>;
  }

  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

  if (def.type === "checkbox") {
    return (
      <input
        type="checkbox"
        aria-label={label}
        checked={value === 1}
        onClick={stop}
        onKeyDown={stop}
        onChange={(e) => save(e.target.checked ? 1 : null)}
        className="size-5 accent-primary coarse:h-6 coarse:w-6"
      />
    );
  }

  if (def.type === "multi") {
    const chosen = new Set(typeof value === "string" ? value.split("\n") : []);
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={label} onClick={stop} onKeyDown={stop} className={cn(CELL_INPUT, "flex items-center justify-between gap-1 text-left", !current && "text-muted-foreground")}>
            <span className="truncate">{current || "—"}</span>
            <ChevronDown className="size-3.5 shrink-0" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" onClick={stop}>
          {(def.options ?? []).map((o) => (
            <DropdownMenuCheckboxItem
              key={o}
              checked={chosen.has(o)}
              onSelect={(e) => e.preventDefault()}
              onCheckedChange={(on) => {
                const next = new Set(chosen);
                if (on === true) next.add(o); else next.delete(o);
                // Zapis w kolejności opcji pola — taka sama postać, jaką daje wpis z formularza i import.
                const ordered = (def.options ?? []).filter((x) => next.has(x));
                save(ordered.length ? ordered.join("\n") : null);
              }}
            >
              {o}
            </DropdownMenuCheckboxItem>
          ))}
          {(def.options ?? []).length === 0 && <p className="px-2 py-1.5 ui-hint">Dodaj opcje w „Pola”.</p>}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  if (def.type === "select") {
    return (
      <Select
        aria-label={label}
        value={current}
        onClick={stop}
        onKeyDown={stop}
        onChange={(e) => save(e.target.value || null)}
        className={CELL_INPUT}
      >
        <option value="">—</option>
        {/* Wartość spoza listy (opcję usunięto) nie jest wybieralna, więc pokazujemy jako pustą. */}
        {(def.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
      </Select>
    );
  }

  return (
    <input
      // Klucz = bieżąca wartość: zmiana z innego urządzenia od razu wpada do pola.
      key={current}
      aria-label={label}
      type={def.type === "date" ? "date" : "text"}
      inputMode={def.type === "number" ? "decimal" : def.type === "url" ? "url" : undefined}
      placeholder={def.type === "url" ? "https://…" : undefined}
      defaultValue={current}
      onClick={stop}
      onKeyDown={(e) => {
        stop(e);
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") { e.currentTarget.value = current; e.currentTarget.blur(); }
      }}
      onBlur={(e) => {
        const parsed = parsePropInput(def, e.currentTarget.value);
        if (parsed === undefined) { e.currentTarget.value = current; return; }
        if ((parsed ?? undefined) === value) return;
        save(parsed);
      }}
      className={CELL_INPUT}
    />
  );
}

/**
 * Przegląd wszystkich notatek jako tabela: jeden wiersz = jedna notatka. Nagłówki z
 * sortowaniem korzystają z tych samych preferencji co menu „Sortowanie”. Wiersz otwiera czytnik.
 */
export function NoteTable({ notes, folders, sortKey, sortDir, inbox = false, onOpen, selectedIds, propDefs = [], onUpdate, actions }: NoteTableProps) {
  const folderName = (id: string | null) => (id ? folders.find((f) => f.id === id)?.name ?? "" : "");
  const { reduced } = useMotionPref();
  const rowTransition = reduced ? { duration: 0 } : { duration: dur.base, ease: ease.out };
  const rowExit = reduced ? { duration: 0 } : { duration: dur.fast, ease: ease.in };

  const sortBy = (key: SortKey) => {
    if (sortKey === key) setViewSort(inbox, { dir: sortDir === "asc" ? "desc" : "asc" });
    else setViewSort(inbox, { key, dir: key === "title" || key.startsWith("prop:") ? "asc" : "desc" });
  };

  // Pola właściwości wchodzą przed „Zmieniono” (ostatnia kolumna zostaje na końcu).
  const updatedColumn = COLUMNS[COLUMNS.length - 1];
  const allColumns = [
    ...COLUMNS.slice(0, -1),
    ...propDefs.map((d) => ({ key: `prop:${d.id}`, label: d.name, sort: `prop:${d.id}` as const, className: "hidden md:table-cell" })),
    updatedColumn,
  ];
  // 6.1: „widoczne kolumny”. Tytuł i „Zmieniono” nie chowają się, żeby tabela zawsze miała co pokazać.
  const hidden = new Set(useViewPrefs().tableHidden);
  const columns = allColumns.filter((c) => c.key === "title" || c.key === updatedColumn.key || !hidden.has(c.key));
  const toggleColumn = (key: string, on: boolean) => {
    const next = on ? getViewPrefs().tableHidden.filter((k) => k !== key) : [...getViewPrefs().tableHidden, key];
    setViewPref("tableHidden", next);
  };

  // Menu kolumn: te same klucze co w `allColumns`, zapisane w preferencjach widoku (i w zapisanym widoku).
  const hideable = allColumns.filter((c) => c.key !== "title" && c.key !== updatedColumn.key);
  const chooser = (
    <div className="mb-2 flex justify-end gap-2">
      {actions}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="gap-1.5 coarse:h-11" data-testid="table-columns">
            <Columns3 className="size-3.5" aria-hidden />Kolumny
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Pokaż w tabeli</DropdownMenuLabel>
          {hideable.map((c) => (
            <DropdownMenuCheckboxItem key={c.key} checked={!hidden.has(c.key)} onCheckedChange={(on) => toggleColumn(c.key, on === true)} onSelect={(e) => e.preventDefault()}>
              {c.label}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  return (
    // Jeden element: `main` ma odstęp między dziećmi (gap-stack), a pasek ma przylegać do tabeli.
    <div>
    {chooser}
    <div className={cn(cardVariant(), "overflow-x-auto bg-card/60")}>
      <table className="w-full text-sm" data-note-table>
        <thead>
          <tr className="border-b border-border/60 text-left text-xs text-muted-foreground">
            {columns.map((c) => {
              const sort = "sort" in c ? c.sort : undefined;
              const active = sort !== undefined && sort === sortKey;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
                  className={cn("px-3 py-2 font-semibold", c.className)}
                >
                  {sort ? (
                    <button
                      type="button"
                      onClick={() => sortBy(sort)}
                      className="inline-flex items-center gap-1 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/50 rounded"
                    >
                      {c.label}
                      {active && (sortDir === "asc" ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden />)}
                    </button>
                  ) : c.label}
                </th>
              );
            })}
          </tr>
        </thead>
        {/* Wiersz z kosza albo archiwum gaśnie, a nowy pojawia się łagodnie — bez skoku tabeli.
            Przy ograniczonym ruchu natychmiast (jak w kaflach, `cardMotion.ts`). */}
        <tbody>
          <AnimatePresence initial={false}>
          {notes.map((n) => (
            <motion.tr
              key={n.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: rowTransition }}
              exit={{ opacity: 0, transition: rowExit }}
              data-note-row={n.id}
              tabIndex={0}
              role="button"
              aria-label={`Otwórz notatkę: ${noteLabel(n)}`}
              onClick={() => onOpen(n.id)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(n.id); } }}
              className={cn(
                "cursor-pointer border-b border-border/40 last:border-0 transition-colors duration-fast hover:bg-muted/50",
                "focus-visible:outline-hidden focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50",
                selectedIds?.has(n.id) && "bg-primary/10",
              )}
            >
              {/* Telefon: tytuł bierze resztę szerokości i się skraca — wcześniej 18rem wypychało datę poza ekran. */}
              <td className="px-3 py-2 coarse:py-3 w-full max-w-0 sm:w-auto sm:max-w-72">
                <span className="flex items-center gap-1.5">
                  {n.pinned && <Pin className="size-3.5 shrink-0 text-primary-ink" aria-label="Przypięta" />}
                  {n.icon && <span aria-hidden>{n.icon}</span>}
                  <span className="truncate font-medium">{noteLabel(n)}</span>
                </span>
                {/* Telefon: kolumny pól są schowane, więc wartości idą pod tytuł. */}
                {propDefs.length > 0 && (
                  <span className="md:hidden block truncate text-2xs text-muted-foreground">
                    {filledPropEntries(propDefs, n.props).map(([name, text]) => `${name}: ${text}`).join(" · ")}
                  </span>
                )}
              </td>
              <td className="hidden md:table-cell px-3 py-2 text-muted-foreground truncate max-w-40">{folderName(n.folderId)}</td>
              <td className="hidden lg:table-cell px-3 py-2">
                <span className="flex flex-wrap gap-1">
                  {n.labels.slice(0, 3).map((l) => (
                    <span key={l} className="rounded-full bg-muted px-1.5 text-2xs text-muted-foreground">#{l}</span>
                  ))}
                  {n.labels.length > 3 && <span className="text-2xs text-muted-foreground">+{n.labels.length - 3}</span>}
                </span>
              </td>
              <td className="hidden sm:table-cell px-3 py-2">
                {n.priority !== "none" && (
                  <span className="inline-flex items-center gap-1 text-xs">
                    <Flag className={cn("size-3.5 fill-current", PRIORITY_COLOR_CLASS[n.priority])} aria-hidden />
                    {PRIORITY_LABELS[n.priority]}
                  </span>
                )}
              </td>
              <td className="hidden sm:table-cell px-3 py-2 whitespace-nowrap text-xs text-muted-foreground">
                {n.reminder !== null && (
                  <span className="inline-flex items-center gap-1">
                    <Bell className="size-3.5" aria-hidden />
                    {format(n.reminder, "d MMM, HH:mm", { locale: pl })}
                  </span>
                )}
              </td>
              {propDefs.map((d) => (
                <td key={d.id} className="hidden md:table-cell px-3 py-1.5 align-middle max-w-48">
                  <PropCell def={d} note={n} onUpdate={onUpdate} />
                </td>
              ))}
              <td className="px-3 py-2 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                <span className="sm:hidden">{format(n.updatedAt, "d MMM", { locale: pl })}</span>
                <span className="hidden sm:inline">{format(n.updatedAt, "d MMM yyyy", { locale: pl })}</span>
              </td>
            </motion.tr>
          ))}
          </AnimatePresence>
        </tbody>
      </table>
    </div>
    </div>
  );
}
