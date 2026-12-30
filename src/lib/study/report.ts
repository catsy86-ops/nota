import { dayKey } from "@/lib/dayKey";
import { sumFittings, type Fitting } from "./fittings";
import { sumPipes, type Pipe } from "./pipes";
import { dayShifts, isWorkType, type ShiftData } from "@/lib/shifts/model";
import { entryMinutesOn, formatDuration } from "@/lib/shifts/time";
import { entryHeadline, KIND_LABEL } from "./journalView";
import { entrySiteId, type SiteCard } from "./sites";
import { BASE_TRADE, tradeOf } from "./trades/registry";
import type { TradeId } from "./trades/types";
import { materialTitles, type MaterialTitles } from "./trades/words";
import { mapsUrl } from "./geo";
import { siteOrder } from "./order";
import { stageName, stageProgress, type SiteStage } from "./stages";
import { openShortages, type Shortage } from "./shortages";
import { dayHours, hoursDay, siteMinutesOn } from "./siteHours";
import { entryOldestFirst, type JournalEntry } from "./journalEntry";
import type { Attachment } from "@/lib/attachments";
import { captionText } from "@/lib/study/photoCaption";
import { dateOfKey, periodLabel, PL_WORDS, type DocWords } from "./docWords";
import type { DocText } from "./docLang";

export { periodLabel };

/**
 * Raport z dziennika budowy: dzień albo zakres dni, jedna budowa albo wszystkie.
 * Czysta funkcja — ekran raportu, „Udostępnij”, „Do notatki” i wydruk biorą
 * ten sam wynik. Godziny pracy z Grafiku i z godzin wpisanych na budowach — także w dniach bez wpisu.
 */

export interface ReportOptions {
  /** Id budowy (`entrySiteId`); `null` = wszystkie, `""` = wpisy bez budowy. */
  siteId: string | null;
  /** Karta wybranej budowy: nazwa, adres i inwestor w nagłówku raportu. */
  siteCard?: Pick<SiteCard, "name" | "address" | "investor" | "orderedAt" | "orderCut" | "stages" | "shortages" | "hours" | "plan" | "trade"> | null;
  /**
   * Wszystkie karty budów — do podziału godzin dnia między budowy (`siteHours.ts`). Bez nich liczy się
   * tylko karta wybranej budowy (dzień z kilkoma budowami wyjdzie wtedy jako „nierozdzielony”).
   */
  sites?: Readonly<Record<string, Pick<SiteCard, "name" | "hours" | "stages" | "plan" | "trade" | "shortages" | "archived">>>;
  /**
   * Raport samych własnych zleceń (B10 przeglądu 2026-12-29): wszystkie wpisy i karty, także budów szefa. Dzień z Grafiku dzieli się
   * wtedy między wszystkie budowy, a do raportu wchodzi tylko część zleceń z `sites`.
   */
  whole?: { journal: readonly JournalEntry[]; sites: Readonly<Record<string, Pick<SiteCard, "name" | "hours">>> };
  /** Branża wpisów bez budowy (domyślna z Ustawień); bez niej — hydraulik. */
  defTrade?: TradeId;
  /** Dni lokalne „2026-10-14”, oba włącznie. */
  from: string;
  to: string;
  shifts?: ShiftData | null;
  topicTitle?: (id: string) => string | null;
  /** `false` = bez współrzędnych wpisów (PR5): tekst, wydruk i ZIP nie mają wtedy linków do map. */
  geo?: boolean;
  /** Dzisiejszy dzień lokalny — dni bez wpisu liczą się tylko do dziś (Grafik ma zmiany zaplanowane naprzód). */
  today?: string;
}

export interface ReportWork {
  /** „Budowa 07:00–17:00” albo „Urlop”. */
  label: string;
  /** Czas pracy z odchyleniem; 0 przy nieobecności. */
  minutes: number;
  /**
   * Raport jednej budowy, gdy dzień dzielono między budowy albo był na kilku: minuty tej budowy,
   * `null` = nierozdzielone. Brak = cały dzień na tej budowie.
   */
  site?: number | null;
  /** Raport wszystkich budów, dzień na kilku budowach: podział (`null` = nierozdzielone). */
  bySite?: { site: string; minutes: number | null }[];
  /** Kilka osób na tej budowie: kto ile (`minutes` to wtedy ich suma). */
  people?: { by?: string; minutes: number }[];
}

