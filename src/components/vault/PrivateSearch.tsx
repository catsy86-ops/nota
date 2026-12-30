import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Marked } from "@/components/SearchMarks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useVault } from "@/hooks/usePrivateNotes";
import { pluralPl } from "@/lib/plural";
import { privateNotes } from "@/lib/privateNotes";
import { privateSearchWords, searchPrivate } from "@/lib/private/search";
import type { Note } from "@/lib/types/note";

/** Tyle trafień rysuje się naraz; przy większej liczbie prosimy o dokładniejsze słowo. */
const HITS_MAX = 20;

interface Props {
  /** Notatki poza koszem; jawne są pomijane. */
  notes: readonly Note[];
  onOpen: (id: string) => void;
}

/**
 * Szukanie w treści notatek prywatnych, w widoku „Prywatne”. Zapytanie i wyniki są wyłącznie w stanie `Field`, a `Field`
 * istnieje tylko przy odblokowanym skarbcu: już faza „locking” go odmontowuje, więc znikają razem z nim. Nie przenosić
 * zapytania do `useViewShell`, `recentSearches`, adresu ani żadnego magazynu.
 */
export function PrivateSearch(props: Props) {
  return useVault().phase === "unlocked" ? <Field {...props} /> : null;
}

function Field({ notes, onOpen }: Props) {
  const { version } = useVault();
  const [query, setQuery] = useState("");
  const locked = notes.filter((n) => n.locked);

  // Notatka zmieniona na innym urządzeniu czeka na odszyfrowanie, a jej kafel może być jeszcze nienarysowany.
  useEffect(() => {
    // Nieczytelnych nie ponawiamy: każda próba podbija `version`, więc kręciłoby się to bez końca.
    for (const n of notes) if (n.locked && !privateNotes.isUndecryptable(n.id)) void privateNotes.ensureDecrypted(n);
  }, [notes, version]);

  if (locked.length === 0) return null;
  // Bez `useMemo`: treść czytamy w chwili rysowania, prosto z pamięci sesji skarbca.
  const hits = searchPrivate(locked.flatMap((n) => { const content = privateNotes.peek(n.id); return content ? [{ id: n.id, content }] : []; }), query);
  const words = privateSearchWords(query);
  const archived = new Set(locked.filter((n) => n.archived).map((n) => n.id));

  return (
    <section aria-label="Szukanie w prywatnych" className="space-y-2" data-testid="private-search">
      <label className="relative block max-w-2xl">
        <span className="sr-only">Szukaj w treści prywatnych</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        {/* `autoComplete="off"`: przeglądarka nie zapamiętuje wpisu ani nie odtwarza pola po przywróceniu karty.
            `spellCheck={false}`: rozszerzona pisownia wysyła tekst na serwer przeglądarki. */}
        <Input type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj w treści prywatnych" className="h-11 pl-9" />
      </label>
      <p role="status" className="ui-hint">
        {words.length === 0 ? "Szukanie działa tylko przy odblokowanym skarbcu i niczego nie zapisuje."
          : hits.length === 0 ? "Brak wyników w notatkach prywatnych."
          : `${hits.length} ${pluralPl(hits.length, ["wynik", "wyniki", "wyników"])}${hits.length > HITS_MAX ? `, widać ${HITS_MAX}. Wpisz dokładniejsze słowo.` : ""}`}
      </p>
      {hits.length > 0 && (
        <ul className="max-w-2xl space-y-2" aria-label="Wyniki w prywatnych">
          {hits.slice(0, HITS_MAX).map((h) => (
            <li key={h.id}>
              <Button type="button" variant="outline" onClick={() => onOpen(h.id)} className="h-auto min-h-11 w-full flex-col items-start gap-0.5 whitespace-normal px-3 py-2 text-left font-normal">
                <span className="w-full truncate font-medium"><Marked text={h.title || "(bez tytułu)"} terms={words} /></span>
                {h.snippet && <span className="ui-hint line-clamp-2 w-full wrap-anywhere"><Marked text={h.snippet} terms={words} /></span>}
                {archived.has(h.id) && <span className="ui-meta">W Archiwum</span>}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
