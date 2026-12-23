import { cardVariant } from "@/components/ui/card";
import { lazy, Suspense, useId, useMemo, useState, type ReactNode } from "react";
import { SectionCard } from "@/components/ui/section-card";
import { Stat as UiStat } from "@/components/ui/stat";
import { MissingHint } from "@/components/ui/missing-hint";
import { comparePayslip, PAYSLIP_TOLERANCE, type PayslipFacts } from "@/lib/shifts/payslip";
import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { TriangleAlert, CalendarRange, Settings2, Trash, ChevronDown } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { toastWithUndo } from "@/lib/undoToast";
import { pluralPl } from "@/lib/plural";
import { parseMoney } from "@/lib/shifts/money";
import { SICK_RATE, type AbsenceEstimate } from "@/lib/shifts/absenceEstimate";
import type { TimeOffBalance } from "@/lib/shifts/timeOff";
import { useDayClock } from "@/lib/dayClock";
import { deleteBonus, FTE_OPTIONS, setPaidGross, formatDuration, formatHoursShort, formatMoney, leaveBalance, nightAllowance, saveBonus, useShifts, type MonthSummary, type PeriodSummary, type SettlementMonths, type ShiftBonus, type WorkSystem, isWorkType } from "@/lib/shifts";
import { PERIOD_LABELS } from "./labels";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { LeaveMeter, YearSummaryDialog } from "./YearSummaryDialog";

/** Czas albo „—” dla zera — jak dotychczasowe kafelki „Nadgodziny” i „Do normy”. */
const durationOrDash = (min: number) => (Math.round(min) > 0 ? formatDuration(min) : "—");
import { cn } from "@/lib/utils";

// H3.3: „Z budów” (punkty, ryczałt) — kod Pracy w osobnym kawałku, nie w paczce Grafiku.
const SiteMonthEarnings = lazy(() => import("@/components/study/SiteMonthEarnings").then((m) => ({ default: m.SiteMonthEarnings })));

interface ShiftSummaryProps {
  summary: MonthSummary;
  /** Czwarta i dalsze przepracowane niedziele z rzędu (K3). */
  sundays: string[];
  /** Nadgodziny od początku roku blisko limitu 150 h albo ponad nim (K3). */
  yearOvertime: { minutes: number; over: boolean } | null;
  hourlyRate: number;
  /** Stawka dodatku nocnego (zł/h) już rozstrzygnięta: ręczna albo 20% minimalnej stawki roku. */
  nightRate: number;
  workSystem: WorkSystem;
  settlementMonths: SettlementMonths;
  fte: number;
  /** „październik 2026” — nagłówek rachunku. */
  monthLabel: string;
  /** `YYYY-MM` — miesiąc, do którego dodaje się premie. */
  monthKey: string;
  onOpenSettings: () => void;
  /** Otwiera okno dnia — z listy „Za krótki odpoczynek”. */
  onOpenDay?: (dayKey: string) => void;
  /** Otwiera miesiąc z tabeli roku (G2.4). */
  onOpenMonth?: (monthKey: string) => void;
  /** Podsumowanie tylko do dziś — tylko dla bieżącego miesiąca. */
  toDate?: MonthSummary | null;
  /** Szacunek urlopu i L4 w zarobku (3.6). */
  estimate?: AbsenceEstimate | null;
  /** Saldo odbioru nadgodzin w okresie rozliczeniowym (3.2). */
  timeOff?: TimeOffBalance | null;
  /** Telefon (plan wyglądu, Faza 3/8): karta zwinięta do jednego wiersza z godzinami, rozwijana. */
  compact?: boolean;
}

/** Miejscownik („w marcu”) — date-fns go nie zna. */
const IN_MONTH = ["styczniu", "lutym", "marcu", "kwietniu", "maju", "czerwcu", "lipcu", "sierpniu", "wrześniu", "październiku", "listopadzie", "grudniu"];

const monthName = (year: number, month: number, pattern = "LLLL") => format(new Date(year, month, 1), pattern, { locale: pl });


/**
 * Podsumowanie miesiąca. Sercem jest pasek normy: wypełnia się do wymiaru
 * czasu pracy, a nadwyżka (nadgodziny) dosuwa się za nim w kolorze akcentu.
 */
