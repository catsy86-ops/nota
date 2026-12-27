import { cleanEntry, type JournalEntry } from "./journalEntry";
import { cleanShortages, SHORTAGES_MAX, type Shortage } from "./shortages";
import { cleanStages, STAGES_MAX, type SiteStage } from "./stages";
import { cleanPlanItems, type PlanItem } from "./planItems";
import { cleanPoint, cleanRoom, POINT_STEPS, POINTS_MAX, ROOMS_MAX, storedPoint, type Room, type WaterPoint } from "./points";
import { packageMeasure, planMeasureImport, type MeasureImport, type PackageMeasure, type SiteMeasure } from "./measure";
import { AUTHOR_MAX, cleanAuthor } from "./companyPrefs";
import { cleanTrade } from "./trades/registry";
import { safeLine } from "@/lib/safeText";

/**
 * H5.2 Paczka budowy `.budowa` — wymiana jednej budowy z pomocnikiem bez serwera (WhatsApp, plik).
 * Czyste funkcje: budowa paczki, odczyt (dane niezaufane — wszystko przez `clean*`) i plan scalenia.
 * Zapis do danych i zdjęcia: `sitePackageIo.ts`. Przegląd `security-reviewer` 2026-11-02 przed kodem.
 * W pliku nie ma pieniędzy (stawki, także punktów, rozliczenia, fuchy, kwoty i akceptacje robót dodatkowych), kontaktów
 * i telefonów (H-7), podpisów i nazwisk podpisujących (także osoby i numeru uprawnień z pomiarów),
 * lokalizacji wpisów, nagrań, oryginałów narysowanych zdjęć, danych Nauki (temat, odhaczenia) ani
 * odpowiedzialnego za usterkę. Kod dostępu (brama, klucze) tylko na wyraźny wybór.
 */

export const SITE_PACKAGE_FORMAT = "notki-budowa";
export const SITE_PACKAGE_VERSION = 1;
export const SITE_PACKAGE_MAX_BYTES = 40 * 1024 * 1024;
/** Wpisy z jednego pliku — każdy zostaje na stałe w dokumencie Yjs i jedzie na wszystkie urządzenia. */
export const SITE_PACKAGE_ENTRIES_MAX = 500;
export const SITE_PACKAGE_IMAGES_MAX = 200;
/** Miejsce na zdjęcia w wysyłanym pliku: reszta limitu zostaje na wpisy, a kompresja base64 nie jest potrzebna, żeby się zmieścić. */
export const SITE_PACKAGE_IMAGES_BUDGET = 36 * 1024 * 1024;
/** Zdjęcie z pliku: jak zdjęcia zapisywane na urządzeniu (`MAX_IMAGE_BYTES`), base64 to ~4/3 bajtów. */
export const SITE_PACKAGE_IMAGE_BYTES = 2 * 1024 * 1024;
const IMAGE_B64_MAX = Math.ceil(SITE_PACKAGE_IMAGE_BYTES * 4 / 3) + 64;
const PLAN_MAX = 5;
const FIELD_MAX = 200;
const ACCESS_MAX = 300;
const SITE_NAME_MAX = 120;
const DAY = 24 * 60 * 60 * 1000;

export interface SitePackage {
  format: typeof SITE_PACKAGE_FORMAT;
  version: number;
  exportedAt: number;
  /** Kto wysłał (imię z urządzenia, H5.1) — niezweryfikowane. */
  by?: string;
  /** `trade` — branża budowy (`trades/registry.ts`); brak = hydraulik. */
  site: { id: string; name: string; address: string; access?: string; trade?: string };
  stages: SiteStage[];
  shortages: Shortage[];
  plan: PlanItem[];
  rooms: Room[];
  points: WaterPoint[];
  /** Pomiary instalacji elektrycznej; brak = budowa bez pomiarów. Starsza wersja aplikacji pomija to pole. */
  measure?: PackageMeasure;
  entries: JournalEntry[];
  /** Klucz zdjęcia (SHA-256) → data URL; brak = paczka bez zdjęć. */
  images?: Record<string, string>;
  /** Tylko po wczytaniu (nie jest częścią pliku): ile wpisów z pliku pominięto ponad limit — pokazywane przed wczytaniem. */
  entriesSkipped?: number;
}