/** Minuty dnia liczone do sumy raportu: przy jednej budowie — jej część (nierozdzielone = 0). */
export const workMinutesOf = (w: ReportWork) => (w.site === undefined ? w.minutes : w.site ?? 0);

/** Opis pracy w dniu: „Dniówka 07:00–15:00 · 8 h”, „5 h na tej budowie (z 8 h, Dniówka …)”, z podziałem budów. */
export function workLine(w: ReportWork, d: DocWords = PL_WORDS): string {
  const label = d.name(w.label);
  if (w.minutes <= 0) return label;
  if (w.site === null) return `${label} · ${formatDuration(w.minutes)} — ${d.t("dzień na kilku budowach, godziny nierozdzielone")}`;
  if (w.site !== undefined) return `${formatDuration(w.site)} ${d.t("na tej budowie")} (${d.t("z")} ${formatDuration(w.minutes)}, ${label})`;
  const split = w.bySite?.map((b) => `${b.site}: ${b.minutes === null ? "?" : formatDuration(b.minutes)}`).join(", ");
  const people = w.people?.map((p) => `${p.by ?? d.t("bez imienia")}: ${formatDuration(p.minutes)}`).join(", ");
  return `${label} · ${formatDuration(w.minutes)}${split ? ` (${split})` : ""}${people ? ` (${people})` : ""}`;
}

export interface ReportEntry {
  entry: JournalEntry;
  /** „08:15”. */
  time: string;
  /** „Problem otwarty”, „Problem rozwiązany 15.10”, „Zrobione”… */
  status: string;
  topic: string | null;
  /** Budowa wpisu — tylko w raporcie ze wszystkich budów. */
  site: string | null;
  /** Etap, do którego przypięto wpis (`entry.stage`, nazwa z karty budowy); `null` = bez etapu (1.9). */
  stage: string | null;
  /** Branża budowy wpisu — z niej nazwy materiału. */
  trade: TradeId;
}

export interface ReportDay {
  key: string;
  label: string;
  work: ReportWork | null;
  entries: ReportEntry[];
  /** Pozycje planu na dziś (P-5) odhaczone tego dnia. */
  done: string[];
}

export interface JournalReport {
  title: string;
  /** Zakres dni (klucze), z którego `period` składa się w języku dokumentu. */
  from: string;
  to: string;
  /** „14 października 2026” albo „7–14 października 2026”. */
  period: string;
  /** Nazwa budowy; `null` = wszystkie, `""` = bez budowy. */
  site: string | null;
  address: string;
  investor: string;
  days: ReportDay[];
  count: number;
  workMinutes: number;
  /** Problemy z raportu, które wciąż są otwarte. */
  open: ReportEntry[];
  /** Zdjęcia wszystkich wpisów, od najstarszego. */
  images: string[];
  /** Podpisy zdjęć raportu (ref → tekst z datą wpisu); wypalane w pliku przy ZIP-ie (P-1). */
  captions: Record<string, string>;
  /** Nagrania głosowe wpisów, od najstarszego — do paczki ZIP (1.10). */
  recordings: Attachment[];
  /** Nagłówki materiału: słowa branży, a przy budowach z różnych branż — neutralne. */
  material: MaterialTitles;
  /** Suma kształtek z wpisów raportu, od największej liczby. */
  fittings: Fitting[];
  /** Suma rur (cm) z wpisów raportu, od najdłuższej (H1.1). */
  pipes: Pipe[];
  /**
   * Kształtki do zamówienia na tej budowie: zużyte od ostatniego zamówienia (`order.ts`), niezależnie
   * od okresu raportu. Puste dla raportu wszystkich budów, wpisów bez budowy i budowy bez oznaczonego zamówienia:
   * wtedy nie wiadomo, co jest już kupione, a lista kazałaby zamówić cały zużyty materiał.
   */
  toOrder: Fitting[];
  /**
   * Etapy budowy z karty (`stages.ts`) — tylko raport jednej budowy, której karta ma własną listę
   * (ktoś ją odhaczał). `null` = bez sekcji etapów.
   */
  stages: SiteStage[] | null;
  /** Braki materiału, które jeszcze nie dojechały (brakuje, zamówione); w raporcie wszystkich budów z nazwą budowy. */
  shortages: ReportShortage[];
}

