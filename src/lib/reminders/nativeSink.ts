import { LocalNotifications, type ActionPerformed } from "@capacitor/local-notifications";
import { logDiag } from "@/lib/diagnostics";
import { PUSH_CATEGORIES } from "@/lib/push/schedule";
import { pushPrefs } from "@/lib/push/prefs";
import { logNotify, notifyEventOf, readNotifyLog } from "@/lib/push/history";
import { DZIEN } from "@/lib/storage/names";
import { toast } from "@/lib/notify";
import { dispatchNotificationInput, INBOX_ACTION, SNOOZE_AT_ACTION } from "@/lib/notificationInput";
import { cleanSavedPlan, missedAlarms, missedMessage, planSnapshot, type SavedPlan } from "./missed";
import { SNOOZE_BUTTON_LABEL } from "@/lib/snoozeChoice";
import { yjsStore } from "@/lib/yjsStore";
import { CHANNEL_OTHER, CHANNEL_PREFIX, CHANNEL_URGENT, planNative, type NativeAlarm, type PendingAlarm } from "./nativePlan";
import { nativeAlarmPrefs, type ReminderSink, type ScheduleHorizon } from "./sink";

/**
 * Alarmy systemowe Androida przez `@capacitor/local-notifications` (F1.2). Ten plik wczytuje się
 * tylko w powłoce (`loadNativeSink`). Przypomnienie przychodzi bez serwera i bez sieci, także po
 * restarcie telefonu (wtyczka odtwarza alarmy sama); chwile są bezwzględne, więc zmiana strefy
 * ich nie przesuwa, a lista i tak przelicza się przy każdym otwarciu aplikacji.
 */

/** Kanały ważne (dźwięk i dymek): terminy umówione co do minuty. Reszta przychodzi cicho na pasek. */
const LOUD = new Set(["notatki", "grafik", "proby", "przerwa"]);

let prepared: Promise<void> | null = null;
let actionsLabel: string | null = null;

/**
 * Przyciski powiadomień. Napis „Odłóż” zależy od wyboru z C5 (`pushPrefs.snooze`); wtyczka wkleja przyciski do
 * powiadomienia już przy planowaniu, więc zmiana napisu planuje alarmy od nowa (`planNative`, `snoozeLabel`).
 */
async function registerActions(label: string): Promise<void> {
  if (actionsLabel === label) return;
  await LocalNotifications.registerActionTypes({
    types: [
      // A5: trzeci przycisk z polem tekstowym („piątek 8:00”) — Android pokazuje najwyżej trzy.
      { id: "note-snooze", actions: [{ id: "snooze10", title: label }, { id: "done", title: "Gotowe" }, { id: SNOOZE_AT_ACTION, title: "Odłóż do…", input: true }] },
      { id: "note", actions: [{ id: "done", title: "Gotowe" }] },
      { id: "shift-end", actions: [{ id: "shift-done", title: "Koniec zmiany" }] },
      { id: "capture", actions: [{ id: INBOX_ACTION, title: "Dopisz do Skrzynki", input: true }] },
    ],
  });
  actionsLabel = label;
}

let urgentReady: Promise<boolean> | null = null;
/**
 * A6: kanał „Pilne” z dźwiękiem budzika — z naszej wtyczki Java. Starsze APK bez niej: `false`, pilne idą zwykłym
 * kanałem kategorii (lepiej bez budzika niż na kanale, którego nie ma — wtedy alarm nie przyszedłby wcale).
 */
function ensureUrgentChannel(): Promise<boolean> {
  return (urgentReady ??= import("./reliabilityNative")
    .then((m) => m.Reliability.alarmChannel({
      id: CHANNEL_URGENT,
      name: "Pilne — jak budzik",
      description: "Alarm przed zmianą i przypomnienia notatek z wysokim priorytetem. Dźwięk budzika.",
    }))
    .then(() => true, (e) => { logDiag("warn", "alarms", "kanał pilny niedostępny", e); urgentReady = null; return false; }));
}

/** Napis przycisku „Odłóż” teraz; „Odłóż do 18:00” odkłada do najbliższej 18:00 (`notificationSnoozeAt`). */
const snoozeLabel = (): string => SNOOZE_BUTTON_LABEL[pushPrefs.get().snooze ?? "in10"];