/**
 * Pola wpisu, które jadą w paczce. Lista dozwolonych, nie zakazanych: nowe pole (kwota, podpis, osoba) nie wyjdzie z
 * urządzenia, dopóki ktoś go tu świadomie nie dopisze. Ta sama lista działa przy odczycie obcego pliku.
 */
const PACKAGE_ENTRY_KEYS = [
  "id", "at", "added", "kind", "text", "site", "images", "captions", "dimensions", "level", "barcode", "summary",
  "resolved", "solution", "due", "after", "faultStage", "faultStageAt", "test", "testSystem", "testPhoto",
  "fittings", "pipes", "supply", "stage", "point", "room", "wall", "by", "extraWork", "wTemp", "wRain",
] as const satisfies readonly (keyof JournalEntry)[];

/** Wpis w paczce: bez lokalizacji, nagrań, oryginałów rysunków, danych Nauki, osób, podpisów, kwot i akceptacji klienta. */
function packageEntry(e: JournalEntry): JournalEntry {
  const rest = Object.fromEntries(PACKAGE_ENTRY_KEYS.filter((k) => e[k] !== undefined).map((k) => [k, e[k]])) as unknown as JournalEntry;
  // Decyzja zostaje decyzją, ale bez nazwiska.
  return { ...rest, topic: null, checked: [], ...(e.decidedBy ? { decidedBy: "Inwestor" } : {}) };
}

/** Punkt w paczce: bez zamrożonej stawki. */
function packagePoint({ rate: _r, ...p }: WaterPoint): WaterPoint {
  return p;
}

export function buildSitePackage(
  card: { id: string; name: string; address: string; access?: string; trade?: string; stages?: SiteStage[]; shortages?: Shortage[]; plan?: PlanItem[] },
  data: { entries: readonly JournalEntry[]; rooms: readonly Room[]; points: readonly WaterPoint[]; measure?: SiteMeasure },
  opts: { by?: string; now: number; access: boolean },
): SitePackage {
  const measure = data.measure && packageMeasure({ circuits: data.measure.circuits, ...data.measure.head });
  return {
    format: SITE_PACKAGE_FORMAT,
    version: SITE_PACKAGE_VERSION,
    exportedAt: opts.now,
    ...(opts.by ? { by: opts.by } : {}),
    site: { id: card.id, name: card.name, address: card.address, ...(opts.access && card.access ? { access: card.access } : {}), ...(card.trade ? { trade: card.trade } : {}) },
    stages: card.stages ?? [],
    shortages: card.shortages ?? [],
    plan: card.plan ?? [],
    rooms: [...data.rooms],
    // Rodzaj z innej branży idzie w `kind` (`storedPoint`): starsza aplikacja u pomocnika inaczej zapisałaby „Inny” na zawsze.
    points: data.points.map((p) => storedPoint(packagePoint(p))),
    ...(measure ? { measure } : {}),
    entries: data.entries.map(packageEntry),
  };
}

/** Klucze zdjęć wpisów (przed i po naprawie) — tylko te mogą przyjść w `images`. */
export function packageImageRefs(entries: readonly JournalEntry[]): Set<string> {
  const refs = new Set<string>();
  for (const e of entries) for (const r of [...e.images, ...(e.after ?? [])]) refs.add(r);
  return refs;
}

export type ParseResult = { ok: true; pkg: SitePackage } | { ok: false; error: string };

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;
const text = (v: unknown, max: number) => (typeof v === "string" ? safeLine(v).slice(0, max) : "");

/** Czas z pliku: poza zakresem 0…teraz+1 dzień = śmieć (np. `9e15` wygrywałby każde scalenie). */
const timeOk = (t: unknown, now: number) => typeof t === "number" && Number.isFinite(t) && t >= 0 && t <= now + DAY;

/**
 * Plik od innej osoby → paczka po czyszczeniu albo błąd po ludzku. Format i wersja dokładnie, każda lista
 * przez swoje `clean*` z limitem, czasy z przyszłości odrzucone, zdjęcia tylko te, do których odwołują
 * się wpisy, jako base64 obrazu do 2 MB. Rodzaj bajtów obrazu sprawdza zapis (`sitePackageIo.ts`).
 */
