import { useId, useState } from "react";
import { StatusPanel } from "@/components/StatusPanel";
import { ChevronDown, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { amountText } from "@/lib/debts/hideAmounts";
import { avatarHue, initialOf, debtSide, repaidShare, searchPeople, type PersonDebts } from "@/lib/debts/model";
import { cardVariant } from "@/components/ui/card";
import { overdueFirst } from "@/lib/debts/overdue";
import { dniPl } from "@/lib/plural";

/** Pole szukania jest nad dłuższą listą (2.5): powyżej tylu osób albo tylu wpisów (kilka osób z długą historią). */
const SEARCH_FROM = 8;
const SEARCH_FROM_ENTRIES = 20;

export function People({ people, overdue, onOpen, hidden, onStart }: { people: PersonDebts[]; /** Dni po terminie według klucza osoby (DL2). */ overdue: ReadonlyMap<string, number>; onOpen: (key: string) => void; hidden: boolean; onStart?: () => void }) {
  const [query, setQuery] = useState("");
  const [showSettled, setShowSettled] = useState(false);
  const settledId = useId();
  if (people.length === 0) {
    return (
      // Ten sam pusty stan co w innych działach (`StatusPanel`, nowy plan 2.5), z własnym szkicem portfela.
      <div data-testid="debts-empty">
        <StatusPanel size="inline" art={<EmptySketch />} className="p-8"
          title="Jeszcze nikogo tu nie ma"
          description="Zapisz pierwszą pożyczkę — od razu zobaczysz, kto ile jest winien."
          actions={onStart && <Button className="h-11 gap-2" onClick={onStart}><Plus className="size-4" aria-hidden />Dodaj pierwszy wpis</Button>} />
      </div>
    );
  }
  // 2.5: szukanie przy dłuższej liście; wynik obejmuje też rozliczonych (bez zwijania).
  const q = query.trim();
  const hits = searchPeople(people, q);
  const found = hits.map((h) => h.person);
  const notes = new Map(hits.flatMap((h) => (h.entry ? [[h.person.key, h.entry.note] as const] : [])));
  // Z wpisanym tekstem pole zostaje, choćby lista właśnie się skróciła — inaczej filtru nie dałoby się zdjąć.
  const searchable = query !== "" || people.length > SEARCH_FROM || people.reduce((n, p) => n + p.entries.length, 0) > SEARCH_FROM_ENTRIES;
  const active = overdueFirst(found.filter((p) => p.balance !== 0), overdue);
  const settled = found.filter((p) => p.balance === 0);
  return (
    <div className="space-y-2">
      {searchable && (
        <label className="relative block">
          <span className="sr-only">Szukaj osoby albo opisu</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj osoby albo opisu" className="h-11 pl-9" />
        </label>
      )}
      {q && found.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground" role="status">Brak wyników. Sprawdź imię albo opis.</p>}
      {active.length > 0 && <PersonList people={active} notes={notes} overdue={overdue} onOpen={onOpen} hidden={hidden} label="Osoby i salda" />}
      {settled.length > 0 && (q ? (
        <PersonList people={settled} notes={notes} onOpen={onOpen} hidden={hidden} label="Rozliczeni" />
      ) : (
        // 2.4: rozliczeni na dole, domyślnie zwinięci.
        <div className="pt-2">
          <button
            type="button"
            aria-expanded={showSettled}
            aria-controls={settledId}
            onClick={() => setShowSettled((v) => !v)}
            className="pressable inline-flex items-center gap-1.5 rounded-field px-2 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground coarse:min-h-11"
          >
            <ChevronDown className={cn("size-4 transition-transform motion-reduce:transition-none", showSettled && "rotate-180")} aria-hidden />
            Rozliczeni ({settled.length})
          </button>
          <div id={settledId} hidden={!showSettled} className="mt-2">
            <PersonList people={settled} onOpen={onOpen} hidden={hidden} label="Rozliczeni" />
          </div>
        </div>
      ))}
    </div>
  );
}

function PersonList({ people, notes, overdue, onOpen, hidden, label }: { people: PersonDebts[]; /** Opis wpisu, po którym znaleziono osobę. */ notes?: ReadonlyMap<string, string>; overdue?: ReadonlyMap<string, number>; onOpen: (key: string) => void; hidden: boolean; label: string }) {
  return (
    <ul className="space-y-2" aria-label={label}>
      {people.map((p) => {
        // 1.3: pasek strony winnej — także przy samym „Pożyczyłem od”.
        const { side } = debtSide(p.entries);
        const share = repaidShare(p.entries);
        const settled = p.balance === 0;
        const late = overdue?.get(p.key) ?? 0;
        return (
          <li key={p.key}>
            <button
              type="button"
              onClick={() => onOpen(p.key)}
              className={cn(cardVariant("interactive"), "group w-full p-card text-left")}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="debt-avatar grid size-8 shrink-0 place-items-center rounded-full font-display text-sm font-bold" data-avatar={avatarHue(p.name)} aria-hidden>{initialOf(p.name)}</span>
                  <span className="font-display text-base font-semibold truncate">{p.name}</span>
                </span>
                {settled ? (
                  <span className="shrink-0 rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-medium text-success-ink">Rozliczone</span>
                ) : (
                  <span className={cn("shrink-0 font-mono text-base font-semibold tabular-nums", p.balance > 0 ? "text-success-ink" : "text-warning-ink")}>
                    {p.balance > 0 ? amountText(p.balance, hidden) : `− ${amountText(-p.balance, hidden)}`}
                  </span>
                )}
              </div>
              {notes?.has(p.key) && <p className="ui-hint mt-1 truncate">Opis: {notes.get(p.key)}</p>}
              <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
                <span className="shrink-0">{settled ? "Oddane w całości" : p.balance > 0 ? "Do oddania" : "Twój dług"}</span>
                {late > 0 && (
                  <span className="shrink-0 rounded-full bg-warning/15 px-2 py-0.5 font-medium text-warning-ink" data-testid="debt-overdue">
                    {dniPl(late)} po terminie
                  </span>
                )}
                {side > 0 && (
                  <div className="debt-bar h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="img" aria-label={`Oddano ${share}% z ${amountText(side, hidden)}`}>
                    <div className={cn("debt-bar-fill h-full rounded-full", p.balance < 0 ? "bg-warning" : "bg-success")} style={{ width: `${share}%` }} />
                  </div>
                )}
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** 4.4: portfel i moneta kreską — rysują się przy pojawieniu (`.debt-sketch` w `index.css`). */
function EmptySketch() {
  return (
    <svg viewBox="0 0 120 80" className="debt-sketch mx-auto h-20 w-28 text-primary" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path pathLength={1} d="M18 26 C18 21 21 18 26 18 L86 18 C91 18 94 21 94 26 L94 62 C94 67 91 70 86 70 L26 70 C21 70 18 67 18 62 Z" />
      <path pathLength={1} d="M18 30 L70 30" />
      <path pathLength={1} d="M78 38 L100 38 C102 38 103 39 103 41 L103 51 C103 53 102 54 100 54 L78 54 C75 54 73 52 73 49 L73 43 C73 40 75 38 78 38 Z" />
      <circle pathLength={1} cx="82" cy="46" r="2.5" />
      <circle pathLength={1} cx="104" cy="16" r="9" />
      <path pathLength={1} d="M101 16 L107 16 M104 12 L104 20" />
    </svg>
  );
}
