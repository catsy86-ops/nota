import { docDate, docDayKey, docDayMonth, docDecimals, docName, docPeriod, docT, docTestLine, docWeekday, isDocText, type DocLang } from "./docLang";
import { accuracyLabel } from "./geo";
import { dateOfKey, PL_WORDS, type CountWord, type DocWords } from "./docWords";

/** Słowa dokumentu po niemiecku i angielsku (krok 56a): nazwy materiału z katalogu, jednostki, kwoty, dni. */

type Foreign = Exclude<DocLang, "pl">;
const LOCALE: Record<Foreign, string> = { de: "de-DE", en: "en-GB" };

/** „16”, „20/16”, „16×2”, „3×2,5”, „50/45°”: wymiar zostaje, tłumaczy się nazwa przed nim. */
const SIZE = String.raw`(\d+(?:[.,]\d+)?(?:[×x/]\d+(?:[.,]\d+)?°?)?)`;
/** Nazwy z katalogu z wymiarem na końcu (`catalog.ts`, `trades/elektryk.ts`). Kąt oznacza kanalizację: tam kolano to „Bogen”, nie „Winkel”. */
const SIZED: readonly (readonly [RegExp, string, string])[] = ([
  [String.raw`Rura PEX`, "PEX-Rohr", "PEX pipe"],
  [String.raw`Rura PP`, "PP-Rohr", "PP pipe"],
  [String.raw`Rura Cu`, "Kupferrohr", "Copper pipe"],
  [String.raw`Rura PVC`, "PVC-Abwasserrohr", "PVC drainage pipe"],
  [String.raw`Kolano naścienne`, "Wandscheibe", "Wall plate elbow"],
  [String.raw`Kolano PP`, "PP-Winkel", "PP elbow"],
  [String.raw`Kolano Cu`, "Kupferwinkel", "Copper elbow"],
  [String.raw`Kolano(?= \d+/\d+°$)`, "Abwasserbogen", "Drainage bend"],
  [String.raw`Kolano`, "Winkel", "Elbow"],
  [String.raw`Trójnik PP`, "PP-T-Stück", "PP tee"],
  [String.raw`Trójnik Cu`, "Kupfer-T-Stück", "Copper tee"],
  [String.raw`Trójnik(?= \d+/\d+°$)`, "Abwasserabzweig", "Drainage branch"],
  [String.raw`Trójnik`, "T-Stück", "Tee"],
  [String.raw`Mufa PP`, "PP-Muffe", "PP coupling"],
  [String.raw`Mufa Cu`, "Kupfermuffe", "Copper coupling"],
  [String.raw`Mufa kan\.`, "Abwassermuffe", "Drainage coupling"],
  [String.raw`Złączka`, "Kupplung", "Coupling"],
  [String.raw`Redukcja`, "Reduzierung", "Reducer"],
  [String.raw`Przewód YDYp`, "Installationsleitung YDYp", "Flat installation cable YDYp"],
  [String.raw`Przewód YDY`, "Installationsleitung YDY", "Installation cable YDY"],
  [String.raw`Przewód LgY`, "Aderleitung LgY", "Single-core cable LgY"],
  [String.raw`Kabel YKY`, "Erdkabel YKY", "Underground cable YKY"],
  [String.raw`Peszel`, "Wellrohr", "Corrugated conduit"],
] as const).map(([re, de, en]) => [new RegExp(`^${re} ${SIZE}$`), de, en] as const);

const UNITS: Readonly<Record<string, readonly [string, string]>> = {
  "szt.": ["Stk.", "pcs"], "szt": ["Stk.", "pcs"], "usł.": ["psch.", "lump sum"], "kpl.": ["Satz", "set"], "pkt": ["Anschluss", "point"],
  "opak.": ["Pack.", "pack"], "h": ["Std.", "h"], "godz.": ["Std.", "h"], "mb": ["m", "m"], "l": ["l", "l"],
};
/** Jednostki, które w każdym języku znaczą to samo. */
const COMMON_UNITS = new Set(["m", "m²", "m³", "cm", "mm", "kg", "g", "t", "l", "km"]);

