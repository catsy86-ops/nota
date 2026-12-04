/**
 * A5 planu powiadomień: odpowiedź wpisana w polu powiadomienia alarmu (APK, `RemoteInput`). Wtyczka otwiera
 * aplikację i oddaje tekst `nativeSink.ts`, a ten wysyła zdarzenie okna; wykonują je `Index.tsx` (Skrzynka)
 * i `useReminderNotifications` (odłożenie do wpisanej chwili). Lekki moduł — wchodzi do paczki startowej.
 */
export const INBOX_ACTION = "inbox";
export const SNOOZE_AT_ACTION = "snooze-at";
const EVENT = "notki:notification-input";
/** Najdłuższy tekst z powiadomienia — reszta jest ucinana (pole Skrzynki i parser daty nie potrzebują więcej). */
const TEXT_MAX = 2000;

export type NotificationInput = { kind: "inbox"; text: string } | { kind: "snooze-at"; text: string; noteId: string };

export function dispatchNotificationInput(input: NotificationInput): void {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { ...input, text: input.text.slice(0, TEXT_MAX) } }));
}

/** Słucha odpowiedzi danego rodzaju; zwraca funkcję odpinającą. */
export function onNotificationInput<K extends NotificationInput["kind"]>(kind: K, fn: (input: Extract<NotificationInput, { kind: K }>) => void): () => void {
  const h = (e: Event) => {
    const d = (e as CustomEvent<unknown>).detail as Partial<NotificationInput> | null;
    if (!d || d.kind !== kind || typeof d.text !== "string" || !d.text.trim()) return;
    if (d.kind === "snooze-at" && typeof (d as { noteId?: unknown }).noteId !== "string") return;
    fn(d as Extract<NotificationInput, { kind: K }>);
  };
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}