export function parseSitePackage(raw: string, now: number): ParseResult {
  if (raw.length > SITE_PACKAGE_MAX_BYTES * 1.4) return { ok: false, error: "Plik jest za duży (limit 40 MB)." };
  let d: Partial<SitePackage> | null;
  try { d = JSON.parse(raw); } catch { return { ok: false, error: "To nie jest plik budowy." }; }
  if (!d || typeof d !== "object" || d.format !== SITE_PACKAGE_FORMAT) return { ok: false, error: "To nie jest plik budowy." };
  // D5.4: nowsza wersja pliku — odmowa; starsza — przyjęta (przy zmianie kształtu tu przyjdzie migracja).
  if (typeof d.version !== "number" || !Number.isInteger(d.version) || d.version < 1) return { ok: false, error: "To nie jest plik budowy." };
  if (d.version > SITE_PACKAGE_VERSION) return { ok: false, error: "Plik z nowszej wersji aplikacji — zaktualizuj aplikację." };
  const s = d.site as Partial<SitePackage["site"]> | undefined;
  const name = text(s?.name, SITE_NAME_MAX);
  if (!s || !isId(s.id) || !name) return { ok: false, error: "W pliku brakuje danych budowy." };

  // Ponad limit zostają najnowsze wpisy (nie pierwsze z pliku), a liczba pominiętych trafia do podsumowania (W2).
  const rawEntries: unknown[] = Array.isArray(d.entries) ? d.entries : [];
  const atOf = (e: unknown) => { const t = (e as { at?: unknown } | null)?.at; return typeof t === "number" ? t : 0; };
  const kept = rawEntries.length > SITE_PACKAGE_ENTRIES_MAX
    ? [...rawEntries].sort((a, b) => atOf(b) - atOf(a)).slice(0, SITE_PACKAGE_ENTRIES_MAX)
    : rawEntries;
  const entriesSkipped = rawEntries.length - kept.length;
  const entries = kept
    .map(cleanEntry)
    .filter((e): e is JournalEntry => !!e && timeOk(e.at, now) && (e.resolved === undefined || timeOk(e.resolved, now)))
    .map(packageEntry);
  const stages = (cleanStages(d.stages) ?? []).filter((x) => x.done === undefined || timeOk(x.done, now));
  const shortages = (cleanShortages(d.shortages) ?? []).filter((x) => timeOk(x.at, now) && (x.changed === undefined || timeOk(x.changed, now)));
  const plan = cleanPlanItems(d.plan).filter((x) => timeOk(x.at, now) && (x.doneAt === undefined || timeOk(x.doneAt, now)));
  const rooms = (Array.isArray(d.rooms) ? d.rooms.slice(0, ROOMS_MAX) : []).map(cleanRoom).filter((r): r is Room => !!r);
  const points = (Array.isArray(d.points) ? d.points.slice(0, POINTS_MAX) : [])
    .map(cleanPoint)
    .filter((p): p is WaterPoint => !!p && POINT_STEPS.every((st) => p.steps[st] === undefined || timeOk(p.steps[st], now)))
    .map(packagePoint);

  const measure = packageMeasure(d.measure);

  const refs = packageImageRefs(entries);
  const images: Record<string, string> = {};
  if (d.images && typeof d.images === "object") {
    const src = new Map(Object.entries(d.images as Record<string, unknown>));
    let n = 0;
    for (const ref of refs) {
      const url = src.get(ref);
      if (n >= SITE_PACKAGE_IMAGES_MAX) break;
      if (typeof url === "string" && url.length <= IMAGE_B64_MAX && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url)) { images[ref] = url; n++; }
    }
  }
  const access = text(s.access, ACCESS_MAX);
  const by = cleanAuthor(d.by);
  const trade = cleanTrade(s.trade);
  return {
    ok: true,
    pkg: {
      format: SITE_PACKAGE_FORMAT,
      version: SITE_PACKAGE_VERSION,
      exportedAt: timeOk(d.exportedAt, now) ? d.exportedAt! : 0,
      ...(by ? { by } : {}),
      site: { id: s.id, name, address: text(s.address, FIELD_MAX), ...(access ? { access } : {}), ...(trade ? { trade } : {}) },
      stages, shortages, plan, rooms, points, ...(measure ? { measure } : {}), entries,
      ...(Object.keys(images).length ? { images } : {}),
      ...(entriesSkipped > 0 ? { entriesSkipped } : {}),
    },
  };
}

