import { notificationReach, REACH_TEXT } from "@/lib/notificationReach";
import { OnceHint } from "./OnceHint";

/** Jednorazowa podpowiedź przy pierwszym wejściu do Dziś (U15: opis z dawnego samouczka). Znika na zawsze po zamknięciu. */
export function TodayHint() {
  return (
    <OnceHint id="today-hint" label="Dziś" title="Pierwszy raz w Dziś?" testId="today-hint">
      Tu zbiera się cały dzień: przypomnienia, terminy, zmiana z Grafiku i powtórki z Nauki. Odhaczasz i znika.
      Przypomnienie dodane w notatce trafia też do Terminów i Kalendarza. {REACH_TEXT[notificationReach()]}
    </OnceHint>
  );
}
