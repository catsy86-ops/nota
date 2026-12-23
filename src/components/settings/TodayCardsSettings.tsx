import { useId } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { Switch } from "@/components/ui/switch";
import { moveTodayCard, setTodayCard, useTodayCards, type TodayCardKey } from "@/lib/todayCards";

const LABELS: Record<TodayCardKey | "personal", string> = {
  shift: "Zmiana i notatka dnia",
  timeline: "Oś dnia",
  due: "Zaległe i dzisiejsze terminy",
  lists: "Listy na dziś",
  workDue: "Terminy z Pracy",
  site: "Dzisiejsza budowa",
  invoiceDue: "Do wystawienia",
  receivables: "Należności",
  study: "Powtórki na dziś",
  brainTraining: "Trening mózgu",
  weeklyReview: "Przegląd tygodnia",
  personal: "Skrzynka, Ćwiczenia i raty",
};

/** DZ5: karty na Dziś w kolejności z ekranu — przełącznik ukrywa kartę, strzałki ją przesuwają. */
export function TodayCardsSettings() {
  const cards = useTodayCards();
  return (
    <ul className="divide-y divide-border/60">
      {cards.order.map((key, i) => (
        <CardRow key={key} id={key} on={cards[key]} move={{ key, first: i === 0, last: i === cards.order.length - 1 }} />
      ))}
      <CardRow id="personal" on={cards.personal} hint="Stałe miejsce: na szerokim ekranie po prawej, na telefonie pod kartami." />
    </ul>
  );
}

function CardRow({ id, on, hint, move }: {
  id: TodayCardKey | "personal";
  on: boolean;
  hint?: string;
  move?: { key: TodayCardKey; first: boolean; last: boolean };
}) {
  const labelId = useId();
  const label = LABELS[id];
  return (
    <li className="flex min-h-11 items-center gap-2 py-1.5">
      <div className="min-w-0 flex-1">
        <p id={labelId} className="text-sm font-medium">{label}</p>
        {hint && <p className="ui-hint">{hint}</p>}
      </div>
      {move && ([-1, 1] as const).map((dir) => {
        const Icon = dir === -1 ? ChevronUp : ChevronDown;
        const atEdge = dir === -1 ? move.first : move.last;
        return (
          <IconButton
            key={dir}
            size="sm"
            // `aria-disabled` zamiast `disabled`: karta dojechała na skraj, a fokus klawiatury zostaje na przycisku.
            aria-disabled={atEdge}
            onClick={() => moveTodayCard(move.key, dir)}
            aria-label={`${dir === -1 ? "Przesuń w górę" : "Przesuń w dół"}: ${label}`}
            title={dir === -1 ? "Przesuń w górę" : "Przesuń w dół"}
            className="aria-disabled:opacity-40"
          >
            <Icon className="size-4" aria-hidden />
          </IconButton>
        );
      })}
      <Switch checked={on} onCheckedChange={(v) => setTodayCard(id, v)} aria-labelledby={labelId} />
    </li>
  );
}
