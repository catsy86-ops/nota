import { NATIVE_HORIZON_DAYS, PUSH_CATEGORIES, type PushItem } from "@/lib/push/schedule";
import type { ScheduleHorizon } from "./sink";
import { SNOOZE_BUTTON_LABEL } from "@/lib/snoozeChoice";

/** Rodzaje przycisków z polem tekstowym (A5) i wersja ich zestawu w skrócie alarmu. */
const INPUT_ACTIONS = new Set<AlarmActions>(["note-snooze", "capture"]);
const ACTIONS_REV = "a5";

/** Domyślny napis — alarmy zaplanowane przed C5 mają ten sam skrót i zostają nietknięte. */
const DEFAULT_SNOOZE_LABEL = SNOOZE_BUTTON_LABEL.in10;

/**
 * Plan alarmów systemowych dla powłoki Androida (F1.2): numery, kanały, różnica względem tego,
 * co system już ma, i alarm-strażnik. Czyste funkcje — wtyczkę woła `nativeSink.ts`.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Android przyjmuje numer powiadomienia jako dodatni `int`. */
const ID_MASK = 0x7fffffff;
/** Stały numer strażnika; zwykły alarm, który by na niego trafił, przesuwa się dalej. */
const SENTINEL_ID = ID_MASK;
const SENTINEL_KEY = "sentinel";
export const CHANNEL_PREFIX = "notki-";
export const CHANNEL_OTHER = `${CHANNEL_PREFIX}inne`;
/** A6: kanał z dźwiękiem budzika (tworzy go `ReliabilityPlugin.alarmChannel`). */
export const CHANNEL_URGENT = `${CHANNEL_PREFIX}pilne`;

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

const alarmId = (key: string): number => fnv1a(key) & ID_MASK;

/** Kanał Androida z kategorii przypomnienia (`PUSH_CATEGORIES`) — użytkownik wycisza je osobno w systemie. */
function channelOf(key: string): string {
  const cat = PUSH_CATEGORIES.find((c) => c.prefixes.some((p) => key.startsWith(p)));
  return cat ? `${CHANNEL_PREFIX}${cat.id}` : CHANNEL_OTHER;
}

/** Rodzaj przycisków: notatka z „Odłóż”, notatka bez, koniec zmiany albo żadne. */
/** `capture` — poranne podsumowanie z polem „Dopisz do Skrzynki” (A5). */
export type AlarmActions = "note-snooze" | "note" | "shift-end" | "capture" | undefined;

export interface NativeAlarm {
  id: number;
  key: string;
  at: number;
  title: string;
  body: string;
  url: string;
  channel: string;
  /** Skrót treści — po nim poznajemy, czy alarm zapisany w systemie jest jeszcze aktualny. */
  hash: string;
  actions: AlarmActions;
  noteId?: string;
  shiftDay?: string;
  /** C3: klucz grupy Androida (`notki-<kategoria>`) — tylko alarmy z paczki (≥ 2 z kategorii o tej samej chwili). */
  group?: string;
  /** Podsumowanie paczki: Android zwija pod nim alarmy z `group`. */
  groupSummary?: boolean;
}

export interface PendingAlarm {
  id: number;
  hash?: string;
}

