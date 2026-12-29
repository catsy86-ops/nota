import { dayKey } from "@/lib/reminderOccurrences";
import { formatIn } from "@/lib/format/money";
import { fittingsLine } from "./fittings";
import type { JournalEntry } from "./journalEntry";
import { entryHeadline, KIND_LABEL } from "./journalView";
import { pipesLine } from "./pipes";
import { testLine } from "./pressureTest";
import { entrySiteId } from "./siteKey";
import { BASE_TRADE, tradeOf } from "./trades/registry";
import type { TradeId } from "./trades/types";
import { materialTitles } from "./trades/words";
import { weatherLabel } from "./weather";

/**
 * P2.4 Dziennik budowy wykonawcy: wpisy jednej budowy dzień po dniu, w układzie zbliżonym do dziennika budowy
 * (data, opis wykonanych robót, osoby, zdjęcia). Decyzje inwestora i roboty dodatkowe są wyróżnione. Czysta funkcja —
 * PDF składa `siteDiaryPdf.ts`. To nie jest urzędowy dziennik budowy z Prawa budowlanego; mówi o tym `DIARY_NOTICE`.
 */

export const DIARY_NOTICE = "Dziennik wykonawcy prowadzony w aplikacji. Nie jest dziennikiem budowy w rozumieniu ustawy Prawo budowlane.";

export interface DiaryEntry {
  id: string;
  time: string;
  kind: string;
  text: string;
  /** Szczegóły pod treścią: kształtki, rury, próba, rozwiązanie problemu. */
  details: string[];
  /** Wyróżnienie: decyzja inwestora albo roboty dodatkowe. */
  mark?: string;
  by?: string;
  images: string[];
}

export interface DiaryDay {
  /** RRRR-MM-DD */
  day: string;
  label: string;
  entries: DiaryEntry[];
  /** Autorzy wpisów tego dnia. */
  people: string[];
}

export interface SiteDiary {
  site: string;
  address?: string;
  investor?: string;
  /** „1.12.2026 – 3.12.2026” albo jeden dzień. */
  period: string;
  days: DiaryDay[];
  decisions: number;
  extraWorks: number;
  photos: number;
}

// Jeden formatter na moduł: `toLocale*String` z opcjami buduje nowy `Intl.DateTimeFormat` przy każdym wpisie.
const HM = new Intl.DateTimeFormat("pl-PL", { hour: "2-digit", minute: "2-digit" });
const WEEKDAY = new Intl.DateTimeFormat("pl-PL", { weekday: "long" });
const SHORT = new Intl.DateTimeFormat("pl-PL");
const hm = (at: number) => HM.format(at);
const dmy = (key: string) => { const [y, m, d] = key.split("-"); return `${Number(d)}.${m}.${y}`; };
const weekday = (key: string) => { const [y, m, d] = key.split("-").map(Number); return WEEKDAY.format(new Date(y, m - 1, d)); };
const shortDate = (at: number) => SHORT.format(at);

function markOf(e: JournalEntry): string | undefined {
  if (e.decidedBy) return `DECYZJA INWESTORA (${e.decidedBy})`;
  if (!e.extraWork) return undefined;
  const amount = e.workAmount !== undefined ? formatIn(e.workCurrency, e.workAmount) : "wg stawki";
  const accepted = e.workAccepted ? `${e.workAcceptVia === "sms" ? "zgoda SMS" : "podpisane"} ${shortDate(e.workAccepted)}` : "czeka na zgodę klienta";
  return `ROBOTY DODATKOWE — ${amount}, ${accepted}`;
}

function detailsOf(e: JournalEntry, trade: TradeId = BASE_TRADE): string[] {
  const out: string[] = [];
  const words = materialTitles([trade]);
  if (e.fittings?.length) out.push(`${words.pieces}: ${fittingsLine(e.fittings)}`);
  if (e.pipes?.length) out.push(`${words.lengths}: ${pipesLine(e.pipes)}`);
  if (e.test) out.push(testLine(e.test, e.testSystem));
  if (e.wTemp !== undefined && e.wRain !== undefined) out.push(`Pogoda (model Open-Meteo): ${weatherLabel({ wTemp: e.wTemp, wRain: e.wRain })}`);
  if (e.kind === "problem") out.push(e.resolved !== undefined ? `Rozwiązane ${shortDate(e.resolved)}${e.solution ? `: ${e.solution}` : ""}` : "Problem otwarty");
  return out;
}

/**
 * Dziennik budowy z wpisów w zakresie dni `from`–`to` (włącznie, RRRR-MM-DD; brak = cała budowa).
 * Dni i wpisy od najstarszych — tak czyta się dziennik.
 */
export function buildSiteDiary(
  journal: readonly JournalEntry[],
  site: { id: string; name: string; address?: string; investor?: string; trade?: string },
  range: { from?: string; to?: string } = {},
): SiteDiary {
  const entries = journal
    .filter((e) => entrySiteId(e) === site.id)
    .filter((e) => { const k = dayKey(e.at); return (!range.from || k >= range.from) && (!range.to || k <= range.to); })
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const trade = tradeOf(site);
  const days: DiaryDay[] = [];
  for (const e of entries) {
    const key = dayKey(e.at);
    let day = days[days.length - 1];
    if (!day || day.day !== key) { day = { day: key, label: `${dmy(key)}, ${weekday(key)}`, entries: [], people: [] }; days.push(day); }
    const mark = markOf(e);
    day.entries.push({
      id: e.id, time: hm(e.at), kind: e.decidedBy ? "Decyzja" : e.extraWork ? "Roboty dodatkowe" : KIND_LABEL[e.kind],
      text: entryHeadline(e, trade), details: detailsOf(e, trade), ...(mark ? { mark } : {}), ...(e.by ? { by: e.by } : {}), images: e.images,
    });
    if (e.by && !day.people.includes(e.by)) day.people.push(e.by);
  }
  const from = range.from ?? days[0]?.day;
  const to = range.to ?? days[days.length - 1]?.day;
  return {
    site: site.name,
    ...(site.address ? { address: site.address } : {}),
    ...(site.investor ? { investor: site.investor } : {}),
    period: !from || !to ? "brak wpisów" : from === to ? dmy(from) : `${dmy(from)} – ${dmy(to)}`,
    days,
    decisions: entries.filter((e) => e.decidedBy).length,
    extraWorks: entries.filter((e) => e.extraWork).length,
    photos: entries.reduce((n, e) => n + e.images.length, 0),
  };
}

/** Treść do odcisku dokumentu (B4.4): to, co jest w PDF, z kluczami zdjęć. */
export const diaryFingerprintSource = (d: SiteDiary, company: string) => JSON.stringify({ v: 1, kind: "dziennik", company, diary: d });