export type ReportShortage = Shortage & { site?: string };

/** Linia braku w raporcie: „Polna 2: Silikon — brakuje”; w raporcie jednej budowy bez nazwy. */
export function reportShortageLine(s: ReportShortage, w: DocWords = PL_WORDS): string {
  const status = s.status === "missing"
    ? w.t("brakuje")
    : s.status === "ordered"
      ? `${w.t("zamówione")}${s.changed ? ` ${w.dm(s.changed)}` : ""}${s.due !== undefined ? `, ${w.t("dostawa")} ${w.dm(s.due)}` : ""}`
      : w.t("dostarczone");
  return `${s.site ? `${s.site}: ` : ""}${w.material(s.text)}${s.qty ? `: ${w.amount(s.qty)}` : ""}${s.place ? ` (${w.name(s.place)})` : ""} — ${status}`;
}

/** „Raport: Lipowa 5 — 14 października 2026”. */
export function reportTitle(r: Pick<JournalReport, "site" | "from" | "to">, w: DocWords = PL_WORDS): string {
  const site = r.site || (r.site === "" ? w.t("bez budowy") : "");
  return `${w.t("Raport")}${site ? `: ${site}` : ""} — ${w.period(r.from, r.to)}`;
}

/** „Problem otwarty”, „Problem rozwiązany 15.10”, „Zrobione”… */
export function entryStatus(e: Pick<JournalEntry, "kind" | "resolved">, w: DocWords = PL_WORDS): string {
  if (e.kind !== "problem") return w.t(KIND_LABEL[e.kind] as DocText);
  return e.resolved === undefined ? w.t("Problem otwarty") : `${w.t("Problem rozwiązany")} ${w.dm(e.resolved)}`;
}

/** Nagłówek wpisu: tekst użytkownika bez zmian, a przy wpisie bez tekstu nazwa tego, co zawiera. */
export const reportHeadline = (r: Pick<ReportEntry, "entry" | "trade">, w: DocWords = PL_WORDS): string => {
  const line = entryHeadline(r.entry, r.trade);
  return r.entry.text.trim() ? w.own(line) : w.title(line);
};

/** „Kształtki: Kolano 16 × 4” i „Rury: Rura PEX 16×2: 24 m” — materiał wpisu z nagłówkami jego branży. */
export function reportMaterial(r: Pick<ReportEntry, "entry" | "trade">, w: DocWords = PL_WORDS): { pieces: string; lengths: string } {
  const words = materialTitles([r.trade]);
  const { fittings, pipes } = r.entry;
  return {
    pieces: fittings?.length ? `${w.title(words.pieces)}: ${fittings.map((f) => `${w.material(f.name)} × ${f.qty}`).join(", ")}` : "",
    lengths: pipes?.length ? `${w.title(words.lengths)}: ${pipes.map((p) => `${w.material(p.name)}: ${w.metres(p.cm)}`).join(", ")}` : "",
  };
}

const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) => dayKey(d);
export const dayKeyOf = (at: number) => keyOf(new Date(at));

/** Dzień `key` przesunięty o `n` dni. */
export const shiftKey = (key: string, n: number) => {
  const d = dateOfKey(key);
  return keyOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};

/** Zmiana z Grafiku w dniu `key` (przy dwóch: obie i suma godzin); `null`, gdy dzień bez wpisu w Grafiku. */
export function workOn(shifts: ShiftData | null | undefined, key: string): ReportWork | null {
  if (!shifts?.days[key]) return null;
  const all = dayShifts(shifts, new Map(shifts.types.map((t) => [t.id, t])), key);
  if (all.length === 0) return null;
  return {
    label: all.map(({ type: t }) => (isWorkType(t) ? `${t.name} ${t.start}–${t.end}` : t.name)).join(", "),
    minutes: all.reduce((sum, { type: t, entry }) => sum + (isWorkType(t) ? entryMinutesOn(t, entry, key) : 0), 0),
  };
}

