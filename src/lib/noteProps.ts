/**
 * Właściwości notatek (4b, plan Notatek 6.1): własne pola typu Notion — tekst, liczba, data, wybór, tak/nie,
 * odnośnik, wiele wyborów oraz „Utworzono” i „Zmieniono” (tylko do odczytu, liczone z notatki, nie zapisywane).
 * Definicje (nazwa, typ, opcje) żyją wspólnie w dokumencie; wartości — per notatka.
 * Moduł jest czysty: walidacja działa tak samo dla Y.Doc, kopii zapasowej i wpisu z formularza.
 */

import { compareText, decimalText } from "@/lib/locale";
import { dateTimeMedium } from "@/lib/dateFormat";

export const PROP_TYPES = ["text", "number", "date", "select", "checkbox", "url", "multi", "created", "updated"] as const;
export type PropType = (typeof PROP_TYPES)[number];

/** Pola z wartością liczoną z notatki (daty utworzenia i zmiany): bez edycji, bez zapisu w `props`. */
export function isReadOnlyPropType(type: PropType): boolean {
  return type === "created" || type === "updated";
}

/** Typy, które mają listę opcji. */
export function hasPropOptions(type: PropType): boolean {
  return type === "select" || type === "multi";
}

/** Daty notatki potrzebne polom „Utworzono” i „Zmieniono”. */
interface NoteTimes {
  createdAt?: number;
  updatedAt?: number;
}

export interface PropDef {
  id: string;
  name: string;
  type: PropType;
  /** Tylko dla `select` i `multi`: dozwolone wartości, w kolejności pokazywania. */
  options?: string[];
  order: number;
}

/**
 * Wartość właściwości: tekst, liczba albo data `YYYY-MM-DD` (też tekst). Brak klucza = puste pole.
 * `checkbox` to `1` (zaznaczone; odznaczone = brak klucza), `multi` to wybrane opcje złączone znakiem nowej linii
 * w kolejności opcji pola, `created`/`updated` nie mają wartości w `props`.
 */
export type PropValue = string | number;
export type NoteProps = Record<string, PropValue>;

export const PROP_LIMITS = {
  defs: 30,
  name: 40,
  text: 500,
  options: 20,
  option: 40,
  id: 200,
  numberAbs: 1e12,
  /** Zapisany tekst wartości (wiele wyborów: do 20 opcji po 40 znaków). Pole tekstowe nadal do `text`. */
  stored: 1000,
} as const;

export const PROP_TYPE_LABELS: Record<PropType, string> = {
  text: "Tekst",
  number: "Liczba",
  date: "Data",
  select: "Wybór",
  checkbox: "Tak/nie",
  url: "Odnośnik",
  multi: "Wiele wyborów",
  created: "Utworzono (tylko odczyt)",
  updated: "Zmieniono (tylko odczyt)",
};

const CHECKBOX_YES = new Set(["1", "tak", "true", "yes", "x", "✓"]);
const CHECKBOX_NO = new Set(["0", "nie", "false", "no"]);
const DOMAIN_LIKE = /^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+(\/\S*)?$/u;

/** Adres z pola: `http(s)://…` albo goła domena (dostaje `https://`); inne schematy (`javascript:`, `data:`) odpadają. */
function normalizeUrl(s: string): string | undefined {
  const candidate = /^https?:\/\//i.test(s) ? s : DOMAIN_LIKE.test(s) ? `https://${s}` : null;
  if (!candidate || candidate.length > PROP_LIMITS.text) return undefined;
  try {
    const u = new URL(candidate);
    return u.hostname.includes(".") || u.hostname === "localhost" ? candidate : undefined;
  } catch {
    return undefined;
  }
}

/** Wybrane opcje z tekstu (po przecinku lub nowej linii) w kolejności opcji pola; `unknown` — ile nie pasuje do listy. */
function pickOptions(def: PropDef, text: string): { picked: string[]; unknown: number } {
  const parts = [...new Set(text.split(/[\n,]/).map((p) => p.trim()).filter(Boolean))];
  const options = def.options ?? [];
  const picked = options.filter((o) => parts.includes(o));
  return { picked, unknown: parts.length - picked.length };
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const NUMBER_TEXT = /^-?\d+(\.\d+)?$/;

function isValidIsoDate(s: string): boolean {
  const m = ISO_DATE.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1) return false;
  const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return d <= daysInMonth;
}

/** Wartość z dowolnego wejścia (liczba z dokumentu, tekst z formularza). `undefined` = niepoprawna albo pusta. */
function coerce(def: PropDef, raw: unknown): PropValue | undefined {
  if (isReadOnlyPropType(def.type)) return undefined;
  if (def.type === "checkbox") {
    if (raw === 1) return 1;
    return typeof raw === "string" && CHECKBOX_YES.has(raw.trim().toLowerCase()) ? 1 : undefined;
  }
  if (def.type === "number") {
    if (typeof raw === "number") {
      return Number.isFinite(raw) && Math.abs(raw) <= PROP_LIMITS.numberAbs ? raw : undefined;
    }
    if (typeof raw !== "string") return undefined;
    const s = raw.trim().replace(",", ".");
    if (!NUMBER_TEXT.test(s)) return undefined;
    const n = Number(s);
    return Math.abs(n) <= PROP_LIMITS.numberAbs ? n : undefined;
  }
  if (typeof raw !== "string") return undefined;
  const s = raw.trim();
  if (!s) return undefined;
  if (def.type === "date") return isValidIsoDate(s) ? s : undefined;
  if (def.type === "select") return def.options?.includes(s) ? s : undefined;
  if (def.type === "url") return normalizeUrl(s);
  if (def.type === "multi") {
    const { picked } = pickOptions(def, s);
    return picked.length > 0 ? picked.join("\n") : undefined;
  }
  return s.length <= PROP_LIMITS.text ? s : undefined;
}

