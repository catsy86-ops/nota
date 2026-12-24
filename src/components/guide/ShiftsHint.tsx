import { TAP } from "@/lib/platform";
import { OnceHint } from "./OnceHint";

/** Jednorazowa podpowiedź przy pierwszym wejściu do Grafiku: jak nanosić zmiany. Znika na zawsze po zamknięciu.
 *  Dwa krótkie zdania: dłuższa spychała na telefonie „Cykl” pod dolny pasek (2.5). */
export function ShiftsHint() {
  return (
    <OnceHint id="shifts-hint" label="Grafik" title="Pierwszy raz w Grafiku?" testId="shifts-hint">
      Wybierz zmianę i {TAP.toLowerCase()} dni. Powtarzalny układ nałoży „Cykl”.
    </OnceHint>
  );
}
