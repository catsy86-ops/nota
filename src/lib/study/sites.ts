import type { JournalEntry } from "./journalEntry";
import { cleanSignature, type SiteSignature } from "./signature";
import { cleanStages, type SiteStage } from "./stages";
import { cleanOrderLog, cleanShortages, type OrderLogEntry, type Shortage } from "./shortages";
import { SITE_ACCESS_MAX, SITE_PHONE_MAX } from "./contact";
import { cleanSiteHours, type SiteHours } from "./siteHours";
import { cleanSiteDocs, type SiteDoc } from "./siteDocs";
import { cleanServiceCalls, isDayKey, type ServiceCall } from "./service";
import { cleanPlanItems, type PlanItem } from "./planItems";
import { cleanGeo, type GeoPoint } from "./geo";
import { cleanTrade, isTradeId, tradePack } from "./trades/registry";

/**
 * Karty budów dziennika. Wpis trzyma `siteId` i kopię nazwy (`site`) — starsza wersja
 * aplikacji i tekst raportu dalej ją widzą. Wpisy sprzed kart mają tylko nazwę: ich
 * budowa to `siteKey(nazwa)`, liczone przy odczycie, więc migracja niczego nie
 * przepisuje w dokumencie i dwa telefony nie robią sobie dwóch kart tej samej budowy.
 * Karta trafia do dokumentu dopiero przy zapisie (nowa budowa, edycja karty).
 */

/** Najwyższa stawka godzinowa budowy (zł/h) — ponad to to raczej literówka. */
export const SITE_RATE_MAX = 10_000;

export interface SiteCard {
  id: string;
  name: string;
  address: string;
  investor: string;
  /** Lokalizacja budowy zapisana na miejscu (`geo.ts`) — nowy wpis podpowiada najbliższą budowę. */
  geo?: GeoPoint;
  /** Telefon inwestora (`contact.ts`); brak = nie wpisany. */
  phone?: string;
  /** Kierownik budowy albo osoba na miejscu. */
  manager?: string;
  managerPhone?: string;
  /** Telefon hurtowni do zamówień przez WhatsApp (`order.ts`); brak = bez numeru, WhatsApp pyta o odbiorcę. */
  supplierPhone?: string;
  /** Dostęp do budowy: kod do bramy, gdzie klucze, od której wejście. */
  access?: string;
  /** Moment założenia karty (ms). */
  created: number;
  /** Budowa w archiwum od (ms) — znika z pigułek, wpisy zostają. */
  archived?: number;
  /**
   * Ostatnie zamówienie kształtek (ms). Zamówienie liczy kształtki z wpisów nowszych niż ten moment
   * (`order.ts`). Brak = nigdy nie zamawiano, liczy się cała historia budowy.
   */
  orderedAt?: number;
  /**
   * Granica czasu dla wpisów bez `ordered` (`order.ts` → `orderCutoff`). Ważna tylko, gdy `at` = `orderedAt`;
   * inaczej ostatnie zamówienie zrobiła starsza wersja, która wpisów nie oznacza, i liczy się sam `orderedAt`.
   */
  orderCut?: { at: number; cut: number };
  /** Etapy budowy (`stages.ts`); brak = lista domyślna, jeszcze nieruszana. */
  stages?: SiteStage[];
  /** Braki materiału ze statusem (`shortages.ts`); brak = lista pusta, jeszcze nieruszana. */
  shortages?: Shortage[];
  /** Historia zamówień kształtek, od najstarszego (`shortages.ts`). */
  orders?: OrderLogEntry[];
  /** Godziny pracy na tej budowie, po jednej pozycji na dzień (`siteHours.ts`); brak = nic nie wpisano. */
  hours?: SiteHours[];
  /** Plany i dokumenty budowy (`siteDocs.ts`); brak = nic nie dodano. */
  docs?: SiteDoc[];
  /** Zgłoszenia serwisowe po odbiorze (`service.ts`). */
  service?: ServiceCall[];
  /** Plan na dziś (P-5): zadania na budowę, odhaczane w ciągu dnia; brak = bez planu. */
  plan?: PlanItem[];
  /** Ostatni dzień gwarancji („2028-10-16”); brak = nie wpisano. */
  warranty?: string;
  /** P2.8: stawka godzinowa na tej budowie (zł/h) do rozliczenia; brak = nie wpisano. */
  rate?: number;
  /** P2.4: podpis klienta na protokole odbioru (`signature.ts`); brak = nie podpisano. */
  signature?: SiteSignature;
  /**
   * Branża budowy (`trades/registry.ts` → `tradeOf`). Brak = hydraulik, także na każdej karcie sprzed wyboru branż.
   * Nieznana wartość (nowsza wersja aplikacji) zostaje w karcie.
   */
  trade?: string;
  /** Język dokumentów dla klienta (`docLang.ts` → `docLangOf`): „de”, „en”; brak = polski. Nieznany kod zostaje w karcie. */
  docLang?: string;
}

