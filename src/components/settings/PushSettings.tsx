import { useDelayedFlag } from "@/hooks/useDelayedFlag";
import { useState } from "react";
import { BellRing, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { format, formatDistanceToNow } from "date-fns";
import { pl } from "date-fns/locale";
import { disablePush, enablePush, pushSupport, sendTestPush } from "@/lib/push/client";
import { cleanPushToken, DEFAULT_MORNING, DEFAULT_QUIET_HOURS, normalizePushServer, pushPrefs, pushToken, PUSH_TOKEN_MAX, setMorningPlain, setMorningSummary, setPushCategory, setQuietHours, setSnoozeChoice } from "@/lib/push/prefs";
import { PUSH_CATEGORIES } from "@/lib/push/schedule";
import { PUSH_SUMMARY_KEY, readPushSummary } from "@/lib/push/summary";
import { isDesktopShell, isNativeShell } from "@/lib/native/platform";
import { loadNativeSink, nativeAlarmPrefs } from "@/lib/reminders/sink";
import { cn } from "@/lib/utils";
import { Section, ToggleRow } from "./SettingsShared";
import { LocalServerNote } from "./LocalServerNote";
import { AlarmReliability } from "./AlarmReliability";
import { NotifyHistory } from "./NotifyHistory";
import { cleanSnoozeKind, SNOOZE_CHOICE_LABEL, SNOOZE_KINDS } from "@/lib/snoozeChoice";
import type { PushSummary } from "@/lib/push/summary";
import { cardVariant } from "@/components/ui/card";

/**
 * Lista obcięta limitem (S1 audytu 2): odpadają najdalsze terminy, więc mówimy, do kiedy przypomnienia są zaplanowane
 * i z których kategorii coś czeka na kolejne odświeżenie (przy otwarciu aplikacji i co godzinę).
 */
function droppedText(s: PushSummary): string {
  const cats = PUSH_CATEGORIES.filter((c) => (s.droppedBy?.[c.id] ?? 0) > 0).map((c) => `${c.label.toLowerCase()} (${s.droppedBy?.[c.id]})`);
  const until = s.horizonEnd ? `Zaplanowane do ${format(s.horizonEnd, "dd.MM HH:mm")}; ` : "";
  return `${until}dalsze terminy (${s.dropped}${cats.length ? `: ${cats.join(", ")}` : ""}) dojdą przy kolejnym otwarciu aplikacji.`;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Coś poszło nie tak.");

/**
 * Powiadomienia przy zamkniętej aplikacji: adres własnego serwera (`push-server/`), włączenie
 * (zgoda + subskrypcja), próbne powiadomienie i stan ostatniej wysyłki harmonogramu.
 */
const safeGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

export function PushSettings() {
  // Komputer: bez service workera nie ma Web Push (stan opisuje `NotificationStatus`).
  if (isDesktopShell()) return null;
  return isNativeShell() ? <NativeAlarmSettings /> : <WebPushSettings />;
}

function WebPushSettings() {
  const prefs = pushPrefs.use();
  const [server, setServer] = useState(prefs.server);
  // S3.2: token urządzenia nie trafia do pola — to nie token serwera i nie włączy powiadomień drugi raz.
  const [token, setToken] = useState(() => (pushPrefs.get().tokenKind === "device" ? "" : pushToken.get()));
  const [busy, setBusy] = useState<null | "on" | "off" | "test">(null);
  // Wskaźnik dopiero po 300 ms (plan 3.3): szybkie włączenie/wyłączenie bez mignięcia.
  const spinOn = useDelayedFlag(busy === "on");
  const spinOff = useDelayedFlag(busy === "off");
  const support = pushSupport();

  const run = async (kind: "on" | "off" | "test", fn: () => Promise<void>, done: string) => {
    setBusy(kind);
    try {
      await fn();
      toast.success(done);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const onEnable = () => {
    const url = normalizePushServer(server);
    if (!url) { toast.error("Wpisz adres serwera zaczynający się od https://"); return; }
    const secret = cleanPushToken(token);
    if (!secret) { toast.error("Wpisz token serwera — ten sam, który ustawiono jako PUSH_TOKEN na serwerze"); return; }
    setServer(url);
    void run("on", () => enablePush(url, secret), "Powiadomienia włączone — przypomnienia przyjdą też przy zamkniętej aplikacji");
  };

  const last = prefs.last;
  // Stan z otwarcia Ustawień: „Wyłącz” nie zwija bloku razem z potwierdzeniem.
  const [ownServerOpen] = useState(prefs.enabled || !!last);
  const summary = readPushSummary(safeGet(PUSH_SUMMARY_KEY));
  // Wyłączone z błędem tylko wtedy, gdy wyłączył je serwer (zapomniany token urządzenia, S3.2) — „Wyłącz” czyści `last`.
  const status = !prefs.enabled
    ? last && !last.ok ? `Wyłączone: ${last.error ?? "błąd serwera"}` : "Wyłączone — przypomnienia działają tylko przy otwartej aplikacji."
    : !last
      ? "Włączone — harmonogram wyśle się za chwilę."
      : last.ok
        ? `Włączone — zaplanowane terminy: ${last.count ?? 0}, wysłane na serwer ${formatDistanceToNow(last.at, { locale: pl, addSuffix: true })}.`
        : `Nie udało się wysłać harmonogramu: ${last.error ?? "błąd serwera"}`;

  return (
    <Section title="Powiadomienia przy zamkniętej aplikacji">
      {!prefs.enabled && (
        <p className="ui-hint mb-3">
          W przeglądarce przypomnienia działają, gdy aplikacja jest otwarta. Przy zamkniętej dzwoni aplikacja na Androida.
          Ważny termin możesz też dodać do kalendarza telefonu w oknie „Nowy termin”.
        </p>
      )}
      {/* Własny serwer ma mało kto: pola czekają zwinięte, a rozwijają się, gdy serwer działa albo zgłosił błąd. */}
      <details className={cn(cardVariant("inset"), "disclosure group px-4 py-3")} open={ownServerOpen || undefined} data-testid="push-own-server">
        <summary className="cursor-pointer title-card select-none coarse:min-h-11 coarse:content-center">Mam własny serwer powiadomień</summary>
        <div className="mt-3 space-y-3">
        <p className="ui-hint">
          Przypomnienia notatek, Grafik na jutro, raport dnia i tygodnia, problemy i materiał z budowy przyjdą o czasie także wtedy,
          gdy aplikacja jest zamknięta. Wysyła je Twój serwer powiadomień.
          Trafiają na niego terminy i tytuły na 14 dni — bez treści notatek, a z notatek prywatnych bez tytułów.
        </p>
        {support !== "ok" ? (
          // C3: to stan przeglądarki, nie awaria — neutralny tekst zamiast czerwonego.
          <p role="status" className="ui-hint">
            {support === "ios-browser"
              ? "Na iPhonie dodaj aplikację do ekranu początkowego (Udostępnij → Do ekranu początkowego) i otwórz ją stamtąd."
              : "Ta przeglądarka nie obsługuje powiadomień push."}
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <label htmlFor="push-server" className="sr-only">Adres serwera powiadomień</label>
              <Input
                id="push-server"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="https://powiadomienia.example.pl"
                value={server}
                onChange={(e) => setServer(e.target.value)}
                disabled={prefs.enabled || busy !== null}
                className="font-mono text-sm"
              />
              <LocalServerNote urls={[server]} />
              <label htmlFor="push-token" className="sr-only">Token serwera powiadomień</label>
              <Input
                id="push-token"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={prefs.enabled && prefs.tokenKind === "device" ? "Urządzenie ma własny token" : "Token serwera"}
                maxLength={PUSH_TOKEN_MAX}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                disabled={prefs.enabled || busy !== null}
                className="font-mono text-sm"
                data-testid="push-token"
              />
              {prefs.enabled && prefs.tokenKind === "device" && (
                <p className="ui-hint">Token serwera nie jest zapisany na tym urządzeniu — serwer wydał mu własny, ważny tylko dla tej subskrypcji.</p>
              )}
              {prefs.enabled ? (
                <Button type="button" variant="outline" className="pressable shrink-0 sm:self-start" disabled={busy !== null}
                  onClick={() => void run("off", async () => { await disablePush(); if (pushToken.get() === "") setToken(""); }, "Powiadomienia przy zamkniętej aplikacji wyłączone")}>
                  {spinOff && <Loader2 className="size-4 animate-spin" />}Wyłącz
                </Button>
              ) : (
                <Button type="button" className="pressable shrink-0 sm:self-start" disabled={busy !== null || !server.trim() || !token.trim()} onClick={onEnable}>
                  {spinOn && <Loader2 className="size-4 animate-spin" />}Włącz
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className={cn("text-xs", last && !last.ok ? "text-destructive-ink" : "text-muted-foreground")}>{status}</p>
              {prefs.enabled && summary && (
                <p className={cn("text-xs", summary.dropped > 0 ? "text-warning-ink" : "text-muted-foreground")}>
                  Serwer przyjmuje do {summary.limit} przypomnień: wysłano {summary.sent} z {summary.total}.
                  {summary.dropped > 0 && ` ${droppedText(summary)}`}
                </p>
              )}
              {prefs.enabled && (
                <Button type="button" size="sm" variant="outline" className="pressable gap-1.5" disabled={busy !== null}
                  onClick={() => void run("test", sendTestPush, "Wysłano próbne powiadomienie")}>
                  {busy === "test" ? <Loader2 className="size-3.5 animate-spin" /> : <BellRing className="size-3.5" />}Wyślij próbne
                </Button>
              )}
            </div>
          </>
        )}
        </div>
      </details>
      <div className="mt-3 space-y-2">
        {prefs.enabled && <p className="ui-hint">Co ma przypominać, gdy aplikacja jest zamknięta:</p>}
        {prefs.enabled && PUSH_CATEGORIES.map((c) => (
          <ToggleRow
            key={c.id}
            label={c.label}
            desc={`Po wyłączeniu terminy tej kategorii nie trafiają na serwer.`}
            checked={!(prefs.off ?? []).includes(c.id)}
            onCheck={(on) => setPushCategory(c.id, on)}
          />
        ))}
        <QuietHoursRow />
        {prefs.enabled && <MorningSummaryRow />}
        <SnoozeChoiceRow />
        <NotifyHistory />
      </div>
    </Section>
  );
}

/**
 * APK (F1): alarmy planuje sam telefon — bez serwera i bez sieci. Zgoda systemowa, próbny alarm
 * i stan ostatniego planowania; kategorie te same co w PWA.
 */
function NativeAlarmSettings() {
  const alarms = nativeAlarmPrefs.use();
  const off = pushPrefs.use().off ?? [];
  const [busy, setBusy] = useState(false);

  const run = async (fn: (m: Awaited<ReturnType<typeof loadNativeSink>>) => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await fn(await loadNativeSink());
      toast.success(done);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const last = alarms.last;
  const status = !alarms.enabled
    ? "Wyłączone — przypomnienia działają tylko przy otwartej aplikacji."
    : !last
      ? "Włączone — alarmy zaplanują się za chwilę."
      : last.ok
        ? `Włączone — zaplanowane terminy: ${last.count ?? 0}, ${formatDistanceToNow(last.at, { locale: pl, addSuffix: true })}.`
        : last.error ?? "Nie udało się zaplanować alarmów.";

  return (
    <Section title="Powiadomienia przy zamkniętej aplikacji">
      <div className="space-y-3">
        <ToggleRow
          label="Alarmy telefonu"
          desc="Przypomnienia przychodzą o czasie także przy zamkniętej aplikacji i bez sieci. Planuje je telefon, na 60 dni naprzód."
          checked={alarms.enabled}
          onCheck={(on) => {
            if (busy) return;
            void (on
              ? run((m) => m.enableNativeAlarms(), "Alarmy włączone")
              : run((m) => m.disableNativeAlarms(), "Alarmy wyłączone"));
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className={cn("text-xs", alarms.enabled && last && !last.ok ? "text-destructive-ink" : "text-muted-foreground")}>{status}</p>
          {alarms.enabled && (
            <Button type="button" size="sm" variant="outline" className="pressable gap-1.5" disabled={busy}
              onClick={() => void run((m) => m.scheduleTestAlarm(), "Próbny alarm przyjdzie za minutę — możesz zamknąć aplikację")}>
              <BellRing className="size-3.5" />Próbny alarm za minutę
            </Button>
          )}
        </div>
        {alarms.enabled && <AlarmReliability />}
        {alarms.enabled && (
          <ToggleRow
            label="Pilne jak budzik"
            desc="Alarm przed zmianą i przypomnienia notatek z wysokim priorytetem dzwonią dźwiękiem budzika — z głośnością budzika, także przy wyciszonym dzwonku."
            checked={alarms.urgent === true}
            onCheck={(on) => nativeAlarmPrefs.set({ ...nativeAlarmPrefs.get(), urgent: on ? true : undefined })}
          />
        )}
      </div>
      <div className="mt-3 space-y-2">
        <p className="ui-hint">Co ma przypominać, gdy aplikacja jest zamknięta:</p>
        {PUSH_CATEGORIES.map((c) => (
          <ToggleRow
            key={c.id}
            label={c.label}
            desc="Po wyłączeniu telefon nie planuje alarmów tej kategorii."
            checked={!off.includes(c.id)}
            onCheck={(on) => setPushCategory(c.id, on)}
          />
        ))}
        <QuietHoursRow />
        <MorningSummaryRow />
        <SnoozeChoiceRow />
        <NotifyHistory />
      </div>
    </Section>
  );
}

/**
 * C1 planu powiadomień: godziny ciszy — wspólne dla Web Push i alarmów telefonu (`kaczy.push.v1`). Termin z okna
 * przychodzi na jego koniec; alarm przed zmianą, koniec próby i koniec przerwy — o czasie.
 */
function QuietHoursRow() {
  const quiet = pushPrefs.use().quiet;
  const set = (patch: Partial<NonNullable<typeof quiet>>) => setQuietHours({ ...(quiet ?? DEFAULT_QUIET_HOURS), ...patch });
  const timeCls = "text-xs bg-background border border-border/60 rounded-control px-2 py-1 text-foreground coarse:h-11 coarse:px-3";
  return (
    <div className="space-y-2" data-testid="quiet-hours">
      <ToggleRow
        label="Godziny ciszy"
        desc="Przypomnienia z tych godzin przychodzą na ich koniec. Alarm przed zmianą, koniec próby i koniec przerwy — o czasie."
        checked={!!quiet}
        onCheck={(on) => setQuietHours(on ? DEFAULT_QUIET_HOURS : null)}
      />
      {quiet && (
        <div className="flex flex-wrap items-center gap-2 px-1 text-xs text-muted-foreground">
          <span>od</span>
          <input type="time" value={quiet.from} aria-label="Godziny ciszy: początek" onChange={(e) => e.target.value && set({ from: e.target.value })} className={timeCls} />
          <span>do</span>
          <input type="time" value={quiet.to} aria-label="Godziny ciszy: koniec" onChange={(e) => e.target.value && set({ to: e.target.value })} className={timeCls} />
        </div>
      )}
      {quiet && (
        <>
          {/* B2.12: osobne okno na noce kończące się w sobotę i niedzielę (dłuższe spanie). */}
          <ToggleRow
            label="Inne godziny w weekend"
            desc="Noc z piątku na sobotę i z soboty na niedzielę."
            checked={!!quiet.weekend}
            onCheck={(on) => setQuietHours({ ...quiet, weekend: on ? { from: quiet.from, to: "09:00" } : undefined })}
          />
          {quiet.weekend && (
            <div className="flex flex-wrap items-center gap-2 px-1 text-xs text-muted-foreground">
              <span>w weekend od</span>
              <input type="time" value={quiet.weekend.from} aria-label="Cisza w weekend: początek" onChange={(e) => e.target.value && set({ weekend: { ...quiet.weekend!, from: e.target.value } })} className={timeCls} />
              <span>do</span>
              <input type="time" value={quiet.weekend.to} aria-label="Cisza w weekend: koniec" onChange={(e) => e.target.value && set({ weekend: { ...quiet.weekend!, to: e.target.value } })} className={timeCls} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * C2 planu powiadomień: jedno powiadomienie rano z planem dnia (zmiana, przypomnienia, serwis, dostawy, terminy usterek) — wspólne
 * dla Web Push i alarmów telefonu (`kaczy.push.v1`). Serwis, dostawa i termin usterki „dziś” przychodzą w nim zamiast osobno.
 */
function MorningSummaryRow() {
  const { morning, morningPlain } = pushPrefs.use();
  return (
    <div className="space-y-2" data-testid="morning-summary">
      <ToggleRow
        label="Poranne podsumowanie"
        desc="Jedno powiadomienie z planem dnia: zmiana, przypomnienia, serwis, dostawy i terminy usterek. Stuknięcie otwiera Dziś."
        checked={!!morning}
        onCheck={(on) => setMorningSummary(on ? DEFAULT_MORNING : null)}
      />
      {morning && (
        <div className="flex flex-wrap items-center gap-2 px-1 text-xs text-muted-foreground">
          <span>o</span>
          <input
            type="time"
            value={morning}
            aria-label="Poranne podsumowanie: godzina"
            onChange={(e) => e.target.value && setMorningSummary(e.target.value)}
            className="text-xs bg-background border border-border/60 rounded-control px-2 py-1 text-foreground coarse:h-11 coarse:px-3"
          />
        </div>
      )}
      {morning && (
        <ToggleRow
          label="Podsumowanie bez szczegółów"
          desc="Zmiana i same liczby, bez tytułów notatek i nazw budów. Na zablokowanym ekranie nikt ich nie przeczyta."
          checked={!!morningPlain}
          onCheck={setMorningPlain}
        />
      )}
    </div>
  );
}

/**
 * C5 planu powiadomień: na ile odkłada „Odłóż” w powiadomieniu. Zmienia się też sam — na ostatni wybór przy
 * odkładaniu w aplikacji (`ReminderQuickActions`).
 */
function SnoozeChoiceRow() {
  const snooze = pushPrefs.use().snooze ?? "in10";
  return (
    <div className="space-y-1 px-1" data-testid="snooze-choice">
      <label className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>Przycisk „Odłóż” w powiadomieniu</span>
        <Select
          value={snooze}
          onChange={(e) => { const k = cleanSnoozeKind(e.target.value); if (k) setSnoozeChoice(k); }}
          size="sm"
        >
          {SNOOZE_KINDS.map((k) => <option key={k} value={k}>{SNOOZE_CHOICE_LABEL[k]}</option>)}
        </Select>
      </label>
      <p className="ui-meta">Zapamiętuje też ostatni wybór przy odkładaniu w aplikacji. „Wieczorem” po 17:30 odkłada o godzinę.</p>
    </div>
  );
}
