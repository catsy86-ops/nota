import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Bookmark, Clock, Search, X } from "lucide-react";
import { m as motion } from "framer-motion";
import { useLocation } from "react-router-dom";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { spring } from "@/lib/motion";
import { useMotionPref } from "@/hooks/useMotionPref";
import { useNotesContext } from "@/hooks/NotesProvider";
import { useSavedFilters, sameQuery, MAX_FILTER_NAME } from "@/lib/savedFilters";
import { suggestOperators, applySuggestion, emptySuggestions, type Suggestion } from "@/lib/searchSuggest";
import { parseViewRoute } from "@/lib/viewRoute";
import type { View } from "@/lib/types/view";
import { clearRecentSearches, loadRecentSearches, saveRecentSearch } from "@/lib/recentSearches";

interface SearchBarProps {
  value: string;
  onChange: (v: string) => void;
  className?: string;
}

/** Pole mówi, co przeszukuje (2.3): zakres to bieżący widok. Podpowiedzi operatorów są w pustym wyniku, nie w polu. */
const SCOPE: Partial<Record<View, string>> = {
  reminders: "Szukaj terminów",
  inbox: "Szukaj w Skrzynce",
  today: "Szukaj w notatkach z dziś",
  week: "Szukaj w tym tygodniu",
  archive: "Szukaj w Archiwum",
  trash: "Szukaj w Koszu",
  folder: "Szukaj w folderze",
  label: "Szukaj w etykiecie",
};

/** Pauza w pisaniu, po której zapytanie idzie do widoku (filtrowanie 300 kafli na każdy znak blokowało klawiaturę). */
const SEARCH_DEBOUNCE_MS = 150;