/**
 * Wejście z formularza komórki: `null` = wyczyść pole, `undefined` = niepoprawne
 * (wołający zostawia poprzednią wartość), wartość = zapisz.
 */
export function parsePropInput(def: PropDef, text: string): PropValue | null | undefined {
  if (isReadOnlyPropType(def.type)) return undefined;
  if (!text.trim()) return null;
  if (def.type === "checkbox" && CHECKBOX_NO.has(text.trim().toLowerCase())) return null;
  // Wiele wyborów: jedna nieznana opcja unieważnia wpis (literówka nie ma po cichu znikać z reszty).
  if (def.type === "multi" && pickOptions(def, text).unknown > 0) return undefined;
  return coerce(def, text);
}

/** Czyści wartości z dokumentu lub kopii: tylko klucze z identyfikatorem i poprawną wartością. */
export function cleanNoteProps(raw: unknown): NoteProps {
  const out: NoteProps = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  let count = 0;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= PROP_LIMITS.defs) break;
    if (!key || key.length > PROP_LIMITS.id) continue;
    if (typeof value === "number") {
      if (Number.isFinite(value) && Math.abs(value) <= PROP_LIMITS.numberAbs) { out[key] = value; count++; }
    } else if (typeof value === "string" && value.length <= PROP_LIMITS.stored) {
      out[key] = value; count++;
    }
  }
  return out;
}

/** Wartość notatki dla danej definicji, zgodna z jej typem; inaczej `undefined` (traktowane jak puste). */
export function propValueFor(def: PropDef, props: NoteProps | undefined, times?: NoteTimes): PropValue | undefined {
  if (def.type === "created") return times?.createdAt;
  if (def.type === "updated") return times?.updatedAt;
  const raw = props?.[def.id];
  return raw === undefined ? undefined : coerce(def, raw);
}

/** Nowy słownik wartości po zmianie jednego pola; `null` kasuje wartość. Nie rusza reszty. */
export function withPropValue(props: NoteProps | undefined, propId: string, value: PropValue | null): NoteProps {
  const next = { ...(props ?? {}) };
  if (value === null) delete next[propId];
  else next[propId] = value;
  return next;
}

/** Tekst w polu: liczby z polskim przecinkiem, tak jak się je wpisuje. */
export function propDisplayText(def: PropDef, value: PropValue | undefined): string {
  if (value === undefined) return "";
  if (def.type === "number") return decimalText(value);
  if (def.type === "checkbox") return "Tak";
  if (def.type === "multi") return String(value).split("\n").join(", ");
  if (isReadOnlyPropType(def.type)) {
    return typeof value === "number" ? dateTimeMedium(new Date(value)) : "";
  }
  return String(value);
}

export function formatPropValue(def: PropDef, props: NoteProps | undefined, times?: NoteTimes): string {
  return propDisplayText(def, propValueFor(def, props, times));
}

/** Definicja z dowolnego wejścia; `null`, gdy brakuje id, nazwy albo typ jest nieznany. */
export function cleanPropDef(raw: unknown): PropDef | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id.trim() : "";
  if (!id || id.length > PROP_LIMITS.id) return null;
  const name = typeof r.name === "string" ? r.name.trim().slice(0, PROP_LIMITS.name) : "";
  if (!name) return null;
  const type = PROP_TYPES.find((t) => t === r.type);
  if (!type) return null;
  const order = typeof r.order === "number" && Number.isFinite(r.order) ? r.order : 0;
  if (!hasPropOptions(type)) return { id, name, type, order };
  const options: string[] = [];
  if (Array.isArray(r.options)) {
    for (const o of r.options) {
      if (options.length >= PROP_LIMITS.options) break;
      if (typeof o !== "string") continue;
      // Opcje są jedną linią; przy wielu wyborach także bez przecinka, bo ten rozdziela wartości we wpisie.
      const t = o.replace(type === "multi" ? /[\r\n,]+/g : /[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, PROP_LIMITS.option);
      if (t && !options.includes(t)) options.push(t);
    }
  }
  return { id, name, type, options, order };
}

/** Lista definicji: bez duplikatów id, po kolejności, najwyżej `PROP_LIMITS.defs`. */
export function cleanPropDefs(raw: unknown): PropDef[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PropDef[] = [];
  for (const item of raw) {
    const def = cleanPropDef(item);
    if (!def || seen.has(def.id)) continue;
    seen.add(def.id);
    out.push(def);
  }
  // Remis `order` rozstrzyga id — kolejność z `Y.Map` zależy od urządzenia (A4.5).
  return out.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, PROP_LIMITS.defs);
}