/**
 * Pola karty, które ta wersja zna (Plan-nowy 1.4). `writeCard` kasuje tylko te, których brak w zapisie;
 * pola z nowszej wersji zostają, żeby edycja karty tutaj ich nie wycinała (jak `JOURNAL_ENTRY_KEYS`).
 * `satisfies` pilnuje kompletności: nowe pole `SiteCard` bez wpisu tutaj nie przejdzie typecheck.
 */
export const SITE_CARD_KEYS: ReadonlySet<string> = new Set(Object.keys({
  id: 1, name: 1, address: 1, investor: 1, geo: 1, phone: 1, manager: 1, managerPhone: 1, supplierPhone: 1,
  access: 1, created: 1, archived: 1, orderedAt: 1, orderCut: 1, stages: 1, shortages: 1, orders: 1, hours: 1, docs: 1,
  service: 1, plan: 1, warranty: 1, rate: 1, signature: 1, trade: 1, docLang: 1,
} satisfies Record<keyof SiteCard, 1>));

export const SITE_NAME_MAX = 120;
export const SITE_FIELD_MAX = 200;

/** Małe litery bez ogonków — „zolta” znajduje „żółta”. */
import { entrySiteId, fold, foldName, siteKey } from "./siteKey";
import { safeLine } from "@/lib/safeText";
export { entrySiteId, fold, foldName, siteKey };

// Pola karty idą do PDF-ów i nazw plików dla klienta — bez znaków sterujących i przełączników kierunku.
const str = (v: unknown, max: number) => (typeof v === "string" ? safeLine(v).slice(0, max) : "");

/** Kształt karty; `null` = nie do uratowania. */
const withStages = (stages: SiteStage[] | undefined) => (stages ? { stages } : {});
const optional = <K extends string, V>(k: K, v: V | undefined) => (v === undefined ? {} : ({ [k]: v } as Record<K, V>));

/** Pole tekstowe karty, które nie musi być wpisane: pusty tekst = brak pola. */
const optionalText = <K extends string>(k: K, v: unknown, max: number) => optional(k, str(v, max) || undefined);

const withGeo = (geo: GeoPoint | undefined) => (geo ? { geo } : {});

function cleanOrderCut(v: unknown): SiteCard["orderCut"] {
  const c = v as Partial<NonNullable<SiteCard["orderCut"]>> | null | undefined;
  return c && Number.isFinite(c.at) && Number.isFinite(c.cut) ? { at: c.at!, cut: c.cut! } : undefined;
}

export function cleanSite(raw: unknown): SiteCard | null {
  const s = raw as Partial<SiteCard> | null;
  if (!s || typeof s !== "object" || typeof s.id !== "string" || !s.id || s.id.length > 64) return null;
  const name = str(s.name, SITE_NAME_MAX);
  if (!name) return null;
  return {
    id: s.id, name,
    address: str(s.address, SITE_FIELD_MAX),
    investor: str(s.investor, SITE_FIELD_MAX),
    ...optionalText("phone", s.phone, SITE_PHONE_MAX),
    ...optionalText("manager", s.manager, SITE_FIELD_MAX),
    ...optionalText("managerPhone", s.managerPhone, SITE_PHONE_MAX),
    ...optionalText("supplierPhone", s.supplierPhone, SITE_PHONE_MAX),
    ...optionalText("access", s.access, SITE_ACCESS_MAX),
    created: typeof s.created === "number" && Number.isFinite(s.created) ? s.created : 0,
    ...(typeof s.archived === "number" && Number.isFinite(s.archived) ? { archived: s.archived } : {}),
    ...(typeof s.orderedAt === "number" && Number.isFinite(s.orderedAt) ? { orderedAt: s.orderedAt } : {}),
    ...optional("orderCut", cleanOrderCut(s.orderCut)),
    ...withStages(cleanStages(s.stages)),
    ...optional("shortages", cleanShortages(s.shortages)),
    ...optional("orders", cleanOrderLog(s.orders)),
    ...optional("hours", cleanSiteHours(s.hours)),
    ...optional("docs", cleanSiteDocs(s.docs)),
    ...optional("service", cleanServiceCalls(s.service)),
    ...(cleanPlanItems(s.plan).length ? { plan: cleanPlanItems(s.plan) } : {}),
    ...(isDayKey(s.warranty) ? { warranty: s.warranty } : {}),
    ...(typeof s.rate === "number" && Number.isFinite(s.rate) && s.rate > 0 && s.rate <= SITE_RATE_MAX ? { rate: Math.round(s.rate * 100) / 100 } : {}),
    ...withGeo(cleanGeo(s.geo)),
    ...optional("signature", cleanSignature(s.signature)),
    ...optional("trade", cleanTrade(s.trade)),
    ...(typeof s.docLang === "string" && /^[a-z]{2}$/.test(s.docLang) && s.docLang !== "pl" ? { docLang: s.docLang } : {}),
  };
}

