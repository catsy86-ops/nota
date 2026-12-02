import { TAP } from "@/lib/platform";
import { OnceHint } from "./OnceHint";

/** Jednorazowa podpowiedź przy pierwszym wejściu do Grafiku: jak nanosić zmiany. Znika na zawsze po zamknięciu. */
export function ShiftsHint() {
  return (
    <OnceHint id="shifts-hint" label="Grafik" title="Pierwszy raz w Grafiku?" testId="shifts-hint">
      Wybierz zmianę na palecie, potem {TAP.toLowerCase()} dni w kalendarzu,
      a zmiana się naniesie. Powtarzalny układ (np. 4 dni pracy, 4 wolne) ustawisz przyciskiem „Cykl”. Podsumowanie niżej liczy godziny i zarobek.
    </OnceHint>
  );
}
