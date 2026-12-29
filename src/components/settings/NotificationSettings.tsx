import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { useViewPrefs, setViewPref, VIEW_PREF_GROUPS } from "@/lib/viewPrefs";
import { dniPl, godzinPl } from "@/lib/plural";
import { REVIEW_DAY_NAMES } from "@/lib/weeklyReview";
import { cn } from "@/lib/utils";
import { ResetSectionButton, Section, ToggleRow } from "./SettingsShared";
import { ReviewSettings } from "./ReviewSettings";
import { PushSettings } from "./PushSettings";
import { getNotificationPermission } from "@/lib/notificationPermission";
import { isDesktopShell, isNativeShell } from "@/lib/native/platform";
import { setBadgeEnabled, setInboxBadgeEnabled, useBadgeEnabled, useInboxBadgeEnabled } from "@/lib/overdueBadge";
import { setReportNudges, useReportNudges } from "@/lib/study/reportNudgePrefs";

const PERMISSION_TEXT = {
  granted: "Włączone — przypomnienia pokażą się jako powiadomienia systemowe, gdy aplikacja jest otwarta (przy zamkniętej — patrz niżej).",
  default: "Przeglądarka zapyta o zgodę przy ustawieniu pierwszego przypomnienia.",
  denied: "Zablokowane w przeglądarce — przypomnienia pojawią się tylko w aplikacji. Zmienisz to w ustawieniach witryny (ikona kłódki przy adresie).",
  unsupported: "Ta przeglądarka nie obsługuje powiadomień — przypomnienia pojawią się tylko w aplikacji.",
} as const;

function NotificationStatus() {
  const state = getNotificationPermission();
  // APK: powiadomienia idą przez „Alarmy telefonu” niżej — karta o przeglądarce tylko by myliła.
  if (isNativeShell()) return null;
  if (isDesktopShell()) return (
    <Section title="Powiadomienia na komputerze">
      <p className="ui-hint">
        Przypomnienia przychodzą, gdy aplikacja jest otwarta, także zminimalizowana. Po zamknięciu okna zadzwoni tylko telefon z tymi samymi notatkami.
      </p>
    </Section>
  );
  return (
    <Section title="Status powiadomień w przeglądarce">
      <p className={cn("text-xs", state === "denied" ? "text-destructive-ink" : "text-muted-foreground")}>
        {PERMISSION_TEXT[state]}
      </p>
    </Section>
  );
}