function actionsOf(item: PushItem): Pick<NativeAlarm, "actions" | "noteId" | "shiftDay"> {
  // Zapowiedź terminu (`…:lead`) też dostaje „Gotowe” — jak w `public/sw-notifications.js`.
  if (item.key.startsWith("n:")) {
    const noteId = item.key.split(":")[1] ?? "";
    return noteId ? { actions: item.snooze ? "note-snooze" : "note", noteId } : { actions: undefined };
  }
  if (/^s:\d{4}-\d{2}-\d{2}(?:#2)?$/.test(item.key)) return { actions: "shift-end", shiftDay: item.key.slice(2) };
  if (item.key.startsWith("m:")) return { actions: "capture" };
  return { actions: undefined };
}

/**
 * Numery z kluczy. Dwa klucze mogą dać ten sam skrót: wtedy późniejszy w kolejności alfabetycznej
 * dostaje następny wolny numer. Kolejność jest stała, więc ten sam zestaw daje zawsze te same numery
 * (inaczej różnica kasowałaby i planowała te same alarmy przy każdym przebiegu).
 */
function toAlarms(items: readonly PushItem[], snoozeLabel: string, urgentOn: boolean): NativeAlarm[] {
  const taken = new Set<number>([SENTINEL_ID]);
  const seen = new Set<string>();
  const out: NativeAlarm[] = [];
  for (const item of [...items].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))) {
    if (seen.has(item.key)) continue;
    seen.add(item.key);
    let id = alarmId(item.key);
    while (taken.has(id)) id = (id + 1) & ID_MASK;
    taken.add(id);
    out.push({
      id, key: item.key, at: item.at, title: item.title, body: item.body, url: item.url,
      channel: urgentOn && item.urgent ? CHANNEL_URGENT : channelOf(item.key),
      // Napis „Odłóż” (C5) wchodzi do skrótu tylko przy przycisku odłożenia — jego zmiana planuje te alarmy od nowa.
      // A5: alarmy z polem tekstowym („Odłóż do…”, „Dopisz do Skrzynki”) mają znacznik wersji przycisków — wtyczka
      // wkleja przyciski przy planowaniu, więc alarmy sprzed A5 trzeba raz zaplanować od nowa.
      hash: fnv1a(JSON.stringify([
        ...(item.snooze === true && snoozeLabel !== DEFAULT_SNOOZE_LABEL
          ? [item.key, item.at, item.title, item.body, item.url, true, snoozeLabel]
          : [item.key, item.at, item.title, item.body, item.url, item.snooze === true]),
        ...(INPUT_ACTIONS.has(actionsOf(item).actions) ? [ACTIONS_REV] : []),
        // A6: kanał budzika w skrócie — włączenie i wyłączenie „Pilne jak budzik” przeplanowuje tylko pilne alarmy.
        ...(urgentOn && item.urgent ? [CHANNEL_URGENT] : []),
      ])).toString(36),
      ...actionsOf(item),
    });
  }
  return out;
}

/**
 * Strażnik: lista sięga tylko `NATIVE_HORIZON_DAYS` naprzód i odnawia się przy otwarciu aplikacji.
 * Gdy terminy dochodzą do końca horyzontu (seria albo wypełniony Grafik), dzień przed końcem
 * przychodzi prośba o otwarcie aplikacji — inaczej dalsze przypomnienia po cichu by przepadły.
 */
function sentinelFor(alarms: readonly NativeAlarm[], now: number, horizon?: ScheduleHorizon): NativeAlarm | null {
  let end = now + NATIVE_HORIZON_DAYS * DAY_MS;
  // Lista obcięta limitem (S2 audytu 2) kończy się wcześniej: strażnik dobę przed jej końcem, nie wcześniej niż za godzinę.
  const cutAt = horizon && horizon.dropped > 0 ? horizon.horizonEnd : null;
  if (cutAt !== null) end = Math.max(cutAt, now + DAY_MS + 3_600_000);
  else if (!alarms.some((a) => a.at > end - 2 * DAY_MS)) return null;
  // Do pełnej godziny: strażnik liczony co przebieg miałby inny czas i byłby planowany od nowa.
  const at = Math.max(Math.floor((end - DAY_MS) / 3_600_000) * 3_600_000, Math.ceil((now + 3_600_000) / 3_600_000) * 3_600_000);
  return {
    id: SENTINEL_ID, key: SENTINEL_KEY, at,
    title: "Otwórz NOTKI, żeby przypomnienia działały dalej",
    body: cutAt !== null
      ? "Przypomnień jest więcej, niż mieści lista. Otwarcie aplikacji planuje kolejne."
      : `Alarmy są zaplanowane na ${NATIVE_HORIZON_DAYS} dni. Otwarcie aplikacji planuje kolejne.`,
    url: "/", channel: CHANNEL_OTHER, hash: `s${at.toString(36)}`, actions: undefined,
  };
}

