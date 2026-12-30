import { Select } from "@/components/ui/select";
import { cardVariant } from "@/components/ui/card";
import { useId, useState, type ReactNode } from "react";
import { ShiftsIcsImport } from "./ShiftsIcsImport";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { EVENING_NUDGE_HOURS, FTE_OPTIONS, NIGHT_HOURS, NIGHT_STARTS, SETTLEMENT_MONTHS, setFte, setHourlyRate, setLeaveDays, setAlarmBeforeMin, moveRateUntil, restoreRateUntil, setNightFrom, setNightRate, nightRateFor, SHIFT_ALARM_DEFAULT_MIN, SHIFT_ALARM_OPTIONS, formatMoney, setOvertimeFrom, setSettlementMonths, setSettlementStart, setSundayFrom, setWorkSystem, type SettlementMonths, type ShiftData, type WorkSystem } from "@/lib/shifts";
import { readEveningNudgeTime, writeEveningNudgeTime } from "@/lib/shifts";
import { requestNotificationPermissionOnIntent } from "@/lib/notificationPermission";
import { parseMoney } from "@/lib/shifts/money";
import { cn } from "@/lib/utils";
import { PERIOD_LABELS, WORK_SYSTEM_LABELS } from "./labels";

type Settings = Pick<ShiftData, "alarmBeforeMin" | "days" | "hourlyRate" | "rateUntil" | "nightRate" | "workSystem" | "settlementMonths" | "settlementStart" | "fte" | "leaveDays" | "overtimeFrom" | "sundayFrom" | "nightFrom">;

interface ShiftSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: Settings;
}

const monthName = (m: number) => format(new Date(2026, m, 1), "LLLL", { locale: pl });

const CONTROL = "w-full h-10 coarse:h-11 rounded-field border border-input bg-background px-3 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Ustawienia rozliczenia: stawka, system czasu pracy, etat, okres, pora nocna
 * i doba niedzieli. Wcześniej rosły wewnątrz podsumowania i przykrywały liczby.
 * Pola jedno pod drugim — etykieta nad polem, więc na telefonie nic się nie łamie.
 */