export interface SiteInfo extends SiteCard {
  /** Karta zapisana w dokumencie; `false` = budowa tylko z nazw we wpisach. */
  stored: boolean;
  count: number;
  /** Nierozwiązane problemy. */
  open: number;
  /** Pierwszy i ostatni wpis (ms); `null` = bez wpisów. */
  first: number | null;
  last: number | null;
}

/**
 * Wszystkie budowy: karty i nazwy ze starych wpisów, od ostatnio używanej (wpis albo
 * założenie karty). Nazwa budowy bez karty — z najnowszego wpisu.
 */
export function siteDirectory(sites: Readonly<Record<string, SiteCard>>, journal: readonly JournalEntry[]): SiteInfo[] {
  const out = new Map<string, SiteInfo>();
  for (const card of Object.values(sites)) out.set(card.id, { ...card, stored: true, count: 0, open: 0, first: null, last: null });
  for (const e of journal) {
    const id = entrySiteId(e);
    if (!id) continue;
    let info = out.get(id);
    if (!info) out.set(id, (info = { id, name: e.site.trim(), address: "", investor: "", created: e.at, stored: false, count: 0, open: 0, first: null, last: null }));
    else if (!info.stored && (info.last ?? -Infinity) < e.at) info.name = e.site.trim();
    info.count++;
    if (e.kind === "problem" && e.resolved === undefined) info.open++;
    info.first = info.first === null ? e.at : Math.min(info.first, e.at);
    info.last = info.last === null ? e.at : Math.max(info.last, e.at);
  }
  const used = (s: SiteInfo) => Math.max(s.last ?? -Infinity, s.created);
  return [...out.values()].sort((a, b) => used(b) - used(a) || a.name.localeCompare(b.name, "pl"));
}

/** Budowa o tej nazwie (bez ogonków i wielkości liter); czynna przed archiwalną. */
export function findSiteByName(dir: readonly SiteInfo[], name: string): SiteInfo | undefined {
  const key = foldName(name);
  if (!key) return undefined;
  const same = dir.filter((s) => foldName(s.name) === key);
  return same.find((s) => s.archived === undefined) ?? same[0];
}

/**
 * Pierwsza wolna nazwa budowy: `base` + sufiks z numerem próby (`suffix(1)`, `suffix(2)`, …), przycięta tak, by całość mieściła
 * się w limicie nazwy. Porównanie jak w `findSiteByName` (bez ogonków i wielkości liter); po 999 próbach sufiks dostaje znacznik czasu.
 */
export function freeSiteName(base: string, suffix: (attempt: number) => string, taken: readonly SiteInfo[]): string {
  const fit = (tail: string) => `${base.slice(0, SITE_NAME_MAX - tail.length).trimEnd()}${tail}`;
  for (let i = 1; i < 1000; i++) {
    const candidate = fit(suffix(i));
    if (!findSiteByName(taken, candidate)) return candidate;
  }
  return fit(suffix(Date.now()));
}

/**
 * Id nowej budowy: zwykle `siteKey(nazwa)` (ta sama nazwa na dwóch urządzeniach daje jedną kartę). Gdy to id trzyma karta,
 * której nazwę potem zmieniono, nowa budowa dostaje losowe — inaczej jej zapis nadpisałby cudzą kartę.
 */
export function freeSiteId(dir: readonly Pick<SiteInfo, "id">[], name: string): string {
  const key = siteKey(name);
  return dir.some((s) => s.id === key) ? `s-${crypto.randomUUID().slice(0, 13)}` : key;
}

/**
 * Pola branży w nowej karcie. Poza hydraulikiem od razu z listą etapów: aplikacja sprzed branż nie zna pola `trade`
 * i bez zapisanej listy pokazałaby na tej budowie etapy hydraulika.
 */
export function newSiteTrade(trade: string | undefined): Pick<SiteCard, "trade" | "stages"> {
  const clean = cleanTrade(trade);
  return clean ? { trade: clean, ...(isTradeId(clean) ? { stages: tradePack(clean).stages.map((s) => ({ ...s })) } : {}) } : {};
}

/**
 * Nazwa z arkusza → budowa wpisu. Nowa nazwa zakłada kartę (`card`) w branży `trade`; id ze starej nazwy,
 * chyba że zajęła je karta, której nazwę potem zmieniono.
 */
export function resolveSite(
  dir: readonly SiteInfo[],
  name: string,
  now: number,
  trade?: string,
): { siteId: string | undefined; site: string; card?: SiteCard } {
  const clean = name.trim().slice(0, SITE_NAME_MAX);
  if (!clean) return { siteId: undefined, site: "" };
  const found = findSiteByName(dir, clean);
  if (found) return { siteId: found.id, site: found.name };
  const id = freeSiteId(dir, clean);
  return { siteId: id, site: clean, card: { id, name: clean, address: "", investor: "", created: now, ...newSiteTrade(trade) } };
}