/** Karty do podziału godzin: wszystkie albo sama karta wybranej budowy. */
const hoursCards = (opts: ReportOptions): Readonly<Record<string, Pick<SiteCard, "name" | "hours">>> =>
  opts.sites ?? (opts.siteId && opts.siteCard ? { [opts.siteId]: opts.siteCard } : {});

/** Ręcznie wpisane godziny budów w dniu `key` (tylko budowa raportu, gdy raport jednej budowy). */
function setMinutesOn(opts: ReportOptions, key: string): number {
  let sum = 0;
  for (const [id, card] of Object.entries(hoursCards(opts))) {
    if (opts.siteId && id !== opts.siteId) continue;
    for (const h of card.hours ?? []) if (hoursDay(h) === key) sum += h.minutes;
  }
  return sum;
}

/**
 * Praca w dniu z podziałem między budowy (`siteHours.ts`) — tylko gdy dzień jest na kilku budowach albo podzielony.
 * Bez zmiany w Grafiku liczą się godziny wpisane ręcznie na budowie (H2) — inaczej przepadłyby z sumy.
 */
function splitWork(journal: readonly JournalEntry[], opts: ReportOptions, key: string): ReportWork | null {
  const work = workOn(opts.shifts, key);
  if (!work) {
    if (opts.siteId === "") return null;
    const set = setMinutesOn(opts, key);
    return set > 0 ? { label: opts.siteId ? "Godziny na budowie" : "Godziny na budowach", minutes: set } : null;
  }
  if (work.minutes <= 0) {
    // Dzień wolny w Grafiku, ale godziny wpisane ręcznie przy budowie (B10 audytu 2026-12-23) — liczą się godziny.
    const set = opts.siteId === "" ? 0 : setMinutesOn(opts, key);
    return set > 0 ? { label: opts.siteId ? "Godziny na budowie" : "Godziny na budowach", minutes: set } : work;
  }
  if (opts.whole && opts.siteId === null) {
    const all = dayHours(opts.whole.journal, opts.whole.sites, work.minutes, key, dayKeyOf).sites;
    const own = all.filter((s) => opts.sites?.[s.siteId]);
    if (own.length === 0) return null;
    if (own.length < all.length) {
      return { label: "Godziny na zleceniach", minutes: own.reduce((sum, s) => sum + (s.minutes ?? 0), 0), bySite: own.map((s) => ({ site: s.site, minutes: s.minutes })) };
    }
  }
  const day = dayHours(journal, hoursCards(opts), work.minutes, key, dayKeyOf);
  if (opts.siteId === null) {
    // Kilka osób: Grafik to dzień jednej z nich, więc liczy się suma wpisanych godzin, nie długość zmiany.
    if (day.persons > 1 && day.sites.every((s) => s.minutes !== null)) {
      const minutes = day.sites.reduce((sum, s) => sum + (s.minutes ?? 0), 0);
      return { label: "Godziny na budowach", minutes, bySite: day.sites.map((s) => ({ site: s.site, minutes: s.minutes })) };
    }
    return day.sites.length > 1 ? { ...work, bySite: day.sites.map((s) => ({ site: s.site, minutes: s.minutes })) } : work;
  }
  if (!opts.siteId) return work;
  const mine = day.sites.find((s) => s.siteId === opts.siteId);
  if (mine?.people && mine.people.length > 1) return { label: "Godziny na budowie", minutes: mine.minutes ?? 0, people: mine.people };
  return day.sites.length > 1 || mine?.set ? { ...work, site: siteMinutesOn(day, opts.siteId) } : work;
}

