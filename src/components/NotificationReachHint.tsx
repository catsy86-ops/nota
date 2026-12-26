import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { notificationReach, REACH_TEXT } from "@/lib/notificationReach";
import { openSettingsTab } from "@/lib/settingsDeepLink";

/** Komputer ma swój kalendarz, telefon swój — a „Kalendarz” bez dopisku to dział aplikacji. */
const deviceCalendar = () => (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? "kalendarza telefonu" : "kalendarza komputera");

/**
 * Wspólna podpowiedź przy ustawianiu terminu (krok 4.3): kiedy przyjdzie powiadomienie i co zrobić, żeby przyszło
 * zawsze. `onCalendar` — zapis terminu razem z plikiem do kalendarza urządzenia; brak = bez przycisku.
 */
export function NotificationReachHint({ onCalendar, disabled, onLeave }: { onCalendar?: () => void; disabled?: boolean; onLeave: () => void }) {
  const reach = notificationReach();
  return (
    <div className="space-y-2" data-testid="reach-hint" data-reach={reach}>
      <p className="ui-hint">
        {REACH_TEXT[reach]}
        {(reach === "open" || reach === "apk-off") && (
          <>{" "}<button type="button" className="font-medium text-primary-ink underline underline-offset-2 outline-hidden focus-visible:ring-2 focus-visible:ring-ring" onClick={() => { onLeave(); openSettingsTab("general"); }}>Ustawienia powiadomień</button></>
        )}
      </p>
      {onCalendar && reach !== "always" && (
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onCalendar} className="h-auto min-h-9 w-full whitespace-normal py-1.5 coarse:min-h-11">
          <CalendarPlus className="mr-1 size-4 shrink-0" aria-hidden />Zapisz i dodaj do {deviceCalendar()}
        </Button>
      )}
    </div>
  );
}
