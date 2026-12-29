import { dateLocal, timeHm } from "@/lib/dateFormat";
import { useEffect, useMemo, useState } from "react";
import { Clock, FileText, HardDrive, PackageCheck, Square, Volume2, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent, ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { backupStale, daySummary } from "@/lib/study/endDay";
import { entriesPl } from "@/lib/study/journalView";
import { getLastBackup, markBackup } from "@/lib/backupReminder";
import { exitAt, openPresences, presenceMinutes, suggestedExit, visitDays } from "@/lib/study/entryCheck";
import { leaveEntryCheck, unleaveEntryCheck, useEntryCheck } from "@/lib/study/entryCheckStore";
import { useAuthor } from "@/lib/study/companyPrefs";
import { hoursId } from "@/lib/study/siteHours";
import { setDayHours, useSiteDirectory, useStudySites } from "@/lib/study/store";
import { toTimeInputValue } from "@/lib/reminderTime";
import { toastWithUndo } from "@/lib/undoToast";
import { formatDuration } from "@/lib/shifts/time";
import { haptic } from "@/lib/haptics";
import { pluralPl } from "@/lib/plural";
import { useTradePrefs } from "@/lib/study/tradePrefs";
import { materialPhrase } from "@/lib/study/trades/words";
import { speak, speechAvailable, stopSpeaking } from "@/lib/speak";
import type { JournalEntry } from "@/lib/study/journalEntry";
import { useTrackUse } from "@/lib/study/usage";
import { failToast } from "@/lib/study/failToast";

const clock = (at: number) => timeHm(new Date(at));

interface Step { id: string; icon: LucideIcon; title: string }
interface StepAction { label: string; run: () => void }
interface StepBody { text: string; action?: StepAction; more?: StepAction }
const STEPS: readonly Step[] = [
  { id: "hours", icon: Clock, title: "Godziny" },
  { id: "report", icon: FileText, title: "Raport do szefa" },
  { id: "order", icon: PackageCheck, title: "Braki na jutro" },
  { id: "backup", icon: HardDrive, title: "Kopia" },
];

/**
 * „Zakończ dzień” (B2.4): jeden arkusz w 4 krokach — godziny, raport, braki do hurtowni i kopia.
 * Każdy krok można pominąć („Dalej”); akcje otwierają istniejące okna (godziny, raport, hurtownia),
 * a sam arkusz zapisuje kopię oraz wyjście z budowy razem z godzinami (krok 1.8): przy wejściu bez wyjścia pierwszy krok pyta o godzinę. Zastępuje samo przypomnienie „Raport dnia gotowy”:
 * stuknięcie w nie otwiera ten arkusz.
 */
export function EndDaySheet({ open, onOpenChange, journal, wholesaleCount, onHours, onReport, onOrder }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  journal: readonly JournalEntry[];
  /** Ile list do hurtowni czeka (budowy z brakami + auto). */
  wholesaleCount: number;
  onHours: (dayKey: string) => void;
  onReport: () => void;
  onOrder: () => void;
}) {
  useTrackUse("zakoncz-dzien", open);
  if (!open) return <Dialog open={false} onOpenChange={onOpenChange} />;
  // Nowe otwarcie = krok pierwszy i świeże podsumowanie dnia.
  return <EndDayBody onOpenChange={onOpenChange} journal={journal} wholesaleCount={wholesaleCount} onHours={onHours} onReport={onReport} onOrder={onOrder} />;
}