export function buildJournalReport(journal: readonly JournalEntry[], opts: ReportOptions): JournalReport {
  const from = opts.from <= opts.to ? opts.from : opts.to;
  const to = opts.from <= opts.to ? opts.to : opts.from;
  const title = (id: string | null) => (id ? opts.topicTitle?.(id) ?? null : null);
  const picked = journal
    .filter((e) => {
      const k = dayKeyOf(e.at);
      return k >= from && k <= to && (opts.siteId === null || entrySiteId(e) === opts.siteId);
    })
    .sort(entryOldestFirst);

  const tradeAt = (e: JournalEntry): TradeId => {
    const card = opts.siteId ? opts.siteCard ?? opts.sites?.[opts.siteId] : opts.sites?.[entrySiteId(e)];
    return card ? tradeOf(card) : opts.defTrade ?? BASE_TRADE;
  };
  const days: ReportDay[] = [];
  const open: ReportEntry[] = [];
  for (const raw of picked) {
    const { geo: _geo, ...bare } = raw;
    const e: JournalEntry = opts.geo === false ? bare : raw;
    const key = dayKeyOf(e.at);
    let day = days[days.length - 1];
    if (!day || day.key !== key) days.push((day = { key, label: PL_WORDS.day(key), work: splitWork(journal, opts, key), entries: [], done: [] }));
    const d = new Date(e.at);
    const isOpen = e.kind === "problem" && e.resolved === undefined;
    const item: ReportEntry = {
      entry: e,
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
      status: entryStatus(e),
      topic: title(e.topic),
      site: opts.siteId === null ? e.site.trim() || "bez budowy" : null,
      stage: stageName(opts.siteId ? opts.siteCard : opts.sites?.[entrySiteId(e)], e.stage),
      trade: tradeAt(e),
    };
    day.entries.push(item);
    if (isOpen) open.push(item);
  }

  // Dni bez wpisu, ale z godzinami: raport wszystkich budów — każdy dzień pracy z Grafiku; raport jednej
  // budowy — dzień z godzinami wpisanymi na tej budowie. Bez nich suma godzin w raporcie była zaniżona.
  // Tylko do dziś: zaplanowana zmiana jutro to jeszcze nie przepracowane godziny.
  if (opts.siteId !== "") {
    const have = new Set(days.map((d) => d.key));
    const keys = new Set<string>();
    if (opts.siteId === null) for (const k of Object.keys(opts.shifts?.days ?? {})) keys.add(k);
    for (const [id, card] of Object.entries(hoursCards(opts))) {
      if (opts.siteId && id !== opts.siteId) continue;
      for (const h of card.hours ?? []) keys.add(hoursDay(h));
    }
    const last = opts.today ?? dayKeyOf(Date.now());
    for (const key of keys) {
      if (key < from || key > to || key > last || have.has(key)) continue;
      const work = splitWork(journal, opts, key);
      if (work && workMinutesOf(work) > 0) days.push({ key, label: PL_WORDS.day(key), work, entries: [], done: [] });
    }
    days.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  }

  // Plan na dziś (P-5): pozycje odhaczone danego dnia na kartach wybranych budów. Dzień z samym odhaczeniem też wchodzi.
  const planCards = opts.siteId === null ? Object.values(opts.sites ?? {}) : [opts.siteCard ?? opts.sites?.[opts.siteId]];
  const doneByDay = new Map<string, string[]>();
  for (const card of planCards) {
    for (const p of card?.plan ?? []) {
      if (p.doneAt === undefined) continue;
      const k = dayKeyOf(p.doneAt);
      if (k < from || k > to) continue;
      doneByDay.set(k, [...(doneByDay.get(k) ?? []), p.text]);
    }
  }
  for (const [key, texts] of doneByDay) {
    const existing = days.find((d) => d.key === key);
    if (existing) existing.done = texts;
    else days.push({ key, label: PL_WORDS.day(key), work: splitWork(journal, opts, key), entries: [], done: texts });
  }
  days.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const period = periodLabel(from, to);
  const site = opts.siteId === null ? null : opts.siteId === "" ? "" : opts.siteCard?.name ?? picked[picked.length - 1]?.site.trim() ?? "";
  return {
    title: reportTitle({ site, from, to }),
    from,
    to,
    period,
    site,
    address: (opts.siteId && opts.siteCard?.address) || "",
    investor: (opts.siteId && opts.siteCard?.investor) || "",
    days,
    count: picked.length,
    workMinutes: days.reduce((s, d) => s + (d.work ? workMinutesOf(d.work) : 0), 0),
    open,
    images: picked.flatMap((e) => e.images),
    captions: captionsOf(picked),
    recordings: picked.flatMap((e) => e.recordings ?? []),
    material: materialTitles(picked.filter((e) => e.fittings?.length || e.pipes?.length).map(tradeAt)),
    fittings: sumFittings(picked.map((e) => e.fittings)),
    pipes: sumPipes(picked.map((e) => e.pipes)),
    toOrder: opts.siteId && opts.siteCard?.orderedAt !== undefined ? siteOrder(journal, opts.siteId, opts.siteCard).items : [],
    stages: opts.siteId && opts.siteCard?.stages ? opts.siteCard.stages.map((s) => ({ ...s })) : null,
    shortages: opts.siteId === null
      ? Object.values(opts.sites ?? {}).filter((c) => c.archived === undefined).flatMap((c) => openShortages(c.shortages ?? []).map((s) => ({ ...s, site: c.name })))
      : opts.siteId ? openShortages(opts.siteCard?.shortages ?? []) : [],
  };
}