const COUNT: Record<Foreign, Record<CountWord, readonly [string, string]>> = {
  de: { "wpis": ["Eintrag", "Einträge"], "zdjęcie": ["Foto", "Fotos"], "nagranie": ["Aufnahme", "Aufnahmen"], "etap": ["Bauabschnitt", "Bauabschnitte"] },
  en: { "wpis": ["entry", "entries"], "zdjęcie": ["photo", "photos"], "nagranie": ["recording", "recordings"], "etap": ["stage", "stages"] },
};

/**
 * Słowa w wybranym języku; polski oddaje `PL_WORDS`. `left` zbiera teksty, które zostaną po polsku: złóż z tym
 * samym `left` cały dokument, a okno pokaże listę przed wysłaniem.
 */
export function docWordsIn(lang: DocLang, left?: Set<string>): DocWords {
  if (lang === "pl") return PL_WORDS;
  const at = lang === "de" ? 0 : 1;
  const locale = LOCALE[lang];
  const own = (text: string) => { if (/\p{L}/u.test(text)) left?.add(text.trim()); return text; };
  const name = (text: string) => docName(lang, text, left);

  const material = (text: string): string => {
    for (const [re, ...to] of SIZED) {
      const m = re.exec(text);
      if (m) return `${to[at]} ${docDecimals(lang, m[1])}`;
    }
    return name(text);
  };
  const unit = (u: string): string => {
    if (!u || COMMON_UNITS.has(u)) return u;
    return Object.prototype.hasOwnProperty.call(UNITS, u) ? UNITS[u][at] : own(u);
  };
  const item = (text: string): string => {
    const point = /^(.+) — punkt$/.exec(text);
    if (point) return `${name(point[1])} — ${docT(lang, "punkt")}`;
    const extra = /^Roboty dodatkowe: (.+?)( \(wg stawki\))?$/.exec(text);
    if (extra) return `${docT(lang, "Roboty dodatkowe")}: ${own(extra[1])}${extra[2] ? ` (${docT(lang, "wg stawki")})` : ""}`;
    return material(text);
  };

  return {
    lang,
    t: (text) => docT(lang, text),
    name: (text) => {
      // Zmiana z Grafiku: „Dniówka 07:00–15:00”.
      const shift = /^(.*\S)( \d\d:\d\d–\d\d:\d\d)$/.exec(text);
      return shift ? `${name(shift[1])}${shift[2]}` : name(text);
    },
    own,
    material,
    // „Osprzęt” to też etap elektryka („Schalter und Steckdosen”), a jako dział materiału obejmuje puszki i wyłączniki.
    title: (text) => (text === "Osprzęt" ? docT(lang, "Osprzęt (materiał)") : name(text)),
    item,
    unit,
    amount: (text) => {
      const m = /^(\d+(?:[.,]\d+)?)\s*(\S*)$/.exec(text.trim());
      if (!m) return isDocText(text) ? docT(lang, text) : own(text);
      return `${docDecimals(lang, m[1])}${m[2] ? ` ${unit(m[2])}` : ""}`;
    },
    num: (n) => n.toLocaleString(locale, { maximumFractionDigits: 2 }),
    // „1.230,50 €” po niemiecku, „€1,230.50” po angielsku. Złote z kodem waluty, bo „zł” klient może nie znać.
    money: (amount, currency) => {
      const n = amount.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return currency !== "EUR" ? `${n} PLN` : lang === "de" ? `${n} €` : `€${n}`;
    },
    metres: (cm) => `${(Math.round(cm) / 100).toLocaleString(locale, { maximumFractionDigits: 2, useGrouping: false })} m`,
    dm: (ms) => docDayMonth(lang, ms),
    day: (key) => docWeekday(lang, dateOfKey(key)),
    dayFull: (key) => docDayKey(lang, key),
    period: (from, to) => docPeriod(lang, dateOfKey(from).getTime(), dateOfKey(to).getTime()),
    caption: (text) => name(text).replace(/\b(\d\d)\.(\d\d)\.(\d{4})\b/g, (_, d, m, y) => docDate(lang, new Date(+y, +m - 1, +d, 12))),
    test: (t, system) => docTestLine(lang, t, system),
    accuracy: (p) => docDecimals(lang, accuracyLabel(p)),
    count: (n, what) => `${n} ${COUNT[lang][what][n === 1 ? 0 : 1]}`,
  };
}