/** Kanały, przyciski i obsługa stuknięcia — raz na uruchomienie. Kanału nie da się potem zmienić z kodu, tylko w systemie. */
function prepare(): Promise<void> {
  return (prepared ??= (async () => {
    for (const c of PUSH_CATEGORIES) {
      await LocalNotifications.createChannel({
        id: `${CHANNEL_PREFIX}${c.id}`,
        name: c.label,
        importance: LOUD.has(c.id) ? 4 : 3,
        // Notatki na zablokowanym ekranie bez tytułu — tytuł bywa prywatny.
        visibility: c.id === "notatki" ? 0 : 1,
        vibration: true,
      });
    }
    await LocalNotifications.createChannel({ id: CHANNEL_OTHER, name: "Pozostałe", importance: 3, visibility: 1 });
    await LocalNotifications.addListener("localNotificationActionPerformed", (e) => { void onAction(e); });
  })().catch((e) => {
    prepared = null;
    throw e;
  }));
}

/** Tylko ścieżka w obrębie aplikacji — jak w `public/sw-notifications.js`. */
const safeUrl = (u: unknown): string => (typeof u === "string" && /^\/(?![/\\])/.test(u) ? u : "/");

/**
 * Stuknięcie i przyciski. Akcje idą tą samą drogą co z service workera: jako wiadomość, której
 * słuchają `useReminderNotifications`, `useShiftEndAction` i `useViewRoute`. Bez kontenera workera
 * (stary WebView) aplikacja wczytuje się pod adresem z `?akcja=…` i wykonuje ją po starcie.
 */
async function onAction(e: ActionPerformed): Promise<void> {
  // Stuknięcie przy zamkniętej aplikacji przychodzi zaraz po starcie: czekamy na dane i na pierwsze
  // malowanie z notatkami, inaczej „Gotowe” nie znalazłoby jeszcze notatki.
  await yjsStore.ready();
  await new Promise((r) => setTimeout(r, 300));
  const extra = (e.notification.extra ?? {}) as { url?: unknown; noteId?: unknown; shiftDay?: unknown; key?: unknown };
  const url = safeUrl(extra.url);
  const action = e.actionId === "tap" ? "" : e.actionId;
  // A5: odpowiedź z pola tekstowego — wykonuje ją strona (`notificationInput.ts`), bez przechodzenia do widoku.
  const text = typeof e.inputValue === "string" ? e.inputValue.trim() : "";
  const key = typeof extra.key === "string" ? extra.key : undefined;
  if (action === INBOX_ACTION || action === SNOOZE_AT_ACTION) {
    void logNotify({ at: Date.now(), src: "alarm", ev: action === INBOX_ACTION ? "inbox" : "snooze", title: e.notification.title ?? "", url, id: e.notification.id, key });
    if (text) dispatchNotificationInput(action === INBOX_ACTION ? { kind: "inbox", text } : { kind: "snooze-at", text, noteId: typeof extra.noteId === "string" ? extra.noteId : "", ...(key ? { key } : {}) });
    return;
  }
  void logNotify({ at: Date.now(), src: "alarm", ev: notifyEventOf(action), title: e.notification.title ?? "", url, id: e.notification.id, key });
  const sw = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  const post = (data: unknown) => sw?.dispatchEvent(new MessageEvent("message", { data }));
  if (action === "shift-done" && typeof extra.shiftDay === "string") {
    if (sw) post({ type: "shift-action", action, dayKey: extra.shiftDay });
    else {
      await (await import("@/lib/actionMark")).putActionMark(extra.shiftDay);
      window.location.assign(`/grafik?akcja=shift-done&dzien=${encodeURIComponent(extra.shiftDay)}`);
    }
    return;
  }
  if (action && typeof extra.noteId === "string") {
    if (sw) post({ type: "notification-action", action, noteId: extra.noteId, key });
    else {
      const { noteActionKey, putActionMark } = await import("@/lib/actionMark");
      await putActionMark(noteActionKey(action, extra.noteId));
      window.location.assign(`${url}${url.includes("?") ? "&" : "?"}akcja=${encodeURIComponent(action)}`);
    }
    return;
  }
  if (sw) post({ type: "open-url", url });
  else window.location.assign(url);
}

