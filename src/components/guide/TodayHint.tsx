import { notificationReach, REACH_TEXT } from "@/lib/notificationReach";
import { OnceHint } from "./OnceHint";

/** Jednorazowa podpowiedź przy pierwszym wejściu do Dziś (U15: opis z dawnego samouczka). Znika na zawsze po zamknięciu. */
export function TodayHint() {
  const reach = notificationReach();
  return (
    <OnceHint id="today-hint" label="Dziś" title="Pierwszy raz w Dziś?" testId="today-hint">
      Tu masz cały dzień: terminy, zmianę i listy. {reach !== "always" && REACH_TEXT[reach]}
    </OnceHint>
  );
}
