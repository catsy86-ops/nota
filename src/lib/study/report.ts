import { weekdayLong } from "@/lib/dateFormat";
import { dayKey } from "@/lib/dayKey";
import { pluralPl } from "@/lib/plural";
import { fittingsLine, sumFittings, type Fitting } from "./fittings";
import { metersLabel, pipesLine, sumPipes, type Pipe } from "./pipes";
import { testLine } from "./pressureTest";
import { dayType, isWorkType, type ShiftData } from "@/lib/shifts/model";
import { entryMinutesOn, formatDuration } from "@/lib/shifts/time";
import { entriesPl, entryHeadline, KIND_LABEL } from "./journalView";
import { entrySiteId, type SiteCard } from "./sites";
import { BASE_TRADE, tradeOf } from "./trades/registry";
import type { TradeId } from "./trades/types";
import { materialTitles, type MaterialTitles } from "./trades/words";
import { accuracyLabel, mapsUrl } from "./geo";
import { siteOrder } from "./order";
import { stageName, stageProgress, type SiteStage } from "./stages";
import { openShortages, shortageLine, type Shortage } from "./shortages";
import { dayHours, siteMinutesOn } from "./siteHours";
import { entryOldestFirst, type JournalEntry } from "./journalEntry";
import type { Attachment } from "@/lib/attachments";
import { captionText } from "@/lib/study/photoCaption";

/**
 * Raport z dziennika budowy: dzień albo zakres dni, jedna budowa albo wszystkie.
 * Czysta funkcja — ekran raportu, „Udostępnij”, „Do notatki” i wydruk biorą
 * ten sam wynik. Godziny pracy z Grafiku i z godzin wpisanych na budowach — także w dniach bez wpisu.
 */

export interface ReportOptions {
  /** Id budowy (`entrySiteId`); `null` = wszystkie, `""` = wpisy bez budowy. */
  siteId: string | null;
  /** Karta wybranej budowy: nazwa, adres i inwestor w nagłówku raportu. */
  siteCard?: Pick<SiteCard, "name" | "address" | "investor" | "orderedAt" | "stages" | "shortages" | "hours" | "plan" | "trade"> | null;
  /**
   * Wszystkie karty budów — do podziału godzin dnia między budowy (`siteHours.ts`). Bez nich liczy się
   * tylko karta wybranej budowy (dzień z kilkoma budowami wyjdzie wtedy jako „nierozdzielony”).
   */
  sites?: Readonly<Record<string, Pick<SiteCard, "name" | "hours" | "stages" | "plan" | "trade" | "shortages" | "archived">>>;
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
}

/** Minuty dnia liczone do sumy raportu: przy jednej budowie — jej część (nierozdzielone = 0). */
export const workMinutesOf = (w: ReportWork) => (w.site === undefined ? w.minutes : w.site ?? 0);

/** Opis pracy w dniu: „Dniówka 07:00–15:00 · 8 h”, „5 h na tej budowie (z 8 h, Dniówka …)”, z podziałem budów. */
export function workLine(w: ReportWork): string {
  if (w.minutes <= 0) return w.label;
  if (w.site === null) return `${w.label} · ${formatDuration(w.minutes)} — dzień na kilku budowach, godziny nierozdzielone`;
  if (w.site !== undefined) return `${formatDuration(w.site)} na tej budowie (z ${formatDuration(w.minutes)}, ${w.label})`;
  const split = w.bySite?.map((b) => `${b.site}: ${b.minutes === null ? "?" : formatDuration(b.minutes)}`).join(", ");
  return `${w.label} · ${formatDuration(w.minutes)}${split ? ` (${split})` : ""}`;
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
export const reportShortageLine = (s: ReportShortage) => `${s.site ? `${s.site}: ` : ""}${shortageLine(s)}`;

const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) => dayKey(d);
const dateOf = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const dayKeyOf = (at: number) => keyOf(new Date(at));

/** Dzień `key` przesunięty o `n` dni. */
export const shiftKey = (key: string, n: number) => {
  const d = dateOf(key);
  return keyOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};

const MONTH_GEN = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];