const toNotification = (a: NativeAlarm) => ({
  id: a.id,
  title: a.title,
  body: a.body,
  channelId: a.channel,
  actionTypeId: a.actions,
  group: a.group,
  groupSummary: a.groupSummary,
  // `allowWhileIdle`: alarm budzi telefon także w trybie uśpienia (Doze).
  schedule: { at: new Date(a.at), allowWhileIdle: true },
  extra: { key: a.key, url: a.url, h: a.hash, noteId: a.noteId, shiftDay: a.shiftDay },
});

async function pendingAlarms(): Promise<PendingAlarm[]> {
  const { notifications } = await LocalNotifications.getPending();
  return notifications.map((n) => {
    const h = (n.extra as { h?: unknown } | null | undefined)?.h;
    return { id: n.id, hash: typeof h === "string" ? h : undefined };
  });
}

async function granted(): Promise<boolean> {
  return (await LocalNotifications.checkPermissions()).display === "granted";
}

/** Przebiegi jeden po drugim: dwa naraz czytałyby tę samą listę oczekujących i planowały podwójnie. */
let queue: Promise<void> = Promise.resolve();

async function replaceNow(items: Parameters<ReminderSink["replace"]>[0], horizon?: ScheduleHorizon): Promise<void> {
  try {
    if (!(await granted())) {
      nativeAlarmPrefs.set({ ...nativeAlarmPrefs.get(), last: { at: Date.now(), ok: false, error: "Brak zgody na powiadomienia — włącz je w ustawieniach telefonu." } });
      return;
    }
    await prepare();
    const label = snoozeLabel();
    await registerActions(label);
    const urgentOn = nativeAlarmPrefs.get().urgent === true && await ensureUrgentChannel();
    const plan = planNative(items, await pendingAlarms(), Date.now(), horizon, label, urgentOn);
    if (plan.cancel.length) await LocalNotifications.cancel({ notifications: plan.cancel.map((id) => ({ id })) });
    if (plan.schedule.length) await LocalNotifications.schedule({ notifications: plan.schedule.map(toNotification) });
    // A7: zapamiętany plan. Przy widocznej, już sprawdzonej aplikacji minione terminy widział użytkownik — nowy
    // `savedAt`; schowana albo jeszcze niesprawdzona — minione zostają do `reportMissed`.
    const prev = readPlan();
    const now = Date.now();
    const next = planSnapshot(items, now);
    if (prev && (!checked || document.visibilityState !== "visible")) {
      const pastUnchecked = prev.items.filter((i) => i.at > prev.savedAt && i.at <= now);
      writePlan({ savedAt: prev.savedAt, items: [...pastUnchecked, ...next.items] });
    } else writePlan(next);
    const exact = (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === "granted";
    nativeAlarmPrefs.set({ ...nativeAlarmPrefs.get(), last: { at: Date.now(), ok: true, count: items.length, exact } });
  } catch (e) {
    logDiag("error", "alarms", "planowanie alarmów nieudane", e);
    nativeAlarmPrefs.set({ ...nativeAlarmPrefs.get(), last: { at: Date.now(), ok: false, error: "Nie udało się zaplanować alarmów." } });
  }
}

/**
 * C4: powiadomienia wiszące w zasobniku przy otwarciu aplikacji — Android nie podaje godziny ani naszego klucza,
 * więc wpis ma chwilę otwarcia i numer alarmu (raz na numer i tytuł, nie przy każdym otwarciu).
 */
async function logTray(): Promise<void> {
  const { notifications } = await LocalNotifications.getDeliveredNotifications();
  if (!notifications.length) return;
  const seen = new Set((await readNotifyLog()).filter((x) => x.src === "alarm" && x.id !== undefined).map((x) => `${x.id}|${x.title}`));
  const now = Date.now();
  await logNotify(...notifications
    .map((n) => ({ id: n.id, title: n.title ?? "" }))
    .filter((n) => n.title && !seen.has(`${n.id}|${n.title}`))
    .map((n) => ({ at: now, src: "alarm" as const, ev: "tray" as const, title: n.title, id: n.id })));
}

const PLAN_KEY = DZIEN.alarmsPlan;
function readPlan(): SavedPlan | null {
  try { return cleanSavedPlan(JSON.parse(localStorage.getItem(PLAN_KEY) ?? "null")); } catch { return null; }
}
function writePlan(plan: SavedPlan): void {
  try { localStorage.setItem(PLAN_KEY, JSON.stringify(plan)); } catch { /* bez localStorage — bez A7 */ }
}

/**
 * `savedAt` w zapamiętanym planie znaczy „do tej chwili aplikacja była na ekranie”: terminy po nim, a przed
 * sprawdzeniem, przyszły przy zamkniętej (albo schowanej) aplikacji. Przesuwa go widoczne planowanie, schowanie
 * aplikacji i samo sprawdzenie.
 */
function markSeen(now: number): void {
  const plan = readPlan();
  if (plan) writePlan({ savedAt: now, items: plan.items.filter((i) => i.at > now) });
}

/** Od wczytania strony: czy terminy z czasu zamknięcia zostały już sprawdzone (do tej pory planowanie ich nie zdejmuje). */
let checked = false;

/**
 * A7: po otwarciu albo powrocie do aplikacji — alarmy spoza notatek, które minęły przy zamkniętej aplikacji i nie
 * zostały obsłużone z powiadomienia: dymek z listą i wpisy w historii (C4).
 */
async function reportMissed(): Promise<void> {
  const plan = readPlan();
  const now = Date.now();
  checked = true;
  if (!plan) return;
  const missed = missedAlarms(plan, now, await readNotifyLog());
  markSeen(now);
  if (!missed.length) return;
  await logNotify(...missed.map((i) => ({ at: i.at, src: "alarm" as const, ev: "due" as const, title: i.title, url: i.url })));
  const { title, description } = missedMessage(missed);
  toast(title, { description, duration: 12_000, id: "alarms-missed" });
}

let watching = false;
function watchReturn(): void {
  if (watching) return;
  watching = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void reportMissed().catch(() => { /* bez A7 */ });
    else markSeen(Date.now());
  });
}