/** Jednowierszowy opis wpisu bez godziny: „Problem otwarty: Żółta rura przecieka · temat · 2 zdjęcia”. */
function entryLine(r: ReportEntry, w: DocWords): string {
  const text = reportHeadline(r, w);
  // Temat to dział nauki w aplikacji, po polsku i na użytek autora — w dokumencie po niemiecku albo angielsku go nie ma.
  const extra = [r.site, r.stage && `${w.t("etap")}: ${w.name(r.stage)}`, w.lang === "pl" && r.topic && `temat: ${r.topic}`,
    r.entry.images.length > 0 && w.count(r.entry.images.length, "zdjęcie"),
    (r.entry.recordings?.length ?? 0) > 0 && w.count(r.entry.recordings!.length, "nagranie")].filter(Boolean);
  // Kolejne linie tekstu wcięte — zostają w tym samym punkcie listy.
  const { pieces, lengths } = reportMaterial(r, w);
  const more = [
    r.entry.test && w.test(r.entry.test, r.entry.testSystem), pieces, lengths,
    r.entry.solution && `${w.t("Rozwiązanie")}: ${w.own(r.entry.solution)}`,
    // „Tu jestem”: link do miejsca wpisu (tylko współrzędne — adresu w raporcie nie ma).
    r.entry.geo && `${w.t("Mapa")} (${w.accuracy(r.entry.geo)}): ${mapsUrl(r.entry.geo)}`,
  ].filter(Boolean).map((l) => `\n  ${l}`).join("");
  return `${entryStatus(r.entry, w)}: ${text.replace(/\n+/g, "\n  ")}${extra.length ? ` (${extra.join(", ")})` : ""}${more}`;
}

/** Podsumowanie raportu w jednej linii: „5 wpisów · godziny pracy: 18 h · otwarte problemy: 1”. */
export function reportSummary(r: JournalReport, w: DocWords = PL_WORDS): string {
  const parts = [w.count(r.count, "wpis")];
  if (r.stages && r.stages.length > 0) {
    const p = stageProgress(r.stages);
    parts.push(`${w.t("postęp")}: ${p.done}/${w.count(p.total, "etap")}`);
  }
  if (r.workMinutes > 0) parts.push(`${w.t("godziny pracy")}: ${formatDuration(r.workMinutes)}`);
  if (r.shortages.length > 0) parts.push(`${w.t("braki materiału")}: ${r.shortages.length}`);
  if (r.open.length > 0) parts.push(`${w.t("otwarte problemy")}: ${r.open.length}`);
  return parts.join(" · ");
}

/** Opis otwartego problemu na końcu raportu: pierwsza linia wpisu. */
export function openProblemText(e: ReportEntry, w: DocWords = PL_WORDS): string {
  const text = e.entry.text.trim();
  // Cały tekst, nie pierwsza linia: lista „zostanie po polsku” ma już ten wpis z nagłówka i nie powtarza jego początku.
  return text ? w.own(text).split("\n")[0] : w.t("bez opisu");
}