/** Typy, między którymi można przełączać istniejące pole (N7). Daty liczone z notatki nie mają własnych wartości. */
export const RETYPE_TYPES = PROP_TYPES.filter((t) => !isReadOnlyPropType(t));

/**
 * Wartość pola po zmianie typu (N7): tekst, jaki było widać, czytany według nowego typu. `undefined` = nie pasuje.
 * Wartość, która nie pasowała już do starego typu, bierzemy surową — dlatego powrót do poprzedniego typu ją odzyskuje.
 */
export function retypeValue(from: PropDef, to: PropDef, raw: PropValue): PropValue | undefined {
  const shown = coerce(from, raw);
  return coerce(to, shown === undefined ? String(raw) : propDisplayText(from, shown));
}

/**
 * Definicja z nowym typem (N7). Pole, które dopiero dostaje listę opcji, bierze je z wpisanych wartości
 * (do limitu), żeby nie zniknęły po zmianie z tekstu na wybór.
 */
export function retypePropDef(def: PropDef, type: PropType, values: readonly PropValue[]): PropDef | null {
  if (isReadOnlyPropType(def.type) || isReadOnlyPropType(type)) return null;
  if (!hasPropOptions(type)) return cleanPropDef({ ...def, type, options: undefined });
  const own = def.options ?? [];
  const seen = own.length ? own : values.flatMap((v) => {
    const shown = coerce(def, v);
    const text = shown === undefined ? "" : propDisplayText(def, shown);
    return type === "multi" ? text.split(",") : [text];
  }).map((t) => t.trim()).filter((t) => t && t.length <= PROP_LIMITS.option);
  return cleanPropDef({ ...def, type, options: seen });
}

/** Ile wpisanych wartości przejdzie do nowego typu, a ile się nie zmieści (te zostają w danych, pole jest puste). */
export function retypePreview(def: PropDef, type: PropType, notes: readonly { props?: NoteProps }[]): { fit: number; unfit: number } {
  const values = notes.flatMap((n) => (n.props && Object.hasOwn(n.props, def.id) ? [n.props[def.id]] : []));
  const next = retypePropDef(def, type, values);
  const fit = next ? values.filter((v) => retypeValue(def, next, v) !== undefined).length : 0;
  return { fit, unfit: values.length - fit };
}

/** Klucz porównania nazw pól: bez spacji na brzegach i bez wielkości liter. */
export function propNameKey(name: string): string {
  return name.trim().toLowerCase();
}

/** Czy nazwa jest już zajęta (bez wielkości liter); `exceptId` pozwala zostawić nazwę własnej definicji. */
export function propNameTaken(defs: PropDef[], name: string, exceptId?: string): boolean {
  const n = propNameKey(name);
  return defs.some((d) => d.id !== exceptId && propNameKey(d.name) === n);
}

/** Definicja o tej nazwie (bez wielkości liter) — import dopasowuje pola z pliku po nazwie. */
export function findPropDefByName(defs: PropDef[], name: string): PropDef | undefined {
  const n = propNameKey(name);
  return defs.find((d) => propNameKey(d.name) === n);
}

/** Nowa definicja z formularza. `options` liczy się tylko dla wyboru. */
export function makePropDef(defs: PropDef[], name: string, type: PropType, options: string[] = [], id: string = crypto.randomUUID()): PropDef | null {
  const order = defs.reduce((max, d) => Math.max(max, d.order), -1) + 1;
  return cleanPropDef({ id, name, type, options: hasPropOptions(type) ? options : undefined, order });
}

/**
 * Porównanie dwóch notatek po jednym polu. Puste wartości zawsze na końcu, niezależnie od kierunku
 * (inaczej przy malejącym sortowaniu wszystkie notatki bez liczby wpadałyby na górę).
 * Liczby porównywane jak liczby, reszta jak tekst z polskim porządkiem (`10` po `9`).
 */
export function comparePropsForSort(def: PropDef, a: NoteProps | undefined, b: NoteProps | undefined, dir: 1 | -1, ta?: NoteTimes, tb?: NoteTimes): number {
  const va = propValueFor(def, a, ta);
  const vb = propValueFor(def, b, tb);
  if (va === undefined || vb === undefined) return va === vb ? 0 : va === undefined ? 1 : -1;
  if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
  return compareText(String(va), String(vb), { numeric: true, sensitivity: "base" }) * dir;
}

/** Pola z wartością, w kolejności pokazywania, jako pary `[nazwa, tekst]` — do eksportu tekstowego. */
export function filledPropEntries(defs: PropDef[], props: NoteProps | undefined): [string, string][] {
  // Pola tylko do odczytu (daty notatki) są już w metadanych notatki — w eksporcie wróciłyby jako zwykły tekst.
  return [...defs]
    .filter((def) => !isReadOnlyPropType(def.type))
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((def): [string, string] => [def.name, formatPropValue(def, props)])
    .filter(([, text]) => text !== "");
}
