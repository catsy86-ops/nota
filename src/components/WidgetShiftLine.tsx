import { CalendarClock } from "lucide-react";
import { format, formatDistanceStrict } from "date-fns";
import { pl } from "date-fns/locale";
import { localDayKey } from "@/lib/dayDone";
import { useShifts, useShiftsReady } from "@/lib/shifts";
import { shiftLabel } from "@/lib/shifts/eveningNudge";
import { dayShifts, dayShiftType } from "@/lib/shifts/model";
import { useShiftNow } from "@/lib/shifts/useShiftNow";

/**
 * Widżet 4.5: jedna linia dzisiejszej zmiany z Grafiku — „R 6–14 · za 2 h 10 min”. Ładowana leniwie z
 * `WidgetPanel`, żeby dane Grafiku nie trafiały do paczki startowej. Bez zmiany w grafiku nic nie pokazuje
 * poza „Dziś nie ma zmiany”.
 */
export default function WidgetShiftLine() {
  const ready = useShiftsReady();
  const data = useShifts();
  const { now, current, next } = useShiftNow(data);
  if (!ready) return null;
  const entry = data.days[localDayKey(new Date())];
  const type = dayShiftType(dayShifts(data, new Map(data.types.map((t) => [t.id, t])), localDayKey(new Date())));
  let shift = "Dziś nie ma zmiany";
  if (type) {
    shift = shiftLabel(type);
  } else if (entry) {
    shift = "Zaplanowana zmiana";
  }
  const timing = current ? `trwa, do ${format(current.end, "HH:mm")}`
    : next ? `za ${formatDistanceStrict(next.start, now, { locale: pl })}`
    : null;
  return (
    <p className="flex items-center gap-2 text-sm" data-testid="widget-shift">
      <CalendarClock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 truncate">
        {shift}{timing && <span className="text-muted-foreground"> · {timing}</span>}
      </span>
    </p>
  );
}
