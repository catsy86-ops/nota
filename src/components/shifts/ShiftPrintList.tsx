import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { formatDuration, type ShiftData } from "@/lib/shifts";
import { monthSummary } from "@/lib/shifts/summary";
import { timesheetDays } from "@/lib/shifts/timesheet";
import { parseDayKey } from "@/lib/week";

/**
 * Wydruk miesiąca z Grafiku (K4), wzór `CalendarPrintList`: tabela dni i suma godzin, bez stawek i zarobku, bo kartka
 * trafia do kierownika albo na lodówkę. Resztę strony chowa `PrintRoot`; PDF daje „Zapisz jako PDF” w oknie druku.
 */
export function ShiftPrintList({ data, month, scheduleName }: { data: ShiftData; month: Date; scheduleName?: string }) {
  const [year, m] = [month.getFullYear(), month.getMonth()];
  const days = timesheetDays(data, year, m);
  const sum = monthSummary(data, year, m);
  return (
    <article className="report-paper p-6 space-y-4">
      <h1 className="text-lg font-semibold first-letter:uppercase">Grafik: {format(month, "LLLL yyyy", { locale: pl })}{scheduleName ? ` · ${scheduleName}` : ""}</h1>
      {days.length === 0 ? (
        <p className="text-sm">Brak wpisów w tym miesiącu.</p>
      ) : (
        <>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                {["Dzień", "Zmiana", "Godziny", "Razem", "Notatka"].map((h) => <th key={h} scope="col" className="py-1 pr-3 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.key} className="break-inside-avoid border-b border-border/50 align-top">
                  <td className="whitespace-nowrap py-1 pr-3">{format(parseDayKey(d.key), "EEEEEE d.MM", { locale: pl })}</td>
                  <td className="py-1 pr-3">{d.name}</td>
                  <td className="whitespace-nowrap py-1 pr-3 tabular-nums">{d.work ? `${d.start}–${d.end}` : "—"}</td>
                  <td className="whitespace-nowrap py-1 pr-3 tabular-nums">{d.work ? formatDuration(d.minutes) : "—"}</td>
                  <td className="wrap-break-word py-1">{d.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-sm">
            Razem: <strong>{formatDuration(sum.minutes)}</strong> z normy {formatDuration(sum.normMinutes)}
            {sum.overtimeMinutes > 0 && `, nadgodziny ${formatDuration(sum.overtimeMinutes)}`}
            {sum.absenceDays > 0 && `, dni nieobecności: ${sum.absenceDays}`}
          </p>
        </>
      )}
    </article>
  );
}
