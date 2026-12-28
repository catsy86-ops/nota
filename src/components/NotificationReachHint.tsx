import { useState } from "react";
import { BellRing, CalendarPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { notificationReach, REACH_TEXT } from "@/lib/notificationReach";
import { loadNativeSink, nativeAlarmPrefs } from "@/lib/reminders/sink";
import { openSettingsTab } from "@/lib/settingsDeepLink";

/** Komputer ma swój kalendarz, telefon swój — a „Kalendarz” bez dopisku to dział aplikacji. */
const deviceCalendar = () => (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? "kalendarza telefonu" : "kalendarza komputera");

/**
 * Wspólna podpowiedź przy ustawianiu terminu (krok 4.3): kiedy przyjdzie powiadomienie i co zrobić, żeby przyszło
 * zawsze. `onCalendar` — zapis terminu razem z plikiem do kalendarza urządzenia; brak = bez przycisku.
 */
export function NotificationReachHint({ onCalendar, disabled, onLeave }: { onCalendar?: () => void; disabled?: boolean; onLeave: () => void }) {
  nativeAlarmPrefs.use(); // po włączeniu alarmów podpowiedź od razu mówi co innego
  const [enabling, setEnabling] = useState(false);
  const reach = notificationReach();
  /** Krok 4.4: w APK zgoda na alarmy tu, przy terminie, bez wychodzenia do Ustawień. Odmowa mówi, gdzie ją zmienić. */
  async function enableAlarms() {
    setEnabling(true);
    try {
      await (await loadNativeSink()).enableNativeAlarms();
      toast.success("Alarmy telefonu włączone");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Nie udało się włączyć alarmów");
    } finally {
      setEnabling(false);
    }
  }
  return (
    <div className="space-y-2" data-testid="reach-hint" data-reach={reach}>
      <p className="ui-hint">
        {REACH_TEXT[reach]}
        {reach === "open" && (
          <>{" "}<button type="button" className="coarse:inline-flex coarse:min-h-11 coarse:items-center font-medium text-primary-ink underline underline-offset-2 outline-hidden focus-visible:ring-2 focus-visible:ring-ring" onClick={() => { onLeave(); openSettingsTab("notifications"); }}>Ustawienia powiadomień</button></>
        )}
      </p>
      {reach === "apk-off" && (
        <Button type="button" size="sm" disabled={enabling} onClick={() => void enableAlarms()} className="h-auto min-h-9 w-full whitespace-normal py-1.5 coarse:min-h-11">
          <BellRing className="mr-1 size-4 shrink-0" aria-hidden />Włącz alarmy telefonu
        </Button>
      )}
      {onCalendar && reach !== "always" && (
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onCalendar} className="h-auto min-h-9 w-full whitespace-normal py-1.5 coarse:min-h-11">
          <CalendarPlus className="mr-1 size-4 shrink-0" aria-hidden />Zapisz i dodaj do {deviceCalendar()}
        </Button>
      )}
    </div>
  );
}