export function SearchBar({ value: externalValue, onChange, className }: SearchBarProps) {
  // Własny stan pola: znak pojawia się od razu, a widok przelicza się dopiero po krótkiej pauzie.
  const [value, setValue] = useState(externalValue);
  const sent = useRef(externalValue);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    // Zmiana z zewnątrz (filtr z paska, operator z palety, „wstecz”) — nie nasze opóźnione wysłanie.
    if (externalValue !== sent.current) {
      sent.current = externalValue;
      window.clearTimeout(timer.current);
      setValue(externalValue);
    }
  }, [externalValue]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const commit = (v: string) => {
    window.clearTimeout(timer.current);
    setValue(v);
    sent.current = v;
    onChange(v);
  };
  const typeValue = (v: string) => {
    setValue(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { sent.current = v; onChange(v); }, SEARCH_DEBOUNCE_MS);
  };
  const [focused, setFocused] = useState(false);
  // Widok z adresu, nie z propsa: pole stoi w nagłówku i w treści, a zakres ma być w obu ten sam.
  const scope = SCOPE[parseViewRoute(useLocation().pathname, "").view];
  const { reduced } = useMotionPref();
  const { allLabels, folders } = useNotesContext();
  const { filters, add } = useSavedFilters();
  const listId = useId();

  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  // Indeks podświetlonej podpowiedzi (-1 = brak: Enter zostaje zwykłym Enterem).
  const [active, setActive] = useState(-1);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => { if (saving) nameRef.current?.focus(); }, [saving]);
  // Nowy tekst: bez zaznaczonej podpowiedzi, lista znów widoczna. // Korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie (react-hooks/set-state-in-effect).
  const [seenValue, setSeenValue] = useState(value);
  if (seenValue !== value) {
    setSeenValue(value);
    setActive(-1);
    setDismissed(false);
  }

  const folderNames = useMemo(() => [...new Set(folders.map((f) => f.name))], [folders]);
  // Wspólna historia z paletą poleceń (`recentSearches.ts`); odświeżana przy wejściu w pole.
  const [recent, setRecent] = useState<string[]>(() => loadRecentSearches());
  // Puste pole: ostatnie wyszukiwania i szybkie filtry; z tekstem — operatory i nazwy dla ostatniego słowa.
  const suggestions = useMemo<{ from: number; items: Suggestion[] }>(
    () => (value === "" ? { from: 0, items: emptySuggestions(recent) } : suggestOperators(value, { labels: allLabels, folders: folderNames })),
    [value, allLabels, folderNames, recent],
  );
  const showSuggestions = focused && !dismissed && !saving && suggestions.items.length > 0;
  const canSave = value.trim().length > 0 && !filters.some((f) => sameQuery(f.query, value));

  function pick(i: number) {
    const s = suggestions.items[i];
    if (!s) return;
    if (s.kind === "clear") { clearRecentSearches(); setRecent([]); return; }
    if (s.kind === "recent") { commit(s.insert); return; }
    commit(applySuggestion(value, suggestions.from, s));
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showSuggestions) return;
    const n = suggestions.items.length;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % n); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i <= 0 ? n - 1 : i - 1)); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(active); }
    else if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); pick(active >= 0 ? active : 0); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setDismissed(true); }
  }

  function submitSave(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    add(n, value);
    toast.success(`Zapisano filtr „${n}”`);
    setSaving(false);
    setName("");
  }

  return (
    // Bez `layout`: animacja układu tego pola mierzyła przy każdym znaku wszystkie kafle (projekcja framer-motion).
    // `z-raised`: skala przy fokusie robi z pola osobny kontekst warstw — bez z-index podpowiedzi lądowały pod kaflami.
    <motion.div
      className={cn("relative z-raised w-full max-w-md", className)}
      animate={{ scale: focused && !reduced ? 1.01 : 1 }}
      transition={spring.snap}
    >
      <Search
        className={cn(
          "absolute left-3 top-1/2 -translate-y-1/2 size-4 transition-colors",
          focused ? "text-primary-ink" : "text-muted-foreground"
        )}
      />
      <input autoComplete="off"
        type="search"
        value={value}
        onChange={(e) => typeValue(e.target.value)}
        onFocus={() => { setFocused(true); setRecent(loadRecentSearches()); }}
        onBlur={() => { setFocused(false); setRecent(saveRecentSearch(value)); }}
        onKeyDown={onKeyDown}
        data-notes-search
        placeholder={scope ? `${scope}…` : "Szukaj notatek..."}
        aria-label={scope ?? "Szukaj w notatkach"}
        enterKeyHint="search"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-autocomplete="list"
        aria-controls={showSuggestions ? listId : undefined}
        aria-activedescendant={showSuggestions && active >= 0 ? `${listId}-${active}` : undefined}
        className={cn(
          // Bez natywnego „×” przeglądarki — pole ma własne „Wyczyść wyszukiwanie” (dawniej dwa krzyżyki obok siebie).
          "[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-cancel-button]:hidden",
          "w-full pl-10 py-2.5 rounded-card bg-muted/60 border text-base md:text-sm text-foreground placeholder:text-muted-foreground outline-hidden transition-[border-color,box-shadow,background-color] duration-fast ease-std",
          value ? (canSave ? "pr-18" : "pr-9") : "pr-9",
          focused ? "border-primary/50 ring-2 ring-primary/20 bg-background" : "border-border"
        )}
      />
      {/* M3.1: przyciski zostają w drzewie, `presence-pop` chowa je w CSS (`display: none` po wygaśnięciu).
          Otoczka trzyma położenie, bo `pressable` na przycisku nadpisuje `translate` przy wciśnięciu. */}
      <span data-shown={String(!!value && canSave)} className="presence-pop absolute right-9 top-1/2 -translate-y-1/2 inline-flex">
        <button
          type="button"
          aria-label="Zapisz wyszukiwanie jako filtr"
          aria-expanded={saving}
          title="Zapisz jako filtr"
          onClick={() => setSaving((v) => !v)}
          className="pressable inline-flex text-muted-foreground hover:text-primary-ink"
        >
          <Bookmark className="size-4" />
        </button>
      </span>
      <span data-shown={String(!!value)} className="presence-pop absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex">
        <button
          type="button"
          aria-label="Wyczyść wyszukiwanie"
          onClick={() => { setSaving(false); commit(""); }}
          className="pressable inline-flex text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </span>

      {showSuggestions && (
        <ul
          id={listId}
          role="listbox"
          aria-label={value === "" ? "Ostatnie wyszukiwania i szybkie filtry" : "Podpowiedzi wyszukiwania"}
          className="absolute left-0 right-0 top-full z-dropdown mt-1.5 max-h-64 overflow-y-auto rounded-card border border-border bg-popover p-1 shadow-elevation-3"
        >
          {suggestions.items.map((s, i) => (
            <li
              key={`${s.kind}-${s.label}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // mousedown, nie click: pole nie traci fokusu przed wstawieniem.
              onMouseDown={(e) => { e.preventDefault(); pick(i); }}
              onMouseEnter={() => setActive(i)}
              className={cn(
                "flex cursor-pointer items-baseline gap-2 rounded-field px-3 py-1.5 text-sm coarse:min-h-11 coarse:items-center",
                i === active ? "bg-primary/10 text-primary-ink" : "text-foreground",
                s.kind === "clear" && "mt-1 border-t border-border/60 pt-2 text-xs text-muted-foreground",
              )}
            >
              {s.kind === "recent" && <Clock className="size-3.5 shrink-0 self-center text-muted-foreground" aria-hidden />}
              <span className={cn("truncate", (s.kind === "operator" || s.kind === undefined) && "font-mono")}>{s.label}</span>
              {s.hint && <span className="ml-auto shrink-0 truncate text-xs text-muted-foreground">{s.hint}</span>}
            </li>
          ))}
        </ul>
      )}

      {saving && (
        <form
          onSubmit={submitSave}
          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setSaving(false); } }}
          className="absolute right-0 top-full z-dropdown mt-1.5 w-72 max-w-[90vw] space-y-2 rounded-card border border-border bg-popover p-3 shadow-elevation-3"
        >
          <label className="block section-caps" htmlFor={`${listId}-name`}>
            Nazwa filtra
          </label>
          <input enterKeyHint="search" autoComplete="off"
            id={`${listId}-name`}
            ref={nameRef}
            value={name}
            maxLength={MAX_FILTER_NAME}
            onChange={(e) => setName(e.target.value)}
            placeholder="np. Do zrobienia"
            className="w-full rounded-field border border-border bg-muted/60 px-2.5 py-1.5 text-sm text-foreground outline-hidden focus:ring-2 focus:ring-ring"
          />
          <p className="truncate font-mono text-2xs text-muted-foreground">{value.trim()}</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSaving(false)} className="pressable rounded-field px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted">
              Anuluj
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="pressable rounded-field bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:bg-muted disabled:text-muted-foreground"
            >
              Zapisz filtr
            </button>
          </div>
        </form>
      )}
    </motion.div>
  );
}