export function ShiftSettingsDialog({ open, onOpenChange, settings: s }: ShiftSettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="max-w-md max-h-[min(88dvh,44rem)] overflow-y-auto"
        // Fokus na okno, nie na pole stawki — na telefonie klawiatura zasłaniałaby pół ustawień.
        onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}>
        <DialogHeader>
          <DialogTitle>Ustawienia grafiku</DialogTitle>
          <DialogDescription>Na ich podstawie liczymy normę, nadgodziny i zarobek. Zmiany zapisują się od razu.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <RateField value={s.hourlyRate} />
          <PastRates rateUntil={s.rateUntil} days={s.days} />
          <RateField value={s.nightRate} label="Dodatek nocny" onSave={setNightRate}
            hint={`Puste — 20% stawki z minimalnego wynagrodzenia; liczona osobno dla każdego miesiąca (w tym: ${formatMoney(nightRateFor(new Date().getFullYear(), new Date().getMonth(), 0))}/h, art. 151⁸ KP).`} />
          <Field label="System czasu pracy">
            <Select value={s.workSystem} onChange={(e) => setWorkSystem(e.target.value as WorkSystem)} className="w-full">
              {(Object.keys(WORK_SYSTEM_LABELS) as WorkSystem[]).map((k) => <option key={k} value={k}>{WORK_SYSTEM_LABELS[k]}</option>)}
            </Select>
          </Field>
          <Field label="Wymiar etatu">
            <Select value={FTE_OPTIONS.some(([v]) => v === s.fte) ? s.fte : 1} onChange={(e) => setFte(Number(e.target.value))} className="w-full">
              {FTE_OPTIONS.map(([v, label]) => <option key={label} value={v}>{label}</option>)}
            </Select>
          </Field>
          {s.fte < 1 && (
            <Field label="Nadgodziny ponad" hint="Do tej granicy praca ponad etat to godziny ponadwymiarowe, bez dodatku (art. 151 § 5 KP).">
              <Select value={Math.max(s.fte, s.overtimeFrom)} onChange={(e) => setOvertimeFrom(Number(e.target.value))} className="w-full">
                {FTE_OPTIONS.filter(([v]) => v >= s.fte).map(([v, label]) => (
                  <option key={label} value={v}>{v === 1 ? "pełny etat (ustawowo)" : `${label} etatu (z umowy)`}</option>
                ))}
              </Select>
            </Field>
          )}
          <LeaveDaysField value={s.leaveDays} />
          <Field label="Okres rozliczeniowy">
            <Select value={s.settlementMonths} onChange={(e) => setSettlementMonths(Number(e.target.value) as SettlementMonths)} className="w-full">
              {SETTLEMENT_MONTHS.map((m) => <option key={m} value={m}>{PERIOD_LABELS[m]}</option>)}
            </Select>
          </Field>
          {s.settlementMonths > 1 && (
            <Field label="Okresy zaczynają się od">
              <Select value={s.settlementStart} onChange={(e) => setSettlementStart(Number(e.target.value))} className="w-full">
                {Array.from({ length: 12 }, (_, m) => <option key={m} value={m}>{monthName(m)}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Alarm przed zmianą" hint="Przypomnienie przed początkiem zmiany tego dnia. Wyłączony nie wysyła nic.">
            <Select value={s.alarmBeforeMin ?? SHIFT_ALARM_DEFAULT_MIN} onChange={(e) => setAlarmBeforeMin(Number(e.target.value))} className="w-full">
              {SHIFT_ALARM_OPTIONS.map((m) => <option key={m} value={m}>{m === 0 ? "Wyłączony" : m === 60 ? "Godzinę przed" : `${m} min przed`}</option>)}
            </Select>
          </Field>
          <EveningNudgeField />
          {/* Pora nocna i doba niedzieli zwykle zostają ustawowe — zmienia się je tylko, gdy regulamin pracy mówi inaczej. */}
          <details open={s.nightFrom !== 22 || s.sundayFrom !== 6 || undefined} className={cn(cardVariant("inset"), "group px-3 py-2.5", "disclosure")}>
            <summary className="cursor-pointer text-sm font-medium outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-control">
              Opcjonalne <span className="font-normal text-muted-foreground">— pora nocna, niedziela i święto</span>
            </summary>
            <p className="ui-hint mt-2">Zostaw ustawowe, jeśli regulamin pracy nie ustala inaczej.</p>
            <div className="mt-3 space-y-4">
              <Field label="Pora nocna" hint="8 godzin między 21 a 7 — tak, jak ustala regulamin pracy (art. 151⁷ KP).">
                <Select value={s.nightFrom} onChange={(e) => setNightFrom(Number(e.target.value))} className="w-full">
                  {NIGHT_STARTS.map((h) => <option key={h} value={h}>{`${h}:00–${(h + NIGHT_HOURS) % 24}:00`}</option>)}
                </Select>
              </Field>
              <Field label="Niedziela i święto od godziny" hint="Do tej samej godziny następnego dnia (art. 151¹⁰ KP).">
                <Select value={s.sundayFrom} onChange={(e) => setSundayFrom(Number(e.target.value))} className="w-full">
                  {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{`${h}:00`}{h === 6 ? " (ustawowo)" : ""}</option>)}
                </Select>
              </Field>
            </div>
          </details>
        </div>

        <ShiftsIcsImport />

        <details className="disclosure group rounded-card bg-muted/50 px-3 py-2.5 text-sm">
          <summary className="cursor-pointer font-medium outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-control">Jak liczymy?</summary>
          <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground list-disc pl-4">
            <li>Norma miesiąca wg art. 130 KP, proporcjonalna do etatu, pomniejszona o nieobecności w dni robocze.</li>
            <li>Nadgodziny dobowe: ponad 8 h (w systemie równoważnym ponad godziny z grafiku, do 12 h) w dobie pracowniczej, czyli 24 h od początku zmiany.</li>
            <li>Nadgodziny ponad normę okresu rozliczeniowego wychodzą w jego ostatnim miesiącu.</li>
            <li>Dodatek 100%: w porze nocnej, w niedzielę i święto wolne wg grafiku, w dzień wolny za niedzielę lub święto, za przekroczenie normy okresu. Pozostałe nadgodziny: 50% (art. 151¹ KP).</li>
            <li>Dzień „poza grafikiem” i „wolny za niedzielę” zaznaczysz w oknie dnia.</li>
            <li>Przerwa bez godziny skraca koniec zmiany.</li>
            <li>Licznik urlopu liczy dni nieobecności typu „Urlop” w dni robocze (pon–pt bez świąt) — tak jak norma miesiąca.</li>
            <li>Odpoczynek dobowy: co najmniej 11 h (art. 132 KP).</li>
            <li>Wolna niedziela: co najmniej raz na 4 tygodnie (art. 151¹² KP). Nie dotyczy umowy o pracę weekendową.</li>
            <li>Nadgodziny w roku kalendarzowym: ostrzeżenie od 120 h, limit 150 h (art. 151 § 3 KP).</li>
          </ul>
        </details>
      </ResponsiveDialogContent>
    </Dialog>
  );
}

/**
 * Roczny wymiar urlopu: 20 dni (staż poniżej 10 lat) albo 26 (od 10 lat) —
 * ale też dowolna liczba całkowita 0–99, np. proporcjonalnie przy zmianie pracy.
 */
function LeaveDaysField({ value }: { value: number }) {
  const [text, setText] = useState(() => String(value));
  const [editing, setEditing] = useState(false);
  // Poza edycją pole pokazuje zapisaną wartość — korekta w renderze, nie w efekcie (react-hooks/set-state-in-effect).
  if (!editing && text !== String(value)) setText(String(value));
  const invalid = text.trim() !== "" && !(/^\d{1,2}$/.test(text.trim()));
  return (
    <Field label="Roczny wymiar urlopu" hint="20 dni (staż do 10 lat) albo 26 dni (od 10 lat). Licznik pokazuje, ile zostało.">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <input type="number" inputMode="numeric" min={0} max={99} step={1} value={text}
            aria-invalid={invalid || undefined}
            onFocus={() => setEditing(true)}
            onBlur={() => { setEditing(false); setText(String(value)); }}
            onChange={(e) => {
              setText(e.target.value);
              const v = e.target.value.trim();
              // Tylko poprawna liczba się zapisuje; pusta albo błędna zostawia poprzednią wartość.
              if (/^\d{1,2}$/.test(v)) setLeaveDays(Number(v));
            }}
            className={`${CONTROL} pr-12 tabular-nums`} />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">dni</span>
        </div>
        {[20, 26].map((n) => (
          <button key={n} type="button" aria-pressed={value === n} onClick={() => { setText(String(n)); setLeaveDays(n); }}
            className={cn("pressable h-10 coarse:h-11 min-w-12 px-3 rounded-field border text-sm font-medium tabular-nums outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
              value === n ? "border-primary bg-primary/10 text-foreground" : "border-input bg-background text-muted-foreground hover:text-foreground")}>
            {n}
          </button>
        ))}
      </div>
    </Field>
  );
}

/** Godzina wieczornego przypomnienia o jutrzejszej zmianie — ustawienie tego urządzenia. */
function EveningNudgeField() {
  const [time, setTime] = useState(() => readEveningNudgeTime() ?? "");
  return (
    <Field label="Przypomnienie o jutrzejszej zmianie" hint="Wieczorem przypomni, jaką masz zmianę następnego dnia. Działa na tym urządzeniu, gdy aplikacja jest otwarta.">
      <Select
        value={time}
        onChange={(e) => {
          const v = e.target.value;
          setTime(v);
          writeEveningNudgeTime(v || null);
          if (v) requestNotificationPermissionOnIntent();
        }}
        className="w-full"
      >
        <option value="">Wyłączone</option>
        {EVENING_NUDGE_HOURS.map((h) => <option key={h} value={`${h}:00`}>{`codziennie o ${h}:00`}</option>)}
      </Select>
    </Field>
  );
}

const monthLabel = (month: string) => format(new Date(`${month}-01T12:00`), "MMMM yyyy", { locale: pl });

/** Poprzednie stawki (T2): nowa obowiązuje od bieżącego miesiąca, a tu zmienisz, do kiedy liczyła się stara. */
function PastRates({ rateUntil = {}, days }: Pick<ShiftData, "rateUntil" | "days">) {
  const past = Object.keys(rateUntil).sort().reverse();
  if (past.length === 0) return null;
  const now = format(new Date(), "yyyy-MM");
  // Miesiące, w których jest co liczyć, bieżący i te już wybrane.
  const months = [...new Set([...Object.keys(days).map((d) => d.slice(0, 7)).filter((m) => m <= now), now, ...past])].sort().reverse();
  return (
    <div className="grid gap-1.5" data-testid="past-rates">
      <p className="ui-hint">Nowa stawka liczy się od bieżącego miesiąca. Wcześniejsze miesiące zostają ze starą:</p>
      {past.map((m) => {
        const rate = formatMoney(rateUntil[m]);
        return (
          <div key={m} className="flex items-center gap-2 text-sm">
            <span className="shrink-0 tabular-nums">{rate}/h do</span>
            <Select aria-label={`Do kiedy stawka ${rate}`} value={m} onChange={(e) => moveRateUntil(m, e.target.value)} className="min-w-0 flex-1">
              {months.filter((o) => o === m || !past.includes(o)).map((o) => <option key={o} value={o}>{monthLabel(o)}</option>)}
            </Select>
            <Button type="button" variant="ghost" size="icon" className="coarse:size-11" aria-label={`Usuń stawkę ${rate}`} onClick={() => {
              const old = rateUntil[m];
              moveRateUntil(m, null);
              toast(`Usunięto stawkę ${rate}`, { description: "Te miesiące liczą się teraz z następnej stawki.", action: { label: "Cofnij", onClick: () => restoreRateUntil(m, old) } });
            }}>
              <X className="size-4" />
            </Button>
          </div>
        );
      })}
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      {/* Podpowiedź poza <label>, żeby nie wchodziła do nazwy pola czytanej przez czytnik ekranu. */}
      <label className="grid gap-1.5">
        <span className="text-sm font-medium">{label}</span>
        {children}
      </label>
      {hint && <p className="ui-hint">{hint}</p>}
    </div>
  );
}

/**
 * Stawka zapisywana na bieżąco, ale też odświeżana, gdy zmieni się z zewnątrz
 * (inna karta, przywrócona kopia) — o ile użytkownik akurat w niej nie pisze.
 */
function RateField({ value, label = "Stawka za godzinę", hint = "Puste pole — zarobek nie jest liczony.", onSave = setHourlyRate }: { value: number; label?: string; hint?: string; onSave?: (rate: number, before: number) => void }) {
  const shown = (v: number) => (v === 0 ? "" : String(v));
  const [text, setText] = useState(() => shown(value));
  const [editing, setEditing] = useState(false);
  // Stawka z chwili wejścia w pole: zapis idzie po każdym znaku, a do historii ma trafić tylko ona.
  const [before, setBefore] = useState(value);
  // Błędny tekst nie zapisuje się — zostaje poprzednia stawka, a pod polem komunikat.
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();
  // Poza edycją pole pokazuje zapisaną kwotę — korekta w renderze, nie w efekcie.
  const savedText = value === 0 ? "" : String(value);
  if (!editing && text !== savedText) setText(savedText);
  return (
    <Field label={label} hint={hint}>
      <div className="relative">
        <input type="text" inputMode="decimal" value={text} placeholder="0" autoComplete="off"
          aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}
          onFocus={() => { setEditing(true); setBefore(value); }} onBlur={() => setEditing(false)}
          onChange={(e) => {
            setText(e.target.value);
            const amount = parseMoney(e.target.value);
            if (amount === null) { setError("Wpisz kwotę, np. 32,50"); return; }
            setError(null);
            onSave(amount, before);
          }}
          className={`${CONTROL} pr-10 tabular-nums`} />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">zł</span>
      </div>
      {error && <p id={errorId} className="text-xs text-destructive-ink">{error}</p>}
    </Field>
  );
}
