import { toast } from "@/lib/notify";
import { logDiag } from "@/lib/diagnostics";
import { isChunkError } from "@/lib/chunkError";

/**
 * Błędy Pracy z przyczyną i wyjściem (P2.2 planu Pracy 2026-12-08). Zamiast samego „Nie udało się…”
 * opis mówi, co poszło nie tak i co zrobić; błąd trafia do dziennika diagnostyki (Ustawienia → Diagnostyka).
 */

export const isQuota = (err: unknown) => {
  const e = err as { name?: string; code?: number } | null;
  return !!e && (e.name === "QuotaExceededError" || e.code === 22 || e.name === "NS_ERROR_DOM_QUOTA_REACHED");
};

/** Nie dało się pobrać kawałka aplikacji (leniwy import) — zwykle brak sieci przy pierwszym użyciu. */
const isChunkLoad = (err: unknown) => isChunkError(err instanceof Error ? err.message : "");

/** Błąd, którego treść jest już zdaniem dla użytkownika — ponowienie bez zmian nic nie da. */
export class ExplainedError extends Error {}

/** Opis przyczyny błędu dla komunikatu. */
export function failureReason(err: unknown): string {
  if (err instanceof ExplainedError) return err.message;
  if (isQuota(err)) return "Brakuje miejsca w pamięci przeglądarki. Usuń stare zdjęcia albo zrób kopię zapasową i spróbuj ponownie.";
  if (isChunkLoad(err) || (typeof navigator !== "undefined" && navigator.onLine === false && err instanceof TypeError)) {
    return "Brak sieci, a tej części aplikacji nie było jeszcze na telefonie. Połącz się raz z internetem i spróbuj ponownie.";
  }
  if ((err as { name?: string } | null)?.name === "NotAllowedError") return "Przeglądarka nie pozwoliła na to działanie. Stuknij w stronę i spróbuj ponownie.";
  return "Spróbuj ponownie. Gdy błąd wraca, jego opis jest w Ustawieniach → Diagnostyka.";
}

/** Komunikat błędu z przyczyną, opcjonalnym „Ponów” i wpisem w diagnostyce. */
export function failToast(title: string, err?: unknown, retry?: () => void): void {
  logDiag("error", "praca", title, err);
  toast.error(title, {
    description: failureReason(err),
    ...(retry ? { action: { label: "Ponów", onClick: retry } } : {}),
  });
}

/** Schowek odmówił (brak uprawnień albo przeglądarka bez schowka) — tekst trzeba skopiować ręcznie. */
export function copyFailed(where = "Zaznacz tekst i skopiuj go ręcznie."): void {
  toast.error("Nie udało się skopiować", { description: `Przeglądarka nie dała dostępu do schowka. ${where}` });
}