export function ShiftSummary({ summary, sundays, yearOvertime, hourlyRate, nightRate, workSystem, settlementMonths, fte, monthLabel, monthKey, onOpenSettings, onOpenDay, onOpenMonth, toDate, estimate, timeOff, compact = false }: ShiftSummaryProps) {
  const [includeEstimate, setIncludeEstimate] = useState(true);
  // „Razem brutto” u góry: zarobek plus szacunki urlopu i L4, jeśli są włączone.
  const grossTotal = round2(summary.earnings + (includeEstimate && estimate ? estimate.leave.amount + estimate.sick.amount : 0));
  const { minutes, normMinutes, overtimeMinutes, dailyOvertimeMinutes, overtime100Minutes } = summary;
  const scale = Math.max(normMinutes, minutes, 1);
  // Nadgodziny dobowe mogą być i poniżej normy miesiąca — pasek dzieli faktycznie przepracowane godziny.
  const extra = summary.extraTimeMinutes;
  const within = Math.max(0, minutes - overtimeMinutes - extra);
  const data = useShifts();
  const [yearOpen, setYearOpen] = useState(false);
  // Rok oglądanego miesiąca z jego etykiety („październik 2026”); bez niej — bieżący.
  const year = Number(/\b(\d{4})\b/.exec(monthLabel)?.[1]) || new Date().getFullYear();
  // Dzień z zegara zmienia się o północy; bez niego saldo urlopu liczyłoby się do wczoraj.
  const today = useDayClock();
  const balance = useMemo(() => leaveBalance(data, year, new Date()), [data, year, today]); // eslint-disable-line react-hooks/exhaustive-deps -- `today`: przeliczenie po zmianie dnia

  const body = (
    <>
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <UiStat label="Przepracowane" size="lg" value={<AnimatedNumber value={minutes} format={formatHoursShort} />} unit="h"
          suffix={<>/ <AnimatedNumber value={normMinutes} format={formatHoursShort} /> h normy</>} />
        {/* Pokazuje się też wtedy, gdy zarobek to 0, a jest szacunek urlopu albo L4 (G0.5). */}
        {(summary.earnings > 0 || grossTotal > 0) && (
          <UiStat label="Razem brutto" size="lg" tone="primary" align="end" value={<AnimatedNumber value={grossTotal} format={formatMoney} />} />
        )}
        <Button type="button" onClick={() => setYearOpen(true)} aria-label="Rok — podsumowanie roku"
          variant="outline" size="sm" className="shrink-0 gap-1.5 coarse:h-11">
          <CalendarRange className="size-4" aria-hidden /> Rok
        </Button>
      </div>
      <Suspense fallback={null}><SiteMonthEarnings monthKey={monthKey} base={grossTotal} /></Suspense>

      <div className="h-2.5 rounded-full bg-muted overflow-hidden flex" role="img"
        aria-label={`${formatDuration(minutes)} z ${formatDuration(normMinutes)} normy${extra ? `, ${formatDuration(extra)} ponadwymiarowych` : ""}${overtimeMinutes ? `, ${formatDuration(overtimeMinutes)} nadgodzin` : ""}`}>
        <div className="h-full bg-primary transition-[width] duration-slow" style={{ width: `${(within / scale) * 100}%` }} />
        {extra > 0 && <div className="h-full bg-primary/40 transition-[width] duration-slow" style={{ width: `${(extra / scale) * 100}%` }} />}
        {/* Nadgodziny w kolorze marki w paski — róż był jedynym miejscem, gdzie akcent coś znaczył. */}
        {overtimeMinutes > 0 && <div className="h-full transition-[width] duration-slow" style={{ width: `${(overtimeMinutes / scale) * 100}%`, backgroundImage: "repeating-linear-gradient(-45deg, var(--primary) 0 4px, color-mix(in srgb, var(--primary) 45%, transparent) 4px 8px)" }} />}
      </div>

      {/* Kolumny wg szerokości kontenera (`@container` w ShiftsView): w panelu bocznym na xl dwie, nie cztery. */}
      <dl className="grid grid-cols-2 @lg:grid-cols-4 gap-3 text-sm">
        <Stat label="Dni pracy" value={<AnimatedNumber value={summary.daysWorked} format={(n) => String(Math.round(n))} />} />
        <Stat label="Nadgodziny" value={<AnimatedNumber value={overtimeMinutes} format={durationOrDash} />} accent={overtimeMinutes > 0}
          hint={overtimeMinutes > 0 ? [
            dailyOvertimeMinutes > 0 ? `dobowe ${formatDuration(dailyOvertimeMinutes)}` : null,
            overtime100Minutes > 0 ? `z dodatkiem 100% ${formatDuration(overtime100Minutes)}` : null,
          ].filter(Boolean).join(" · ") || undefined : undefined} />
        {/* Dodatek nocny wpisany tylko jako informacja: dodatek 100% za porę nocną już jest w rachunku, więc nie dodajemy go drugi raz. */}
        <Stat label="W nocy" value={<AnimatedNumber value={summary.nightMinutes} format={formatDuration} />}
          hint={summary.nightMinutes > 0 && nightRate > 0 ? `dodatek ${formatMoney(nightAllowance(summary.nightMinutes, nightRate))} · ${formatMoney(nightRate)}/h` : undefined} />
        <Stat label="Do normy" value={<AnimatedNumber value={Math.max(0, normMinutes - minutes)} format={durationOrDash} />} />
        {extra > 0 && (
          <Stat label="Ponadwymiarowe" value={<AnimatedNumber value={extra} format={formatDuration} />} hint="ponad etat, bez dodatku" />
        )}
      </dl>

      {toDate && (
        <p className="text-sm text-muted-foreground" aria-label="Prognoza miesiąca">
          Do dziś: <span className="font-semibold text-foreground tabular-nums">{formatDuration(toDate.minutes)}</span>
          {toDate.overtimeMinutes > 0 && <> (nadgodziny {formatDuration(toDate.overtimeMinutes)})</>}
          {" · "}na koniec miesiąca według grafiku: <span className="font-semibold text-foreground tabular-nums">{formatDuration(summary.minutes)}</span>
        </p>
      )}

      {summary.period && <PeriodProgress period={summary.period} />}

      <PhoneFold label="Urlop" summary={balance.remaining >= 0 ? `zostało ${pluralPl(balance.remaining, ["dzień", "dni", "dni"])}` : "ponad wymiar"}>
        <LeaveMeter balance={balance} />
      </PhoneFold>

      {summary.shortRests.length > 0 && (
        <div role="note" className="flex gap-2.5 rounded-card bg-destructive/10 px-3 py-2.5 text-sm">
          <TriangleAlert className="size-4 text-destructive-ink shrink-0 mt-0.5" aria-hidden />
          <p>
            <span className="font-semibold">Za krótki odpoczynek</span>{" "}
            <span className="text-muted-foreground">(mniej niż 11 h przed zmianą): </span>
            {summary.shortRests.map((r, i) => {
              const [y, m, d] = r.dayKey.split("-").map(Number);
              const label = `${format(new Date(y, m - 1, d), "d MMMM", { locale: pl })} — ${formatDuration(r.restMinutes)}`;
              return (
                <span key={r.dayKey}>
                  {i > 0 && ", "}
                  <button type="button" onClick={() => onOpenDay?.(r.dayKey)} disabled={!onOpenDay}
                    className="underline underline-offset-2 font-medium text-destructive-ink outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:no-underline disabled:text-inherit coarse:py-1">
                    {label}
                  </button>
                </span>
              );
            })}
          </p>
        </div>
      )}

      {sundays.length > 0 && (
        <div role="note" className="flex gap-2.5 rounded-card bg-destructive/10 px-3 py-2.5 text-sm" data-testid="sunday-warning">
          <TriangleAlert className="size-4 text-destructive-ink shrink-0 mt-0.5" aria-hidden />
          <p>
            <span className="font-semibold">Czwarta niedziela pracy z rzędu</span>{" "}
            <span className="text-muted-foreground">(wolna należy się co najmniej raz na 4 tygodnie, art. 151¹² KP): </span>
            {sundays.map((key, i) => {
              const [y, m, d] = key.split("-").map(Number);
              return (
                <span key={key}>
                  {i > 0 && ", "}
                  <button type="button" onClick={() => onOpenDay?.(key)} disabled={!onOpenDay}
                    className="underline underline-offset-2 font-medium text-destructive-ink outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:no-underline disabled:text-inherit coarse:py-1">
                    {format(new Date(y, m - 1, d), "d MMMM", { locale: pl })}
                  </button>
                </span>
              );
            })}
          </p>
        </div>
      )}

      {yearOvertime && (
        <div role="note" className={cn("flex gap-2.5 rounded-card px-3 py-2.5 text-sm", yearOvertime.over ? "bg-destructive/10" : "bg-muted/60")} data-testid="year-overtime">
          <TriangleAlert className={cn("size-4 shrink-0 mt-0.5", yearOvertime.over ? "text-destructive-ink" : "text-muted-foreground")} aria-hidden />
          <p>
            <span className="font-semibold">{yearOvertime.over ? "Ponad 150 h nadgodzin w roku" : "Blisko limitu 150 h nadgodzin w roku"}</span>{" "}
            <span className="text-muted-foreground">(art. 151 § 3 KP; regulamin pracy może podać inny limit): </span>
            {formatDuration(yearOvertime.minutes)}
          </p>
        </div>
      )}

      {summary.weeklyRestShort.length > 0 && (
        <div role="note" className="flex gap-2.5 rounded-card bg-destructive/10 px-3 py-2.5 text-sm">
          <TriangleAlert className="size-4 text-destructive-ink shrink-0 mt-0.5" aria-hidden />
          <p>
            <span className="font-semibold">Brak 35 h odpoczynku w tygodniu</span>{" "}
            <span className="text-muted-foreground">(art. 133 KP): </span>
            {summary.weeklyRestShort.map((w, i) => {
              // G2.3: tydzień jak krótki odpoczynek — przycisk otwiera pierwszy dzień tygodnia.
              const [y, m, d] = w.weekStart.split("-").map(Number);
              const label = `tydzień od ${format(new Date(y, m - 1, d), "d MMMM", { locale: pl })} — najdłuższa przerwa ${formatDuration(w.restMinutes)}`;
              return (
                <span key={w.weekStart}>
                  {i > 0 && "; "}
                  <button type="button" onClick={() => onOpenDay?.(w.weekStart)} disabled={!onOpenDay}
                    className="underline underline-offset-2 font-medium text-destructive-ink outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:no-underline disabled:text-inherit coarse:py-1">
                    {label}
                  </button>
                </span>
              );
            })}
          </p>
        </div>
      )}

      {timeOff && (timeOff.owedMin > 0 || timeOff.takenMin > 0) && (
        <p aria-label="Odbiór nadgodzin" className="text-sm text-muted-foreground">
          Nadgodziny w okresie: <span className="font-medium text-foreground tabular-nums">{formatDuration(timeOff.owedMin)}</span>
          {" · "}odebrane: <span className="font-medium text-foreground tabular-nums">{formatDuration(timeOff.takenMin)}</span>
          {" · "}{timeOff.remainingMin < 0 ? "odebrano więcej" : "do odbioru"}: <span className={cn("font-medium tabular-nums", timeOff.remainingMin < 0 ? "text-destructive-ink" : "text-foreground")}>{formatDuration(Math.abs(timeOff.remainingMin))}</span>
        </p>
      )}

      {summary.byType.length > 0 && (
        <Receipt summary={summary} hourlyRate={hourlyRate} monthLabel={monthLabel} estimate={estimate ?? null}
          includeEstimate={includeEstimate} onToggleEstimate={setIncludeEstimate} />
      )}
      <PhoneFold label="Premie" summary={summary.bonuses.length > 0 ? `${summary.bonuses.length} ${pluralPl(summary.bonuses.length, ["pozycja", "pozycje", "pozycji"])}` : undefined}>
        <BonusPanel monthKey={monthKey} bonuses={summary.bonuses} />
      </PhoneFold>
      <PhoneFold label="Pasek wypłaty" summary={(data.paidGross?.[monthKey] ?? 0) > 0 ? formatMoney(data.paidGross?.[monthKey] ?? 0) : undefined}>
        <PaySlipPanel monthKey={monthKey} estimate={summary.earnings} paid={data.paidGross?.[monthKey] ?? 0} facts={{ nightMinutes: summary.nightMinutes, absenceDays: summary.absenceDays }} />
      </PhoneFold>


      {/* Bieżące ustawienia w jednej linii — pola są w oknie „Ustawienia grafiku”. */}
      {/* Nazwa = ukryty przedrostek + widoczny tekst (WCAG 2.5.3, axe 4.14) — sam `aria-label` gubił widoczne „Zmień”. */}
      <button type="button" onClick={onOpenSettings}
        className="pressable w-full coarse:min-h-11 flex items-center gap-2 border-t border-border/50 pt-3 text-left text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
        <span className="sr-only">Ustawienia grafiku: </span>
        <span className="flex-1 min-w-0 text-muted-foreground truncate">
          {[
            hourlyRate > 0 ? `${formatMoney(hourlyRate)}/h` : "bez stawki",
            workSystem === "basic" ? "system podstawowy" : "system równoważny",
            (FTE_OPTIONS.find(([v]) => v === fte)?.[1] ?? "pełny etat").toLowerCase(),
            `okres ${PERIOD_LABELS[settlementMonths].replace(/ \(.*\)/, "")}`,
          ].join(" · ")}
        </span>
        <span className="shrink-0 flex items-center gap-1.5 font-medium text-foreground">
          <Settings2 className="size-4" aria-hidden /> Zmień
        </span>
      </button>

      <YearSummaryDialog open={yearOpen} onOpenChange={setYearOpen} data={data} initialYear={year} onOpenMonth={onOpenMonth} />
    </>
  );

  if (!compact) {
    return <SectionCard level={3} aria-label="Podsumowanie miesiąca" title="Miesiąc w liczbach" bodyClassName="space-y-4">{body}</SectionCard>;
  }
  // Zwinięta: tytuł, godziny z normą i chevron w jednym wierszu — siatka zostaje w pierwszym ekranie,
  // a szczegóły są o jedno stuknięcie. Stan nie jest zapamiętywany (bez nowego klucza w danych).
  return (
    <section aria-label="Podsumowanie miesiąca" className={cn(cardVariant(), "p-card")}>
      <details className="group">
        <summary className="pressable flex cursor-pointer list-none items-center gap-3 rounded-control outline-hidden select-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11 [&::-webkit-details-marker]:hidden">
          <h3 className="title-card">Miesiąc w liczbach</h3>
          <span className="ml-auto font-mono text-sm tabular-nums">
            <span className="font-semibold text-foreground">{formatHoursShort(minutes)}</span>
            <span className="text-muted-foreground"> / {formatHoursShort(normMinutes)} h</span>
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-fast group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mt-3 space-y-4">{body}</div>
      </details>
    </section>
  );
}