function EndDayBody({ onOpenChange, journal, wholesaleCount, onHours, onReport, onOrder }: Omit<Parameters<typeof EndDaySheet>[0], "open">) {
  const [index, setIndex] = useState(0);
  const [backedUp, setBackedUp] = useState(false);
  const trades = useTradePrefs().on;
  const day = useMemo(() => daySummary(journal), [journal]);
  const step = STEPS[index];
  const last = index === STEPS.length - 1;
  const lastBackup = getLastBackup();
  const stale = !backedUp && backupStale(lastBackup);
  const Icon = step.icon;
  const [reading, setReading] = useState(false);
  // Zmiana kroku i zamknięcie arkusza ucinają czytanie.
  // Następny krok przerywa czytanie — korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie.
  const [seenIndex, setSeenIndex] = useState(index);
  if (seenIndex !== index) {
    setSeenIndex(index);
    setReading(false);
  }
  useEffect(() => { stopSpeaking(); }, [index]);
  useEffect(() => stopSpeaking, []);

  async function backup() {
    try {
      const { exportFullBackup } = await import("@/lib/backup/download");
      const res = await exportFullBackup();
      if (res.cancelled) return;
      markBackup();
      setBackedUp(true);
      haptic("success");
      toast.success(res.savedToFile ? "Kopia zapisana 💾" : "Kopia pobrana 💾");
    } catch (err) {
      failToast("Nie udało się zrobić kopii", err, () => void backup());
    }
  }

  const body: Record<string, StepBody> = {
    hours: day.entries === 0
      ? { text: "Dziś nie ma wpisów — godziny możesz wpisać ręcznie albo pominąć ten krok.", action: { label: "Wpisz godziny", run: () => onHours(day.dayKey) } }
      : {
          text: `Pierwszy wpis ${clock(day.firstAt!)}, ostatni ${clock(day.lastAt!)}${day.spanMinutes > 0 ? ` — około ${formatDuration(day.spanMinutes)} na budowie` : ""}. Godziny z Grafiku i wejścia/wyjścia poprawisz w oknie.`,
          action: { label: "Wpisz godziny", run: () => onHours(day.dayKey) },
        },
    report: day.entries === 0
      ? { text: "Dziś nie ma wpisów, więc nie ma czego wysłać." }
      : {
          text: `${entriesPl(day.entries)} na ${day.sites} ${pluralPl(day.sites, ["budowie", "budowach", "budowach"])}. Raport otwiera się z dzisiejszym dniem, skąd idzie do szefa jednym stuknięciem.`,
          action: { label: "Otwórz raport", run: onReport },
        },
    order: wholesaleCount === 0
      ? { text: `Nic do zamówienia. Braki dopisujesz w karcie budowy, a ${materialPhrase(trades)} we wpisach.` }
      : {
          text: `Do hurtowni czeka ${wholesaleCount} ${pluralPl(wholesaleCount, ["lista", "listy", "list"])} — jedna wiadomość ze wszystkich budów.`,
          action: { label: "Do hurtowni", run: onOrder },
        },
    backup: stale
      ? {
          text: lastBackup ? `Ostatnia kopia jest starsza niż 3 dni (${dateLocal(new Date(lastBackup))}).` : "Nie masz jeszcze żadnej kopii zapasowej.",
          action: { label: "Zrób kopię", run: () => void backup() },
        }
      : { text: backedUp ? "Kopia zrobiona." : "Kopia jest świeża (z ostatnich 3 dni)." },
  };
  // 1.8: „Zacznij dzień” zapisało wejście; bez wyjścia nie byłoby godzin.
  const records = useEntryCheck().records;
  const dir = useSiteDirectory();
  const cards = useStudySites();
  // Arkusz bywa otwarty długo: godzina wyjścia liczy się od teraz, nie od otwarcia.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") setNow(Date.now()); };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);
  const [times, setTimes] = useState<Record<string, string>>({});
  const nameOf = (id: string) => dir.find((s) => s.id === id)?.name;
  const exits = openPresences(records, now).filter((r) => nameOf(r.site)).map((r) => {
    const time = times[r.site] ?? toTimeInputValue(suggestedExit(r, records, now));
    return { record: r, name: nameOf(r.site)!, time, at: exitAt(r, time, now) };
  });
  // Po północy wyjście zapisuje się przy wczorajszym wejściu; wizyty z wczoraj i z dziś mają osobne okna godzin.
  const known = [...records.values()].filter((r) => nameOf(r.site));
  const days = visitDays(now);
  const visits = known.filter((r) => days.includes(r.day) && r.leftAt !== undefined).sort((a, b) => a.at! - b.at!);
  const hoursDays = days.filter((d) => visits.some((r) => r.day === d));
  // Godziny innej osoby nie zastępują moich; wpis bez imienia może być mój, więc wtedy nic się nie dopisuje samo.
  const me = useAuthor();
  const hasHours = (r: { site: string; day: string }) => !!cards[r.site]?.hours?.some((h) => h.id === r.day || h.id === hoursId(r.day, me));
  const asking = step.id === "hours" && exits.length > 0;
  const badExit = exits.some((e) => e.at === null);
  if (visits.length > 0) {
    body.hours = {
      text: `${visits.map((r) => { const min = presenceMinutes(r); return `${nameOf(r.site)}: ${clock(r.at!)}–${clock(r.leftAt!)}${min ? `, ${formatDuration(min)}` : ""}`; }).join("; ")}. ${visits.every(hasHours) ? "Godziny są zapisane na budowach." : "Sprawdź godziny i zapisz je na budowach."}`,
      action: { label: hoursDays.length > 1 ? "Godziny z wczoraj" : visits.every(hasHours) ? "Popraw godziny" : "Wpisz godziny", run: () => onHours(hoursDays[0]) },
      ...(hoursDays.length > 1 ? { more: { label: "Godziny z dziś", run: () => onHours(hoursDays[1]) } } : {}),
    };
  }
  const cur: StepBody = asking ? { text: "Podaj godzinę wyjścia. Aplikacja policzy godziny i zapisze je na budowie." } : body[step.id];

  function saveExits() {
    const saved = exits.map((e) => e.record);
    // Godziny z wejścia i wyjścia od razu na budowę. Wpisane wcześniej ręcznie zostają.
    const hours = exits.flatMap((e) => {
      const minutes = e.at === null ? null : presenceMinutes({ ...e.record, leftAt: e.at });
      return minutes && !hasHours(e.record) ? [{ site: e.record.site, day: e.record.day, minutes }] : [];
    });
    for (const e of exits) if (e.at !== null) leaveEntryCheck(e.record.site, e.record.day, e.at);
    for (const h of hours) setDayHours(h.day, { [h.site]: h.minutes });
    haptic("success");
    const what = hours.length > 0 ? " i godziny" : "";
    toastWithUndo(saved.length === 1 ? `Zapisano wyjście${what}: ${exits[0].name}` : `Zapisano wyjścia${what}`, () => {
      for (const h of hours) setDayHours(h.day, { [h.site]: 0 });
      for (const r of saved) unleaveEntryCheck(r.site, r.day);
    });
  }

  function toggleReading() {
    if (reading) { stopSpeaking(); setReading(false); return; }
    setReading(speak(`${step.title}. ${cur.text}`, () => setReading(false)));
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="gap-0 p-0 sm:max-w-sm" data-testid="end-day">
        <div className="space-y-1 border-b border-border px-5 pb-4 pt-5 pr-12">
          <DialogTitle className="flex items-center gap-1.5">
            <Icon className="size-5 shrink-0 text-primary-ink" aria-hidden />{step.title}
          </DialogTitle>
          <DialogDescription className="text-xs" data-testid="end-day-step">
            Zakończ dzień · krok {index + 1} z {STEPS.length}
          </DialogDescription>
        </div>
        <div className="space-y-3 px-5 py-4">
          <p className="text-sm" data-testid="end-day-text">{cur.text}</p>
          {asking && (
            <ul className="space-y-2" data-testid="end-day-exits">
              {exits.map((e) => (
                <li key={e.record.site}>
                  <label className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{e.name}</span>
                      <span className="block text-xs text-muted-foreground">Wejście {clock(e.record.at)}</span>
                    </span>
                    <Input type="time" value={e.time} aria-label={`Godzina wyjścia: ${e.name}`} aria-invalid={e.at === null || undefined} aria-describedby={e.at === null ? "end-day-exit-error" : undefined}
                      onChange={(ev) => { setNow(Date.now()); setTimes((t) => ({ ...t, [e.record.site]: ev.target.value })); }} className="w-32 shrink-0 coarse:h-11" />
                  </label>
                </li>
              ))}
              {badExit && <li id="end-day-exit-error" role="alert" className="text-sm text-destructive-ink">Wyjście musi być po wejściu i nie później niż teraz.</li>}
            </ul>
          )}
          {speechAvailable() && (
            <Button type="button" variant="ghost" size="sm" onClick={toggleReading} aria-pressed={reading} data-testid="end-day-read" className="pressable coarse:h-11">
              {reading ? <Square className="mr-1.5 size-4" aria-hidden /> : <Volume2 className="mr-1.5 size-4" aria-hidden />}
              {reading ? "Przerwij czytanie" : "Przeczytaj na głos"}
            </Button>
          )}
          {[cur.action, cur.more].map((a) => a && (
            <Button key={a.label} type="button" variant="outline" onClick={a.run} className="pressable w-full coarse:h-11">{a.label}</Button>
          ))}
          <ol className="flex gap-1.5" aria-hidden>
            {STEPS.map((s, i) => <li key={s.id} className={`h-1 flex-1 rounded-full ${i <= index ? "bg-primary" : "bg-muted"}`} />)}
          </ol>
        </div>
        <ResponsiveDialogFooter className="grid grid-cols-2 gap-2 px-5 pb-5">
          {asking
            ? <Button type="button" variant="ghost" onClick={() => setIndex((i) => i + 1)} className="pressable coarse:h-11">Pomiń</Button>
            : <Button type="button" variant="ghost" disabled={index === 0} onClick={() => setIndex((i) => i - 1)} className="pressable coarse:h-11">Wstecz</Button>}
          {asking ? <Button type="button" disabled={badExit} onClick={saveExits} className="pressable coarse:h-11">{`${exits.length === 1 ? "Zapisz wyjście" : "Zapisz wyjścia"}${exits.some((e) => !hasHours(e.record)) ? " i godziny" : ""}`}</Button> : <Button type="button" onClick={() => (last ? onOpenChange(false) : setIndex((i) => i + 1))} className="pressable coarse:h-11">
            {last ? "Gotowe" : "Dalej"}
          </Button>}
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
