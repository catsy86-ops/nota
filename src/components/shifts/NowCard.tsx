import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useEffect } from "react";
import { format, formatDistanceStrict, isToday, isTomorrow } from "date-fns";
import { FINISH_SHIFT_NOW_EVENT } from "@/lib/shiftCommands";
import { pl } from "date-fns/locale";
import { shiftInk, type ShiftData, type ShiftOccurrence } from "@/lib/shifts";
import { finishShiftNow as finishNow } from "@/lib/shifts/finishNow";
import { useShiftNow } from "@/lib/shifts/useShiftNow";

function when(occ: ShiftOccurrence): string {
  const time = format(occ.start, "HH:mm");
  if (isToday(occ.start)) return `dziś o ${time}`;
  if (isTomorrow(occ.start)) return `jutro o ${time}`;
  return `${format(occ.start, "EEEE d MMMM", { locale: pl })}, ${time}`;
}

/** Zakończona przed chwilą zmiana: „Koniec zmiany teraz” zapisze nadgodziny jednym stuknięciem. */
function EndedCard({ occ, next }: { occ: ShiftOccurrence; next: ShiftOccurrence | null }) {
  return (
    <section aria-label="Zakończona zmiana" className={cn(cardVariant(), "relative overflow-hidden p-4 flex items-center gap-4")}>
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ backgroundColor: occ.type.color }} />
      <div className="min-w-0 flex-1">
        <p className="ui-hint font-semibold">Zmiana się skończyła</p>
        <p className="font-display font-bold line-clamp-2 wrap-anywhere">
          {occ.type.name} <span className="font-normal text-muted-foreground tabular-nums">do {format(occ.end, "HH:mm")}</span>
        </p>
        <p className="ui-hint">Zostajesz dłużej? Zapisz koniec, zanim zmiana zniknie z karty.</p>
        {next && <p className="ui-hint">Potem: <span className="text-foreground font-medium">{next.type.name}</span>, {when(next)}</p>}
      </div>
      <Button type="button" onClick={() => finishNow(occ)}
        variant="outline" className="shrink-0 px-3 coarse:h-11">
        Koniec zmiany teraz
      </Button>
    </section>
  );
}

/** Co teraz i co dalej — pierwsza rzecz, której szuka ktoś pracujący na zmiany. */
export function NowCard({ data }: { data: ShiftData }) {
  const { now, current, next, ended } = useShiftNow(data);
  // Komenda z palety „Koniec zmiany teraz” (plan 3.9): ta sama ścieżka co przycisk na karcie.
  useEffect(() => {
    const finishable = current ?? ended;
    const onFinish = () => { if (finishable) finishNow(finishable); };
    window.addEventListener(FINISH_SHIFT_NOW_EVENT, onFinish);
    return () => window.removeEventListener(FINISH_SHIFT_NOW_EVENT, onFinish);
  }, [current, ended]);
  // Zmiana skończona przed chwilą (nadgodziny): karta zostaje, z odchyleniem liczonym od planu.
  if (ended) return <EndedCard occ={ended} next={next} />;
  if (!current && !next) return null;

  const main = current ?? next!;
  const progress = current ? (now.getTime() - current.start.getTime()) / (current.end.getTime() - current.start.getTime()) : 0;

  return (
    // Układ zależy od szerokości karty, nie okna: w bocznym panelu (22 rem) przycisk i „Potem” schodzą pod tekst.
    <div className="@container">
    <section aria-label="Bieżąca zmiana" className={cn(cardVariant(), "relative overflow-hidden p-4 flex flex-wrap items-center gap-x-4 gap-y-3 @xl:flex-nowrap")}>
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ backgroundColor: main.type.color }} />
      <span className="size-12 shrink-0 rounded-card flex items-center justify-center font-display font-bold text-lg" style={{ backgroundColor: main.type.color, color: shiftInk(main.type.color) }}>
        {main.type.short}
      </span>
      <div className="min-w-0 flex-1 basis-40">
        <p className="ui-hint flex items-center gap-1.5 font-semibold">
          {/* Pulsujący punkt „trwa teraz” — czysty CSS, bez zegara klatek. */}
          {current && <span aria-hidden className="now-dot size-1.5 rounded-full" style={{ backgroundColor: main.type.color }} />}
          {current ? "Teraz w pracy" : "Następna zmiana"}
        </p>
        <p className="font-display font-bold line-clamp-2 wrap-anywhere">
          {main.type.name}{" "}
          <span className="font-normal text-muted-foreground tabular-nums">
            {current ? `do ${format(current.end, "HH:mm")}` : when(main)}
          </span>
        </p>
        {current ? (
          <div className="mt-2 h-1.5 rounded-full bg-muted overflow-hidden" role="progressbar" aria-label="Postęp zmiany"
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            {/* Wypełnienie jest pełnej szerokości i wsuwa się przesunięciem (transform) — kształt końca się nie spłaszcza; tor przycina. */}
            <div className="relative h-full w-full overflow-hidden rounded-full now-bar transition-transform duration-slow ease-out-soft"
              style={{ transform: `translateX(${(Math.min(1, Math.max(0, progress)) - 1) * 100}%)`, backgroundColor: main.type.color }}>
              <span aria-hidden className="now-bar-sheen" />
            </div>
          </div>
        ) : (
          <p className="ui-hint">za {formatDistanceStrict(main.start, now, { locale: pl })}</p>
        )}
      </div>
      {current && (
        <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 @xl:w-auto @xl:flex-nowrap">
          {next && (
            <p className="ui-hint min-w-0 @xl:order-last @xl:text-right">
              Potem: <span className="text-foreground font-medium">{next.type.name}</span><br />{when(next)}
            </p>
          )}
          <Button type="button" onClick={() => finishNow(current)}
            variant="outline" className="shrink-0 px-3 coarse:h-11">
            Koniec zmiany teraz
          </Button>
        </div>
      )}
    </section>
    </div>
  );
}