/** Nazwy kategorii w podsumowaniu paczki (liczba mnoga, bez kontekstu „przy zamkniętej aplikacji”). */
const GROUP_NOUN: Record<string, string> = {
  notatki: "Przypomnienia notatek",
  grafik: "Grafik",
  raporty: "Raporty",
  problemy: "Problemy w dzienniku",
  serwis: "Serwis",
  zlecenia: "Terminy zleceń własnych",
  zamowienia: "Zamówienia i dostawy",
  proby: "Próby szczelności",
  przerwa: "Przerwy w treningu",
  pilne: "Pilne",
};

/**
 * C3 planu powiadomień: kilka alarmów z jednej kategorii o tej samej chwili (typowo koniec godzin ciszy) dostaje
 * wspólną grupę Androida i alarm-podsumowanie, pod którym system je zwija. Pojedyncze alarmy zostają bez grupy —
 * wtedy Android sam zwija 4+ powiadomienia aplikacji, a dawne skróty się nie zmieniają (nic nie jest przeplanowane).
 * Grupa wchodzi do skrótu członka paczki: zmiana składu paczki planuje ją od nowa.
 */
function withGroups(alarms: NativeAlarm[]): NativeAlarm[] {
  const bursts = new Map<string, NativeAlarm[]>();
  for (const a of alarms) {
    const k = `${a.channel}|${a.at}`;
    bursts.set(k, [...(bursts.get(k) ?? []), a]);
  }
  const out: NativeAlarm[] = [];
  const taken = new Set(alarms.map((a) => a.id));
  taken.add(SENTINEL_ID);
  for (const list of bursts.values()) {
    if (list.length < 2) { out.push(...list); continue; }
    const { channel, at } = list[0];
    const cat = channel.slice(CHANNEL_PREFIX.length);
    const group = channel;
    for (const a of list) out.push({ ...a, group, hash: fnv1a(`${a.hash}|${group}`).toString(36) });
    const key = `g:${cat}:${at}`;
    let id = alarmId(key);
    while (taken.has(id)) id = (id + 1) & ID_MASK;
    taken.add(id);
    const titles = [...list].sort((x, y) => (x.key < y.key ? -1 : 1)).map((a) => a.title);
    const body = titles.join(" · ");
    out.push({
      id, key, at, channel, group, groupSummary: true, actions: undefined,
      title: `${GROUP_NOUN[cat] ?? "Przypomnienia"}: ${list.length}`,
      body: body.length > 240 ? `${body.slice(0, 239)}…` : body,
      url: "/dzis",
      hash: fnv1a(JSON.stringify([key, body])).toString(36),
    });
  }
  return out;
}

interface NativePlan {
  cancel: number[];
  schedule: NativeAlarm[];
}

/** Różnica: kasujemy to, czego już nie ma albo co się zmieniło; planujemy tylko nowe i zmienione. */
export function planNative(items: readonly PushItem[], pending: readonly PendingAlarm[], now: number, horizon?: ScheduleHorizon, snoozeLabel = DEFAULT_SNOOZE_LABEL, urgentOn = false): NativePlan {
  const alarms = withGroups(toAlarms(items, snoozeLabel, urgentOn).filter((a) => a.at > now));
  const sentinel = sentinelFor(alarms, now, horizon);
  const wanted = sentinel ? [...alarms, sentinel] : alarms;
  const byId = new Map(wanted.map((a) => [a.id, a]));
  const kept = new Set<number>();
  const cancel: number[] = [];
  for (const p of pending) {
    const want = byId.get(p.id);
    if (want && want.hash === p.hash && !kept.has(p.id)) kept.add(p.id);
    else if (!cancel.includes(p.id)) cancel.push(p.id);
  }
  return { cancel, schedule: wanted.filter((a) => !kept.has(a.id)) };
}
