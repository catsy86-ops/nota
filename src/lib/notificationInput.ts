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

export type NotificationInput = { kind: "inbox"; text: string } | { kind: "snooze-at"; text: string; noteId: string; key?: string };

/**
 * Odpowiedzi bez słuchacza danego rodzaju — przy zimnym starcie z powiadomienia wtyczka oddaje tekst, zanim
 * widok zdąży się zamontować. Pierwszy słuchacz danego rodzaju je odbiera.
 */
const waiting: NotificationInput[] = [];
const listening: Record<NotificationInput["kind"], number> = { inbox: 0, "snooze-at": 0 };

export function dispatchNotificationInput(input: NotificationInput): void {
  const clean = { ...input, text: input.text.slice(0, TEXT_MAX) } as NotificationInput;
  if (listening[clean.kind] === 0) { waiting.push(clean); return; }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: clean }));
}

const valid = (d: Partial<NotificationInput> | null): d is NotificationInput =>
  !!d && (d.kind === "inbox" || d.kind === "snooze-at") && typeof d.text === "string" && !!d.text.trim()
  && (d.kind !== "snooze-at" || (typeof (d as { noteId?: unknown }).noteId === "string" && !!(d as { noteId: string }).noteId));

/** Słucha odpowiedzi danego rodzaju (także tych, które przyszły przed nim); zwraca funkcję odpinającą. */
export function onNotificationInput<K extends NotificationInput["kind"]>(kind: K, fn: (input: Extract<NotificationInput, { kind: K }>) => void): () => void {
  const h = (e: Event) => {
    const d = (e as CustomEvent<unknown>).detail as Partial<NotificationInput> | null;
    if (valid(d) && d.kind === kind) fn(d as Extract<NotificationInput, { kind: K }>);
  };
  window.addEventListener(EVENT, h);
  listening[kind]++;
  for (let i = 0; i < waiting.length;) {
    const w = waiting[i];
    if (w.kind === kind) { waiting.splice(i, 1); if (valid(w)) fn(w as Extract<NotificationInput, { kind: K }>); } else i++;
  }
  return () => { window.removeEventListener(EVENT, h); listening[kind]--; };
}