/**
 * Blok podsumowania, który na telefonie rozwija się przyciskiem (plan 3.4: urlop, premie, pasek wypłaty).
 * Na komputerze blok stoi otwarty jak dotąd. Zwinięty na telefonie pokazuje podsumowanie w jednej linii.
 */
function PhoneFold({ label, summary, children }: { label: string; summary?: string; children: ReactNode }) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(!isMobile);
  if (!isMobile) return <>{children}</>;
  return (
    <div className="space-y-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(cardVariant("inset"), "pressable flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm coarse:min-h-11 outline-hidden focus-visible:ring-2 focus-visible:ring-ring")}
      >
        <span className="font-medium">{label}</span>
        <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
          {summary && <span className="truncate tabular-nums">{summary}</span>}
          <ChevronDown className={cn("size-4 shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
        </span>
      </button>
      {open && children}
    </div>
  );
}

/**
 * Okres dłuższy niż miesiąc: ile z normy całego okresu już jest. Nadgodziny
 * ponad normę okresu wychodzą dopiero w jego ostatnim miesiącu — wcześniej
 * nadwyżkę może jeszcze wyrównać krótszy miesiąc.
 */
function PeriodProgress({ period }: { period: PeriodSummary }) {
  const last = period.startMonth + period.months - 1;
  const range = `${monthName(period.year, period.startMonth, "LLL")}–${monthName(period.year, last, "LLL yyyy")}`;
  const share = Math.min(1, period.minutes / Math.max(1, period.normMinutes));
  return (
    <div className="rounded-card bg-muted/50 px-3 py-2.5 space-y-1.5 text-sm">
      <p className="flex justify-between gap-3 flex-wrap">
        <span className="text-muted-foreground">Okres {range}</span>
        <span className="tabular-nums font-semibold">
          {formatHoursShort(period.minutes)} / {formatHoursShort(period.normMinutes)} h
        </span>
      </p>
      <div className="h-1.5 rounded-full bg-background overflow-hidden" role="img"
        aria-label={`W okresie ${formatDuration(period.minutes)} z ${formatDuration(period.normMinutes)} normy`}>
        <div className="h-full bg-primary/70" style={{ width: `${share * 100}%` }} />
      </div>
      <p className="text-2xs text-muted-foreground">
        {period.isLast
          ? "Ostatni miesiąc okresu — nadgodziny ponad normę całego okresu są w tym miesiącu."
          : `Nadgodziny ponad normę okresu policzymy w ${IN_MONTH[last % 12]}, w ostatnim miesiącu okresu.`}
      </p>
    </div>
  );
}

/** Kafelek liczby w siatce podsumowania — `Stat` z `ui/` jako para `dt`/`dd` (nowy plan 2.3). */
function Stat({ label, value, accent = false, hint }: { label: string; value: ReactNode; accent?: boolean; hint?: string }) {
  return <UiStat term size="sm" label={label} value={value} hint={hint} tone={accent ? "primary" : "default"} className="rounded-card bg-muted/50 px-3 py-2" />;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Rozliczenie miesiąca jako rachunek z baru („Zrobione przy piwie”): pozycje
 * z kropkami prowadzącymi do kwot, cyfry o stałej szerokości, dodatek za
 * nadgodziny osobną pozycją i „Razem brutto” pod podwójną kreską. Kwoty tylko,
 * gdy jest stawka — bez niej rachunek liczy same godziny.
 */
function Receipt({ summary, hourlyRate, monthLabel, estimate, includeEstimate, onToggleEstimate }: {
  summary: MonthSummary;
  hourlyRate: number;
  monthLabel: string;
  /** Szacunek urlopu i L4 (3.6); `null`, gdy w miesiącu ich nie ma. */
  estimate: AbsenceEstimate | null;
  includeEstimate: boolean;
  onToggleEstimate: (include: boolean) => void;
}) {
  const paid = summary.earnings > 0;
  const lines = summary.byType.map(({ type, count, minutes }) => {
    const absence = !isWorkType(type);
    return {
      key: type.id, type, absence,
      qty: absence ? `${count} ${pluralPl(count, ["dzień", "dni", "dni"])}` : `${count} ${pluralPl(count, ["zmiana", "zmiany", "zmian"])}`,
      minutes,
      // Nieobecność nie jest pracą w tym rachunku — jej wynagrodzenie liczy kadra.
      amount: absence ? null : round2((minutes / 60) * (type.rate ?? hourlyRate)),
    };
  });
  // Dodatek liczony w `monthSummary` (50/100%, dobowe i okresowe) — linie rachunku sumują się do `earnings` co do grosza.
  const hours50 = summary.overtimeMinutes - summary.overtime100Minutes;

  return (
    <div className="receipt font-mono text-xs sm:text-sm tabular-nums">
      <p className="ui-hint flex justify-between gap-2 pb-2">
        <span>Rachunek</span><span>{monthLabel}</span>
      </p>
      <details className="group mt-2">
        <summary className="cursor-pointer select-none list-none font-body text-xs text-muted-foreground py-1 coarse:py-2">Szczegóły rachunku</summary>
      <ul className="space-y-1.5">
        {lines.map((l) => (
          <ReceiptLine key={l.key} label={
            <span className="flex items-center gap-1.5 min-w-0">
              <span aria-hidden className={cn("size-2 rounded-full shrink-0", l.absence && "ring-[1.5px] ring-inset bg-transparent")}
                style={l.absence ? { ["--tw-ring-color" as string]: l.type.color } : { backgroundColor: l.type.color }} />
              <span className="truncate font-body font-medium">{l.type.name}</span>
              <span className="text-muted-foreground shrink-0">{l.qty}</span>
            </span>
          } hours={formatDuration(l.minutes)} amount={paid ? (l.amount === null ? "—" : formatMoney(l.amount)) : undefined} />
        ))}
        {paid && summary.overtimePremium100 > 0 && (
          <ReceiptLine label={<span className="font-body font-medium">Dodatek 100%</span>}
            hours={formatDuration(summary.overtime100Minutes)} amount={formatMoney(summary.overtimePremium100)} />
        )}
        {paid && summary.overtimePremium50 > 0 && (
          <ReceiptLine label={<span className="font-body font-medium">Dodatek 50%</span>}
            hours={formatDuration(hours50)} amount={formatMoney(summary.overtimePremium50)} />
        )}
        {paid && summary.bonuses.map((b) => (
          <ReceiptLine key={b.id} label={<span className="font-body font-medium truncate">Premia: {b.name}</span>} hours="" amount={formatMoney(b.amount)} />
        ))}
        {paid && estimate && estimate.leave.days > 0 && (
          <ReceiptLine label={<span className="font-body font-medium text-muted-foreground">Urlop (szacunek)</span>}
            hours={formatDuration(estimate.leave.minutes)} amount={includeEstimate ? formatMoney(estimate.leave.amount) : "—"} />
        )}
        {paid && estimate && estimate.sick.days > 0 && (
          <ReceiptLine label={<span className="font-body font-medium text-muted-foreground">L4 {Math.round(SICK_RATE * 100)}% (szacunek)</span>}
            hours={formatDuration(estimate.sick.minutes)} amount={includeEstimate ? formatMoney(estimate.sick.amount) : "—"} />
        )}
      </ul>
      {paid && estimate && (
        <label className="mt-2 flex items-center gap-2 font-body text-xs text-muted-foreground coarse:min-h-11">
          <Checkbox checked={includeEstimate} onCheckedChange={(v) => onToggleEstimate(v === true)} />
          Wlicz szacunki urlopu i L4
        </label>
      )}
      </details>
    </div>
  );
}

function ReceiptLine({ label, hours, amount }: { label: ReactNode; hours: string; amount?: string }) {
  return (
    <li className="flex items-baseline gap-2">
      <span className="min-w-0 shrink">{label}</span>
      <span aria-hidden className="flex-1 min-w-4 translate-y-[-0.2em] border-b border-dotted border-muted-foreground/50" />
      <span className="shrink-0">{hours}</span>
      {amount !== undefined && <span className="shrink-0 w-26 text-right font-semibold">{amount}</span>}
    </li>
  );
}

/** Premie w rachunku tego miesiąca: lista z usuwaniem (z „Cofnij”) i dodawanie. Kwoty brutto w zł. */
function BonusPanel({ monthKey, bonuses }: { monthKey: string; bonuses: ShiftBonus[] }) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  // `parseMoney` przyjmuje też „1 000,50”; nieczytelne daje NaN, więc przycisk „Dodaj” zostaje nieaktywny.
  const value = parseMoney(amount) ?? Number.NaN;
  const valid = name.trim().length > 0 && amount.trim() !== "" && Number.isFinite(value) && value > 0;
  const missing = !name.trim() ? "Wpisz nazwę premii." : valid ? null : "Wpisz kwotę większą od zera.";
  const hintId = useId();

  const add = () => {
    if (!valid) return;
    // L15: odrzucony zapis (limit premii albo złe dane) mówi, dlaczego, zamiast zostać po cichu.
    if (!saveBonus({ id: `b-${crypto.randomUUID()}`, month: monthKey, name, amount: value })) {
      toast.error("Nie zapisano premii", { description: "Sprawdź kwotę i nazwę albo limit premii w miesiącu." });
      return;
    }
    setName("");
    setAmount("");
  };

  const remove = (b: ShiftBonus) => {
    const prev = deleteBonus(b.id);
    if (prev) toastWithUndo("Usunięto premię", () => saveBonus(prev), { description: prev.name });
  };

  return (
    <SectionCard level={3} title="Premie w tym miesiącu" bodyClassName="space-y-3">
      {bonuses.length === 0 ? (
        <p className="text-sm text-muted-foreground">Brak premii. Dodane kwoty doliczają się do zarobku brutto.</p>
      ) : (
        <ul className="divide-y divide-border/50" data-testid="bonus-list">
          {bonuses.map((b) => (
            <li key={b.id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm">{b.name}</span>
              <span className="shrink-0 font-mono text-sm tabular-nums">{formatMoney(b.amount)}</span>
              <Button variant="ghost" size="sm" className="coarse:h-11" aria-label={`Usuń premię: ${b.name}`} onClick={() => remove(b)}>
                <Trash className="size-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form className="grid gap-2 sm:grid-cols-[1fr_9rem_auto]" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <Input aria-label="Nazwa premii" placeholder="np. premia kwartalna" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} className="coarse:h-11" />
        <Input aria-label="Kwota premii (zł)" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} className="tabular-nums coarse:h-11" />
        <Button type="submit" size="sm" disabled={!valid} aria-describedby={hintId} className="coarse:h-11">Dodaj premię</Button>
        <MissingHint id={hintId} missing={missing} className="sm:col-span-3" />
      </form>
    </SectionCard>
  );
}

/** Liczba z pola w złotych: spacje i przecinek dziesiętny z polskiego zapisu. */
function parseMoneyInput(text: string): number {
  return Number(text.replace(/s/g, "").replace(",", "."));
}

/** Pasek wypłaty (B5): kwota brutto z paska, porównana z szacunkiem tego miesiąca. Zapis po wyjściu z pola albo Enter. */
function PaySlipPanel({ monthKey, estimate, paid, facts }: { monthKey: string; estimate: number; paid: number; facts: PayslipFacts }) {
  const shown = (v: number) => (v > 0 ? String(v).replace(".", ",") : "");
  const [draft, setDraft] = useState(shown(paid));
  const paidKey = `${monthKey}|${paid ?? ""}`;
  // Inny miesiąc albo zapisana kwota odświeża pole. Korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie (react-hooks/set-state-in-effect).
  const [shownPaid, setShownPaid] = useState(paidKey);
  if (shownPaid !== paidKey) {
    setShownPaid(paidKey);
    setDraft(shown(paid));
  }
  const cmp = comparePayslip(estimate, paid, facts);
  const save = () => {
    if (draft.trim() === "") { setPaidGross(monthKey, 0); return; }
    const v = parseMoneyInput(draft);
    if (!Number.isFinite(v) || v < 0) { toast.error("Podaj kwotę w złotych, np. 6740,00"); setDraft(shown(paid)); return; }
    setPaidGross(monthKey, v);
  };
  const verdict = !cmp ? null
    : Math.abs(cmp.diff) <= PAYSLIP_TOLERANCE ? "Zgadza się z szacunkiem (różnica poniżej 1 zł)."
    : `Wypłacono ${cmp.diff > 0 ? "więcej" : "mniej"} o ${formatMoney(Math.abs(cmp.diff))} niż szacunek (${cmp.percent > 0 ? "+" : ""}${cmp.percent.toLocaleString("pl-PL")} %).`;
  return (
    <section aria-label="Pasek wypłaty" className={cn(cardVariant("inset"), "mt-4 p-4")}>
      <h3 className="section-caps">Pasek wypłaty</h3>
      <label className="mt-2 flex flex-col gap-1 text-sm">
        Wypłacono brutto (zł)
        <input
          inputMode="decimal"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => { if (e.key === "Enter") save(); }}
          placeholder="np. 6740,00"
          className="coarse:h-11 rounded-control border border-border bg-background px-3 py-2 tabular-nums"
        />
      </label>
      {cmp && (
        <div className="mt-3 space-y-1 text-sm" aria-live="polite">
          <p>Szacunek: <span className="tabular-nums">{formatMoney(estimate)}</span> · wypłata: <span className="tabular-nums">{formatMoney(paid)}</span></p>
          <p>{verdict}</p>
          {cmp.hints.map((h) => <p key={h} className="ui-hint">{h}</p>)}
        </div>
      )}
    </section>
  );
}