/** „14 października 2026”, „7–14 października 2026”, „28 września – 3 października 2026”. */
export function periodLabel(from: string, to: string): string {
  const a = dateOf(from);
  const b = dateOf(to);
  const full = (d: Date) => `${d.getDate()} ${MONTH_GEN[d.getMonth()]} ${d.getFullYear()}`;
  if (from === to) return full(a);
  if (a.getFullYear() !== b.getFullYear()) return `${full(a)} – ${full(b)}`;
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} ${MONTH_GEN[a.getMonth()]} – ${full(b)}`;
  return `${a.getDate()}–${full(b)}`;
}

const dayTitle = (key: string) => {
  const d = dateOf(key);
  return `${weekdayLong(d)}, ${d.getDate()} ${MONTH_GEN[d.getMonth()]}`;
};

const shortDate = (at: number) => {
  const d = new Date(at);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
};

/** Zmiana z Grafiku w dniu `key`; `null`, gdy dzień bez wpisu w Grafiku. */
export function workOn(shifts: ShiftData | null | undefined, key: string): ReportWork | null {
  const entry = shifts?.days[key];
  const base = entry && shifts.types.find((t) => t.id === entry.type);
  if (!base) return null;
  const t = dayType(base, entry);
  if (!isWorkType(t)) return { label: t.name, minutes: 0 };
  return { label: `${t.name} ${t.start}–${t.end}`, minutes: entryMinutesOn(t, entry, key) };
}

/** Karty do podziału godzin: wszystkie albo sama karta wybranej budowy. */
const hoursCards = (opts: ReportOptions): Readonly<Record<string, Pick<SiteCard, "name" | "hours">>> =>
  opts.sites ?? (opts.siteId && opts.siteCard ? { [opts.siteId]: opts.siteCard } : {});

/** Ręcznie wpisane godziny budów w dniu `key` (tylko budowa raportu, gdy raport jednej budowy). */
function setMinutesOn(opts: ReportOptions, key: string): number {
  let sum = 0;
  for (const [id, card] of Object.entries(hoursCards(opts))) {
    if (opts.siteId && id !== opts.siteId) continue;
    sum += card.hours?.find((h) => h.id === key)?.minutes ?? 0;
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
  const day = dayHours(journal, hoursCards(opts), work.minutes, key, dayKeyOf);
  if (opts.siteId === null) {
    return day.sites.length > 1 ? { ...work, bySite: day.sites.map((s) => ({ site: s.site, minutes: s.minutes })) } : work;
  }
  if (!opts.siteId) return work;
  const mine = day.sites.find((s) => s.siteId === opts.siteId);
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
    if (!day || day.key !== key) days.push((day = { key, label: dayTitle(key), work: splitWork(journal, opts, key), entries: [], done: [] }));
    const d = new Date(e.at);
    const isOpen = e.kind === "problem" && e.resolved === undefined;
    const item: ReportEntry = {
      entry: e,
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
      status: e.kind !== "problem" ? KIND_LABEL[e.kind] : isOpen ? "Problem otwarty" : `Problem rozwiązany ${shortDate(e.resolved!)}`,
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
      for (const h of card.hours ?? []) keys.add(h.id);
    }
    const last = opts.today ?? dayKeyOf(Date.now());
    for (const key of keys) {
      if (key < from || key > to || key > last || have.has(key)) continue;
      const work = splitWork(journal, opts, key);
      if (work && workMinutesOf(work) > 0) days.push({ key, label: dayTitle(key), work, entries: [], done: [] });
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
    else days.push({ key, label: dayTitle(key), work: splitWork(journal, opts, key), entries: [], done: texts });
  }
  days.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const period = periodLabel(from, to);
  const site = opts.siteId === null ? null : opts.siteId === "" ? "" : opts.siteCard?.name ?? picked[picked.length - 1]?.site.trim() ?? "";
  return {
    title: `Raport${site ? `: ${site}` : site === "" ? ": bez budowy" : ""} — ${period}`,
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
    toOrder: opts.siteId && opts.siteCard?.orderedAt !== undefined ? siteOrder(journal, opts.siteId, opts.siteCard.orderedAt).items : [],
    stages: opts.siteId && opts.siteCard?.stages ? opts.siteCard.stages.map((s) => ({ ...s })) : null,
    shortages: opts.siteId === null
      ? Object.values(opts.sites ?? {}).filter((c) => c.archived === undefined).flatMap((c) => openShortages(c.shortages ?? []).map((s) => ({ ...s, site: c.name })))
      : opts.siteId ? openShortages(opts.siteCard?.shortages ?? []) : [],
  };
}

const photosPl = (n: number) => `${n} ${pluralPl(n, ["zdjęcie", "zdjęcia", "zdjęć"])}`;
const recordingsPl = (n: number) => `${n} ${pluralPl(n, ["nagranie", "nagrania", "nagrań"])}`;

/** Jednowierszowy opis wpisu bez godziny: „Problem otwarty: Żółta rura przecieka · temat · 2 zdjęcia”. */
function entryLine(r: ReportEntry): string {
  const text = entryHeadline(r.entry, r.trade);
  const words = materialTitles([r.trade]);
  const extra = [r.site, r.stage && `etap: ${r.stage}`, r.topic && `temat: ${r.topic}`, r.entry.images.length > 0 && photosPl(r.entry.images.length),
    (r.entry.recordings?.length ?? 0) > 0 && recordingsPl(r.entry.recordings!.length)].filter(Boolean);
  // Kolejne linie tekstu wcięte — zostają w tym samym punkcie listy.
  const test = r.entry.test ? `\n  ${testLine(r.entry.test, r.entry.testSystem)}` : "";
  const fit = (r.entry.fittings?.length ? `\n  ${words.pieces}: ${fittingsLine(r.entry.fittings)}` : "")
    + (r.entry.pipes?.length ? `\n  ${words.lengths}: ${pipesLine(r.entry.pipes)}` : "");
  const sol = r.entry.solution ? `\n  Rozwiązanie: ${r.entry.solution}` : "";
  // „Tu jestem”: link do miejsca wpisu (tylko współrzędne — adresu w raporcie nie ma).
  const map = r.entry.geo ? `\n  Mapa (${accuracyLabel(r.entry.geo)}): ${mapsUrl(r.entry.geo)}` : "";
  return `${r.status}: ${text.replace(/\n+/g, "\n  ")}${extra.length ? ` (${extra.join(", ")})` : ""}${test}${fit}${sol}${map}`;
}

/** Podsumowanie raportu w jednej linii: „5 wpisów · godziny pracy: 18 h · otwarte problemy: 1”. */
export function reportSummary(r: JournalReport): string {
  const parts = [entriesPl(r.count)];
  if (r.stages && r.stages.length > 0) {
    const p = stageProgress(r.stages);
    parts.push(`postęp: ${p.done}/${p.total} ${pluralPl(p.total, ["etap", "etapy", "etapów"])}`);
  }
  if (r.workMinutes > 0) parts.push(`godziny pracy: ${formatDuration(r.workMinutes)}`);
  if (r.shortages.length > 0) parts.push(`braki materiału: ${r.shortages.length}`);
  if (r.open.length > 0) parts.push(`otwarte problemy: ${r.open.length}`);
  return parts.join(" · ");
}

/** Treść raportu bez tytułu (markdown) — do notatki; `reportText` dokłada tytuł. */
export function reportBody(r: JournalReport): string {
  const lines: string[] = [];
  if (r.address) lines.push(`Adres: ${r.address}`);
  if (r.investor) lines.push(`Inwestor: ${r.investor}`);
  lines.push(reportSummary(r));
  if (r.days.length === 0 && r.shortages.length === 0) return lines.join("\n");
  for (const d of r.days) {
    lines.push("", `## ${d.label}`);
    if (d.work) lines.push(d.work.minutes > 0 ? `Praca: ${workLine(d.work)}` : `Grafik: ${d.work.label}`);
    if (d.done.length > 0) lines.push(`Zrobione: ${d.done.join("; ")}`);
    for (const e of d.entries) lines.push(`- ${e.time} ${entryLine(e)}`);
  }
  if (r.fittings.length > 0) {
    lines.push("", `## ${r.material.pieces} (suma)`);
    for (const f of r.fittings) lines.push(`- ${f.name}: ${f.qty} szt.`);
  }
  if (r.pipes.length > 0) {
    lines.push("", `## ${r.material.lengths} (suma)`);
    for (const p of r.pipes) lines.push(`- ${p.name}: ${metersLabel(p.cm)}`);
  }
  if (r.stages && r.stages.length > 0) {
    const p = stageProgress(r.stages);
    lines.push("", `## Etapy (${p.done}/${p.total})`);
    for (const s of r.stages) lines.push(s.done !== undefined ? `- [x] ${s.name} (${shortDate(s.done)})` : `- [ ] ${s.name}`);
  }
  if (r.shortages.length > 0) {
    lines.push("", "## Braki materiału");
    for (const s of r.shortages) lines.push(`- ${reportShortageLine(s)}`);
  }
  if (r.toOrder.length > 0) {
    lines.push("", "## Do zamówienia");
    for (const f of r.toOrder) lines.push(`- ${f.name}: ${f.qty} szt.`);
  }
  if (r.open.length > 0) {
    lines.push("", "## Otwarte problemy");
    for (const e of r.open) lines.push(`- ${shortDate(e.entry.at)} ${e.entry.text.trim().split("\n")[0] || "bez opisu"}`);
  }
  return lines.join("\n");
}

/** Cały raport jako tekst do udostępnienia i schowka. */
export const reportText = (r: JournalReport) => `# ${r.title}\n\n${reportBody(r)}\n`;

/**
 * Raport do WhatsApp: komunikator nie zna nagłówków markdown — tytuł i dni
 * pogrubione (`*…*`), listy „- ” zostają (WhatsApp je rozumie).
 */
export function reportWhatsApp(r: JournalReport): string {
  const body = reportBody(r)
    .replace(/^## (.+)$/gm, "*$1*")
    // Pola listy zadań markdown WhatsApp pokazuje dosłownie — znaczki czyta każdy.
    .replace(/^- \[x\] /gm, "✅ ")
    .replace(/^- \[ \] /gm, "⬜ ");
  return `*${r.title}*\n\n${body}`;
}

/** Podpisy zdjęć wpisów raportu: ref → tekst z datą wpisu (tak jak na wypalonym zdjęciu). */
function captionsOf(entries: readonly JournalEntry[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of entries) {
    for (const [ref, text] of Object.entries(e.captions ?? {})) out[ref] = captionText(text, e.at);
  }
  return out;
}