export const nativeSink: ReminderSink = {
  id: "native",
  // Przy okazji podpina obsługę stuknięć — wołane zaraz po starcie (`PushScheduleSync`).
  available: () => granted().then(async (ok) => {
    if (ok) {
      await prepare();
      // Najpierw zasobnik, potem „przy zamkniętej aplikacji” — kolejka zapisu historii zachowuje tę kolejność.
      void logTray().then(reportMissed).catch(() => { /* historia nie jest konieczna */ });
      watchReturn();
    }
    return ok;
  }).catch(() => false),
  replace(items, _keepalive, horizon) {
    const run = queue.then(() => replaceNow(items, horizon));
    queue = run;
    return run;
  },
  async clear() {
    await queue;
    const pending = await pendingAlarms();
    if (pending.length) await LocalNotifications.cancel({ notifications: pending.map(({ id }) => ({ id })) });
  },
};

/** Włączenie z Ustawień: prośba o zgodę (Android 13+), potem `PushScheduleSync` planuje listę. */
export async function enableNativeAlarms(): Promise<void> {
  const state = (await LocalNotifications.requestPermissions()).display;
  if (state !== "granted") throw new Error("Brak zgody na powiadomienia. Włącz je w ustawieniach telefonu: Aplikacje → NOTKI → Powiadomienia.");
  await prepare();
  nativeAlarmPrefs.set({ enabled: true });
}

export async function disableNativeAlarms(): Promise<void> {
  nativeAlarmPrefs.set({ enabled: false });
  await nativeSink.clear();
}

/** Próbny alarm za minutę — sprawdza zgodę, kanał i dokładność przy zamkniętej aplikacji. */
export async function scheduleTestAlarm(): Promise<void> {
  await prepare();
  await LocalNotifications.schedule({
    notifications: [{
      id: 1, title: "Próbny alarm NOTKI", body: "Alarmy działają także przy zamkniętej aplikacji.",
      channelId: `${CHANNEL_PREFIX}notatki`, schedule: { at: new Date(Date.now() + 60_000), allowWhileIdle: true }, extra: { url: "/" },
    }],
  });
}