/** Ustawienia → Powiadomienia: zgoda, alarmy telefonu, znaczek na ikonie i przypomnienia cykliczne (U3.2). */
export function NotificationSettings() {
  const prefs = useViewPrefs();
  const badgeEnabled = useBadgeEnabled();
  const inboxBadge = useInboxBadgeEnabled();
  const reportNudges = useReportNudges();

  return (
    <div className="space-y-4">
      <NotificationStatus />
      <PushSettings />
      <ToggleRow
        label="Liczba zaległych w tytule karty i na ikonie"
        desc="Pokazuje liczbę zaległych przypomnień jako „(3) NOTKI” na karcie i znaczek na ikonie zainstalowanej aplikacji."
        checked={badgeEnabled}
        onCheck={setBadgeEnabled}
      />
      <ToggleRow
        label="Skrzynka na znaczku aplikacji"
        desc="Dolicza nieposortowane notatki Skrzynki do znaczka na ikonie zainstalowanej aplikacji. Domyślnie wyłączone."
        checked={inboxBadge}
        onCheck={setInboxBadgeEnabled}
      />

      <ReviewSettings />
      <Section title={`Przypomnienie „Dziś” ${prefs.todayReminderTime ? `codziennie o ${prefs.todayReminderTime}` : prefs.todayReminderHours === 0 ? "(wyłączone)" : prefs.todayReminderHours >= 24 ? `co ${dniPl(Math.round(prefs.todayReminderHours / 24))}` : `co ${prefs.todayReminderHours} h`}`}>
        <Slider
          value={[prefs.todayReminderHours]}
          min={0} max={48} step={1}
          aria-label="Przypomnienie Dziś: co ile godzin"
          onValueChange={([v]) => setViewPref("todayReminderHours", v)}
          disabled={!!prefs.todayReminderTime}
        />
        <div className="flex items-center gap-2 mt-2">
          <span className="text-xs text-muted-foreground shrink-0">albo o stałej godzinie:</span>
          <input
            type="time"
            value={prefs.todayReminderTime}
            aria-label="Przypomnienie Dziś: stała godzina"
            onChange={(e) => setViewPref("todayReminderTime", e.target.value)}
            className="text-xs bg-background border border-border/60 rounded-control px-2 py-1 text-foreground coarse:h-11 coarse:px-3"
          />
          {prefs.todayReminderTime && (
            <button
              type="button"
              onClick={() => setViewPref("todayReminderTime", "")}
              className="text-xs text-muted-foreground hover:text-foreground underline coarse:min-h-11 coarse:px-2"
            >wyczyść</button>
          )}
        </div>
        <p className="ui-hint mt-1.5">
          {prefs.todayReminderTime
            ? `Powiadomienie pojawi się raz dziennie o ${prefs.todayReminderTime} (gdy masz notatki z dzisiaj).`
            : prefs.todayReminderHours === 0
              ? "Powiadomienie o notatkach z dzisiaj nie będzie się pojawiać."
              : `Powiadomienie pojawi się co najwyżej raz na ${godzinPl(prefs.todayReminderHours)} (gdy masz notatki z dzisiaj).`}
        </p>
      </Section>

      <Section title={`Przypomnienie „Ten tydzień” ${prefs.weekReminderTime ? `${["w niedzielę", "w poniedziałek", "we wtorek", "w środę", "w czwartek", "w piątek", "w sobotę"][prefs.weekReminderDay]} o ${prefs.weekReminderTime}` : "(wyłączone)"}`}>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={prefs.weekReminderDay}
            aria-label="Przypomnienie Ten tydzień: dzień"
            onChange={(e) => setViewPref("weekReminderDay", Number(e.target.value))}
            size="sm"
            disabled={!prefs.weekReminderTime}
          >
            {REVIEW_DAY_NAMES.map((d, i) => (
              <option key={d} value={i}>{d}</option>
            ))}
          </Select>
          <input
            type="time"
            value={prefs.weekReminderTime}
            aria-label="Przypomnienie Ten tydzień: godzina"
            onChange={(e) => setViewPref("weekReminderTime", e.target.value)}
            className="text-xs bg-background border border-border/60 rounded-control px-2 py-1 text-foreground coarse:h-11 coarse:px-3"
          />
          {prefs.weekReminderTime && (
            <button
              type="button"
              onClick={() => setViewPref("weekReminderTime", "")}
              className="text-xs text-muted-foreground hover:text-foreground underline coarse:min-h-11 coarse:px-2"
            >wyłącz</button>
          )}
        </div>
        <p className="ui-hint mt-1.5">
          {prefs.weekReminderTime
            ? "Raz w tygodniu, o wybranej porze, dostaniesz podsumowanie ostatnich 7 dni."
            : "Ustaw godzinę, aby otrzymywać cotygodniowe przypomnienie."}
        </p>
      </Section>

      <ToggleRow
        label="Podpowiedzi „Raport dnia/tygodnia gotowy”"
        desc="Po końcu zmiany dymek w aplikacji, a przy zgodzie powiadomienie systemowe. Osobno od powiadomień przy zamkniętej aplikacji."
        checked={reportNudges}
        onCheck={setReportNudges}
      />

      <ResetSectionButton title="przypomnienia" keys={VIEW_PREF_GROUPS.przypomnienia} />
    </div>
  );
}