/**
 * Lista po scaleniu: ta sama pozycja — nowsza zmiana wygrywa; pozycje z pliku, których nie ma, dochodzą
 * tylko do limitu listy (lokalne zajmują miejsca pierwsze, nadmiar z pliku odpada i jest liczony).
 */
function mergeById<T extends { id: string }>(local: readonly T[], incoming: readonly T[], stamp: (x: T) => number, max: number, mark: (x: T) => T) {
  const next = local.map((x) => ({ ...x }));
  let added = 0, updated = 0, dropped = 0;
  for (const inc of incoming) {
    const i = next.findIndex((x) => x.id === inc.id);
    if (i >= 0) {
      if (stamp(inc) > stamp(next[i])) { next[i] = mark(inc); updated++; }
      continue;
    }
    if (next.length >= max) { dropped++; continue; }
    next.push(mark(inc));
    added++;
  }
  return { next, added, updated, dropped };
}

const pointStamp = (p: WaterPoint) => Math.max(0, ...POINT_STEPS.map((s) => p.steps[s] ?? 0));

/** Podpis pozycji z pliku: zawsze „… · z pliku”, także gdy imię w pliku jest takie jak Twoje (H5.1 + przegląd). */
export function fromFileAuthor(by: string | undefined): string {
  return `${(by ?? "pomocnik").slice(0, AUTHOR_MAX - 10)} · z pliku`;
}

export interface ImportPlan {
  entries: JournalEntry[];
  stages: SiteStage[];
  shortages: Shortage[];
  plan: PlanItem[];
  rooms: Room[];
  /** Istniejące tu pomieszczenia, którym plik dokłada ściany „bez przewodów”. */
  noRoutes: { room: string; walls: string[] }[];
  points: WaterPoint[];
  /** Obwody i nagłówek do zapisania w `studyMeasure` (`planMeasureImport`). */
  measure: Pick<MeasureImport, "circuits" | "head">;
  /** `circuitsKept`: obwody z innymi danymi niż na tym urządzeniu — zostają tutejsze. */
  /** Data albo miernik z pliku, inne niż w tutejszym protokole — dochodzące wyniki trafią pod tutejszy nagłówek. */
  measureOther?: MeasureImport["other"];
  counts: { entries: number; stages: number; shortages: number; plan: number; points: number; /** Pomieszczenia z nowymi ścianami „bez przewodów”. */ noRoutes: number; circuits: number; circuitsKept: number; images: number; dropped: number };
  listsChanged: { stages: boolean; shortages: boolean; plan: boolean };
}

/**
 * Plan scalenia paczki z lokalną budową `target`. Wpisy: tylko nowe id, z budową docelową (nie z pliku),
 * etap i punkt tylko, gdy istnieją w budowie docelowej. Istniejący wpis zostaje (wpisy nie mają czasu
 * zmiany). Punkt tylko do istniejącego (albo dochodzącego) pomieszczenia. Pomiary: `planMeasureImport`. Usunięcia nie przechodzą.
 */