/** Treść raportu bez tytułu (markdown) — do notatki; `reportText` dokłada tytuł. */
export function reportBody(r: JournalReport, w: DocWords = PL_WORDS): string {
  const lines: string[] = [];
  if (r.address) lines.push(`${w.t("Adres")}: ${r.address}`);
  if (r.investor) lines.push(`${w.t("Inwestor")}: ${r.investor}`);
  lines.push(reportSummary(r, w));
  if (r.days.length === 0 && r.shortages.length === 0) return lines.join("\n");
  for (const d of r.days) {
    lines.push("", `## ${w.day(d.key)}`);
    if (d.work) lines.push(`${w.t(d.work.minutes > 0 ? "Praca" : "Grafik")}: ${workLine(d.work, w)}`);
    if (d.done.length > 0) lines.push(`${w.t("Zrobione")}: ${d.done.map(w.own).join("; ")}`);
    for (const e of d.entries) lines.push(`- ${e.time} ${entryLine(e, w)}`);
  }
  const pieces = (list: readonly Fitting[]) => { for (const f of list) lines.push(`- ${w.material(f.name)}: ${f.qty} ${w.unit("szt.")}`); };
  if (r.fittings.length > 0) {
    lines.push("", `## ${w.title(r.material.pieces)} (${w.t("suma")})`);
    pieces(r.fittings);
  }
  if (r.pipes.length > 0) {
    lines.push("", `## ${w.title(r.material.lengths)} (${w.t("suma")})`);
    for (const p of r.pipes) lines.push(`- ${w.material(p.name)}: ${w.metres(p.cm)}`);
  }
  if (r.stages && r.stages.length > 0) {
    const p = stageProgress(r.stages);
    lines.push("", `## ${w.t("Etapy")} (${p.done}/${p.total})`);
    for (const s of r.stages) lines.push(s.done !== undefined ? `- [x] ${w.name(s.name)} (${w.dm(s.done)})` : `- [ ] ${w.name(s.name)}`);
  }
  if (r.shortages.length > 0) {
    lines.push("", `## ${w.t("Braki materiału")}`);
    for (const s of r.shortages) lines.push(`- ${reportShortageLine(s, w)}`);
  }
  if (r.toOrder.length > 0) {
    lines.push("", `## ${w.t("Do zamówienia")}`);
    pieces(r.toOrder);
  }
  if (r.open.length > 0) {
    lines.push("", `## ${w.t("Otwarte problemy")}`);
    for (const e of r.open) lines.push(`- ${w.dm(e.entry.at)} ${openProblemText(e, w)}`);
  }
  return lines.join("\n");
}

/** Cały raport jako tekst do udostępnienia i schowka. */
export const reportText = (r: JournalReport, w: DocWords = PL_WORDS) => `# ${reportTitle(r, w)}\n\n${reportBody(r, w)}\n`;

/**
 * Raport do WhatsApp: komunikator nie zna nagłówków markdown — tytuł i dni
 * pogrubione (`*…*`), listy „- ” zostają (WhatsApp je rozumie).
 */
export function reportWhatsApp(r: JournalReport, w: DocWords = PL_WORDS): string {
  const body = reportBody(r, w)
    .replace(/^## (.+)$/gm, "*$1*")
    // Pola listy zadań markdown WhatsApp pokazuje dosłownie — znaczki czyta każdy.
    .replace(/^- \[x\] /gm, "✅ ")
    .replace(/^- \[ \] /gm, "⬜ ");
  return `*${reportTitle(r, w)}*\n\n${body}`;
}

/** Podpisy zdjęć wpisów raportu: ref → tekst z datą wpisu (tak jak na wypalonym zdjęciu). */
function captionsOf(entries: readonly JournalEntry[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of entries) {
    for (const [ref, text] of Object.entries(e.captions ?? {})) out[ref] = captionText(text, e.at);
  }
  return out;
}