export function planImport(
  pkg: SitePackage,
  target: { id: string; name: string },
  local: { journalIds: ReadonlySet<string>; stages: readonly SiteStage[]; shortages: readonly Shortage[]; plan: readonly PlanItem[]; rooms: readonly Room[]; points: readonly WaterPoint[]; measure?: SiteMeasure; hasImage?: (ref: string) => boolean },
): ImportPlan {
  const by = fromFileAuthor(pkg.by);
  const st = mergeById(local.stages, pkg.stages, (x) => x.done ?? 0, STAGES_MAX, (x) => ({ ...x }));
  const sh = mergeById(local.shortages, pkg.shortages, (x) => x.changed ?? x.at, SHORTAGES_MAX, (x) => ({ ...x, by }));
  const pl = mergeById(local.plan, pkg.plan, (x) => x.doneAt ?? x.at, PLAN_MAX, (x) => ({ ...x }));

  const localRooms = new Set(local.rooms.map((r) => r.id));
  const room = mergeById(local.rooms, pkg.rooms, () => 0, ROOMS_MAX, (x) => ({ ...x }));
  const rooms = room.next.filter((r) => !localRooms.has(r.id));
  const noRoutes = local.rooms.flatMap((l) => {
    const have = l.noRoutes ?? [];
    const more = (pkg.rooms.find((r) => r.id === l.id)?.noRoutes ?? []).filter((w) => !have.includes(w));
    return more.length > 0 ? [{ room: l.id, walls: [...have, ...more] }] : [];
  });
  const roomIds = new Set(room.next.map((r) => r.id));
  const measure = planMeasureImport(pkg.measure, local.measure ?? { circuits: [], head: {} });
  const circuitIds = new Set([...(local.measure?.circuits ?? []), ...measure.circuits].map((c) => c.id));
  const known = (id: string | undefined) => (id !== undefined && circuitIds.has(id) ? id : undefined);
  const localPoints = new Map(local.points.map((p) => [p.id, p]));
  let pointSlots = POINTS_MAX - local.points.length;
  let pointsDropped = 0;
  const points: WaterPoint[] = [];
  for (const p of pkg.points) {
    if (!roomIds.has(p.room)) { pointsDropped++; continue; }
    const l = localPoints.get(p.id);
    if (l) {
      // Paczka ze starszej wersji nie zna obwodów, a wybór obwodu nie zmienia dat kroków: brak pola to nie odpięcie,
      // a obwód wybrany u pomocnika wchodzi także w punkt bez nowszych kroków, o ile tu żadnego nie ma.
      const circuit = known(p.circuit) ?? l.circuit;
      if (pointStamp(p) > pointStamp(l)) points.push({ ...p, room: l.room, by, ...(l.rate !== undefined ? { rate: l.rate } : {}), circuit });
      else if (!known(l.circuit) && known(p.circuit)) points.push({ ...l, circuit });
      continue;
    }
    if (pointSlots <= 0) { pointsDropped++; continue; }
    pointSlots--;
    points.push({ ...p, by });
  }

  const stageIds = new Set(st.next.map((x) => x.id));
  const pointIds = new Set([...local.points.map((p) => p.id), ...points.map((p) => p.id)]);
  const entries = pkg.entries
    .filter((e) => !local.journalIds.has(e.id))
    .map((e) => {
      const { stage, point, room: wallRoom, wall, ...rest } = e;
      return {
        ...rest,
        site: target.name,
        siteId: target.id,
        by,
        ...(stage && stageIds.has(stage) ? { stage } : {}),
        ...(point && pointIds.has(point) ? { point } : {}),
        ...(wall && wallRoom && roomIds.has(wallRoom) ? { room: wallRoom, wall } : {}),
      };
    });
  const imageRefs = packageImageRefs(entries);
  return {
    entries,
    stages: st.next,
    shortages: sh.next,
    plan: pl.next,
    rooms,
    noRoutes,
    points,
    measure: { circuits: measure.circuits, head: measure.head },
    ...(measure.other ? { measureOther: measure.other } : {}),
    counts: {
      entries: entries.length,
      stages: st.added + st.updated,
      shortages: sh.added + sh.updated,
      plan: pl.added + pl.updated,
      points: points.length,
      noRoutes: noRoutes.length,
      circuits: measure.circuits.length,
      circuitsKept: measure.kept,
      images: [...imageRefs].filter((r) => pkg.images?.[r] && !local.hasImage?.(r)).length,
      dropped: st.dropped + sh.dropped + pl.dropped + room.dropped + pointsDropped + measure.dropped + (pkg.entriesSkipped ?? 0),
    },
    listsChanged: { stages: st.added + st.updated > 0, shortages: sh.added + sh.updated > 0, plan: pl.added + pl.updated > 0 },
  };
}

/** „Lipowa 5.budowa” — nazwa pliku bez znaków, których nie znoszą systemy plików. */
export const sitePackageName = (site: string) => `${safeLine(site.replace(/[\\/:*?"<>|]+/g, " ")).slice(0, 60) || "budowa"}.budowa`;

/** Nazwa nowej budowy, gdy nazwa z pliku jest zajęta: „Lipowa 5 (od Marka)”. */
export const collisionName = (name: string, by: string | undefined) => safeLine(`${name} (od ${by ?? "pomocnika"})`).slice(0, SITE_NAME_MAX);
