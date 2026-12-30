import { cleanDimensions as cleanDimList } from "./dimensions";
import { cleanFittings, type Fitting } from "./fittings";
import { cleanAuthor } from "./companyPrefs";
import { cleanPipes, type Pipe } from "./pipes";
import { isImageRef } from "@/lib/imageStore";
import type { Attachment } from "@/lib/attachments";
import { cleanTest, type PressureTest } from "./pressureTest";
import { cleanGeo, type GeoPoint } from "./geo";
import { isTestSystem, SIGNER_MAX, type TestSystem } from "./testProtocol";
import { fnv1a } from "@/lib/fnv1a";
import { stable } from "./editMerge";
import { safeLine } from "@/lib/safeText";

/**
 * Wpis dziennika z budowy jako czyste dane: typ, limity i czyszczenie z dowolnego wejścia
 * (arkusz, kopia, drugi telefon, projekcja). Bez `yjs` i bez materiału (`content.ts`) —
 * moduł jest w paczce startowej razem z `yStudy.ts`, który go re-eksportuje (H0.2).
 */

/** Rodzaj wpisu w dzienniku z budowy. */
export type JournalKind = "ok" | "problem" | "note";
export const JOURNAL_KINDS: JournalKind[] = ["ok", "problem", "note"];

/** Materiał wpisu w chwili zamówienia: dopisany później zostaje na liście „Do zamówienia”. */
export interface OrderedMaterial { at: number; fittings: Fitting[]; pipes: Pipe[] }

/** Oznaczenie wpisu: które zamówienie go objęło i ile z niego; bez obu pól = niezamówiony. */
export type OrderMark = Pick<JournalEntry, "id" | "ordered" | "orderedMat">;

function cleanOrderedMat(v: unknown): OrderedMaterial | undefined {
  const m = v as Partial<OrderedMaterial> | null | undefined;
  return m && typeof m === "object" && timeInRange(m.at) ? { at: m.at, fittings: cleanFittings(m.fittings), pipes: cleanPipes(m.pipes) } : undefined;
}

export interface JournalEntry {
  id: string;
  /** Moment wpisu (ms). Można go cofnąć w arkuszu („wpis z wczoraj”). */
  at: number;
  /** Kiedy wpis faktycznie zapisano (ms) — nie zmienia się przy cofnięciu `at`; brak = wpis sprzed tego pola (zamówienie liczy wtedy od `at`). */
  added?: number;
  /** Zamówienie, które objęło materiał z wpisu (ms, `orderedAt` karty z tamtej chwili); brak = nieobjęty albo zamówiony starszą wersją (`order.ts`). */
  ordered?: number;
  /** Ile materiału z wpisu objęło to zamówienie; ważne tylko, gdy `at` = `ordered`. Brak = objęło cały wpis (zamówienia sprzed tego pola). */
  orderedMat?: OrderedMaterial;
  kind: JournalKind;
  /** Temat z materiału, którego dotyczy wpis; `null` = ogólny. */
  topic: string | null;
  text: string;
  /** Nazwa budowy w chwili wpisu (kopia z karty — starsze wersje aplikacji widzą tylko ją). */
  site: string;
  /** Karta budowy (`studySites`); brak = wpis sprzed kart, budowa z nazwy (`entrySiteId`). */
  siteId?: string;
  /** Punkty listy do nauki potwierdzone na budowie (id z `CHECKLIST`). */
  checked: string[];
  /** Podpisy zdjęć (klucz = ref ze `images`, tekst ≤ 80 znaków). Wypalane w pliku dopiero przy eksporcie (P-1). */
  captions?: Record<string, string>;
  /**
   * Rysunek na zdjęciu (H0.1): ref narysowanego zdjęcia z `images` → ref oryginału. Oryginał zostaje
   * w `imageStore` (nie jest odśmiecany), a „Cofnij rysunek” wstawia go z powrotem.
   */
  drawnFrom?: Record<string, string>;
  /** B3.3: wymiary na zdjęciach (miarka); klucz = ref zdjęcia, wartość = wymiary (od/do pkt i tekst). */
  dimensions?: Record<string, Array<{ from: [number, number]; to: [number, number]; text: string }>>;
  /** B3.4: poziomnica — kąt nachylenia rury w stopniach (może być ujemny). */
  level?: number;
  /** B3.5: kod skanowany (QR, EAN, Code128, itd). */
  barcode?: string;
  /** B3.6: streszczenie AI z tekstu wpisu (offline, Chrome Built-in Model). */
  summary?: string;
  /** Zdjęcia z budowy: klucze z `imageStore` (bajty poza stanem Nauki). */
  images: string[];
  /** Nagrania głosowe z budowy (załączniki audio; bajty w `imageStore`). Brak = bez nagrań. */
  recordings?: Attachment[];
  /** Problem rozwiązany — moment rozwiązania (ms); brak = otwarty. Tylko dla `problem`. */
  resolved?: number;
  /** Jak problem rozwiązano („wymieniona złączka”) — baza własnych rozwiązań. Tylko dla `problem`. */
  solution?: string;
  /** Usterka (P2.3): kto odpowiada za naprawę. Tylko dla `problem`. */
  owner?: string;
  /** Usterka (P2.3): termin naprawy (`YYYY-MM-DD`). Tylko dla `problem`. */
  due?: string;
  /** Usterka (P2.3): zdjęcia po naprawie (klucze z `imageStore`); `images` to zdjęcia przed. Tylko dla `problem`. */
  after?: string[];
  /** Usterka (PR2): w naprawie albo do sprawdzenia; brak = do naprawy. Tylko dla `problem`. */
  faultStage?: FaultStage;
  /** Od kiedy trwa `faultStage` (ms). */
  faultStageAt?: number;
  /** Protokół próby szczelności (`pressureTest.ts`); brak = wpis bez próby. */
  test?: PressureTest;
  /** Zużyte kształtki (`fittings.ts`); brak = bez kształtek. */
  fittings?: Fitting[];
  /** Zużyte rury w centymetrach (`pipes.ts`, H1.1); brak = bez rur. Starsza wersja pole pomija. */
  pipes?: Pipe[];
  /** Etap budowy (id z listy karty, `stages.ts`), który ten wpis zamknął — zdjęcia idą do protokołu przy etapie. */
  stage?: string;
  /** „Tu jestem”: gdzie zapisano wpis (`geo.ts`); tylko po stuknięciu, nie trafia do raportu. */
  geo?: GeoPoint;
  /** Punkt w pomieszczeniu (`points.ts`, id), którego dotyczy zdjęcie wpisu (H2.3); brak = bez punktu. */
  point?: string;
  /** Ściana sfotografowana przed zakryciem (E7, `wallPhotos.ts`): id pomieszczenia i ściana; oba albo żadne. */
  room?: string;
  wall?: string;
  /** H5.1: kto zapisał wpis (imię z urządzenia, `companyPrefs.ts`); brak = nie ustawiono. */
  by?: string;
  /** H1.3: materiał z wpisu przyszedł dostawą na budowę, nie z auta; brak = z auta (decyzja H-1). */
  supply?: "site";
  /** P2.2 Decyzja inwestora (tylko `note`): kto zdecydował. Obecność pola = wpis-decyzja. Starsza wersja zachowuje pole. */
  decidedBy?: string;
  /** P2.1 Roboty dodatkowe (tylko `note`): obecność = wpis-robota dodatkowa. */
  extraWork?: true;
  /** P2.1 Kwota robót dodatkowych [zł]; brak = „wg stawki” (rozliczenie bez kwoty). */
  workAmount?: number;
  /** Waluta kwoty robót dodatkowych; brak = złote. Zostaje przy wpisie, żeby zgoda klienta nie zmieniła znaczenia po zmianie waluty wyceny. */
  workCurrency?: "EUR";
  /** P2.1 Akceptacja klienta: moment (ms) i sposób — podpis na ekranie albo zgoda SMS. */
  workAccepted?: number;
  workAcceptVia?: "sign" | "sms";
  /** P2.1 Podpis klienta (klucz obrazka w `imageStore`). */
  workSignature?: string;
  /** D9: odcisk treści i kwoty, na które klient się zgodził (`workPrint`); brak = zgoda sprzed 2026-12-23. */
  workPrint?: string;
  /** P2.6 Pogoda z godziny wpisu (Open-Meteo, po współrzędnych budowy): temperatura [°C] i opad z tej godziny [mm]. */
  wTemp?: number;
  wRain?: number;
  /** P3.1 / P3.2 Protokół próby (tylko wpis z `test`): rodzaj instalacji, zdjęcie manometru (jedno z `images`), podpis. */
  testSystem?: TestSystem;
  testPhoto?: string;
  testSigner?: string;
  testSigned?: number;
  /** Podpis inwestora albo kierownika pod protokołem próby (klucz obrazka w `imageStore`). */
  testSignature?: string;
  /** P17: odcisk próby i daty, pod którymi jest podpis (`testPrint`); brak = podpis sprzed 2026-12-23. */
  testPrint?: string;
}

/**
 * Odcisk tego, na co klient się zgodził. Dwa telefony mogą zmienić wpis i zebrać podpis niezależnie od siebie, a scalenie
 * złożyłoby podpis z inną treścią. Niezgodny odcisk przy odczycie zdejmuje zgodę: trzeba zapytać klienta jeszcze raz.
 */
export const workPrint = (e: Pick<JournalEntry, "text" | "workAmount">): string => fnv1a(JSON.stringify([e.text.trim(), e.workAmount ?? 0]));
export const testPrint = (e: Pick<JournalEntry, "at" | "test">): string => fnv1a(JSON.stringify([e.at, stable(e.test)]));
export const isPrint = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}$/.test(v);

/** P2.2 / P2.1: limity pól decyzji i robót dodatkowych. */
export const DECIDED_BY_MAX = 60;
const WORK_AMOUNT_MAX = 1_000_000;

/**
 * Ile zdjęć mieści jeden wpis (decyzja 2026-10-15: 5 — seria „przed zakryciem”).
 * Starsza wersja aplikacji (limit 4) pokaże 4, a przy edycji wpisu piąte zgubi.
 */
export const JOURNAL_MAX_IMAGES = 5;
/**
 * Ile zdjęć i nagrań wpis czyta i trzyma: więcej niż wolno dodać, bo po scaleniu dwóch urządzeń bywa ich ponad limit,
 * a obcięte przy odczycie zniknęłyby z dokumentu przy następnym zapisie (D4 audytu 2026-12-23).
 */
const JOURNAL_KEEP_IMAGES = 20;
const JOURNAL_KEEP_RECORDINGS = 12;
/** Nagrania w jednym wpisie (U8: osobny załącznik, nie zdjęcie). */
export const JOURNAL_MAX_RECORDINGS = 3;
export const JOURNAL_MAX_TEXT = 2000;
/** Opis rozwiązania problemu — krótki, jedno-dwa zdania. */
export const JOURNAL_SOLUTION_MAX = 500;
/** Usterka (P2.3): najdłuższa nazwa odpowiedzialnego i liczba zdjęć po naprawie. */
export const FAULT_OWNER_MAX = 60;
export const FAULT_AFTER_MAX = 20;
export const FAULT_AFTER_KEEP = 40;
/** Stany usterki między zgłoszeniem a naprawą (PR2). */
export type FaultStage = "fixing" | "check";
const isFaultStage = (v: unknown): v is FaultStage => v === "fixing" || v === "check";
export const SITE_MAX = 120;

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Część wpisu wspólna dla zapisu, kopii i projekcji: tekst, odhaczenia (id, bez sprawdzania
 * materiału), zdjęcia, próba, kształtki, etap, lokalizacja. `empty` = nic w tym nie ma
 * (sprawdzane przed filtrem materiału — wpis z odhaczeniami, których punkt zniknął, zostaje).
 */
export function cleanEntryParts(e: { text?: unknown; checked?: unknown; images?: unknown; captions?: unknown; drawnFrom?: unknown; dimensions?: unknown; level?: unknown; barcode?: unknown; summary?: unknown; recordings?: unknown; test?: unknown; fittings?: unknown; pipes?: unknown; stage?: unknown; geo?: unknown }) {
  const text = typeof e.text === "string" ? e.text.slice(0, JOURNAL_MAX_TEXT) : "";
  const checked = Array.isArray(e.checked) ? e.checked.filter((id): id is string => typeof id === "string" && id.length <= 64).slice(0, 60) : [];
  const images = Array.isArray(e.images) ? e.images.filter((r): r is string => typeof r === "string" && isImageRef(r)).slice(0, JOURNAL_KEEP_IMAGES) : [];
  const captions = cleanCaptions(e.captions, images);
  const drawnFrom = cleanDrawnFrom(e.drawnFrom, images);
  const dimensions = cleanDimensions(e.dimensions, images);
  const level = typeof e.level === "number" && Number.isFinite(e.level) ? Math.round(e.level * 100) / 100 : undefined;
  const barcode = typeof e.barcode === "string" ? e.barcode.slice(0, 120) : undefined;
  const summary = typeof e.summary === "string" ? e.summary.slice(0, 500) : undefined;
  const recordings = cleanRecordings(e.recordings);
  const test = cleanTest(e.test);
  const fittings = cleanFittings(e.fittings);
  const pipes = cleanPipes(e.pipes);
  const stage = cleanEntryStage(e.stage);
  const geo = cleanGeo(e.geo);
  // Sam pomiar spadku (B3.4) albo odczytany kod/tag (B3.5, B3.11) to pełnoprawny wpis; samo streszczenie i wymiary — nie
  // (streszczenie opisuje tekst, wymiary wymagają zdjęcia, które samo liczy się wyżej).
  const empty = !text.trim() && checked.length === 0 && images.length === 0 && recordings.length === 0 && !test && fittings.length === 0 && pipes.length === 0 && !stage && level === undefined && !barcode;
  return { text, checked, images, captions, drawnFrom, dimensions, level, barcode, summary, recordings, test, fittings, pipes, stage, geo, empty };
}

/**
 * Nagrania wpisu z dowolnego wejścia (dokument, kopia, peer): tylko poprawne manifesty audio.
 * Hash to klucz w `imageStore`; rozmiar i typ muszą mieścić się w zapisanych wartościach.
 */
export function cleanRecordings(raw: unknown): Attachment[] {
  if (!Array.isArray(raw)) return [];
  const out: Attachment[] = [];
  for (const r of raw) {
    const a = r as Partial<Attachment> | null;
    if (!a || typeof a !== "object") continue;
    if (typeof a.hash !== "string" || !isImageRef(a.hash)) continue;
    if (typeof a.name !== "string" || !a.name) continue;
    if (typeof a.size !== "number" || !Number.isFinite(a.size) || a.size <= 0) continue;
    if (typeof a.type !== "string" || !a.type.startsWith("audio/")) continue;
    out.push({ hash: a.hash, name: a.name.slice(0, 120), size: a.size, type: a.type });
    if (out.length >= JOURNAL_KEEP_RECORDINGS) break;
  }
  return out;
}

/** Kształt wpisu (bez sprawdzania materiału); `null` = nie do uratowania. */
export function cleanEntry(raw: unknown): JournalEntry | null {
  const e = raw as Partial<JournalEntry> | null;
  if (!e || typeof e !== "object") return null;
  if (typeof e.id !== "string" || !e.id || e.id.length > 64) return null;
  if (!timeInRange(e.at)) return null;
  if (!JOURNAL_KINDS.includes(e.kind as JournalKind)) return null;
  const { text, checked, images, captions, drawnFrom, dimensions, level, barcode, summary, recordings, test, fittings, pipes, stage, geo, empty } = cleanEntryParts(e);
  if (empty) return null;
  const orderedMat = cleanOrderedMat(e.orderedMat);
  return {
    id: e.id, at: e.at, kind: e.kind as JournalKind,
    ...(typeof e.added === "number" && Number.isFinite(e.added) && e.added >= 0 ? { added: e.added } : {}),
    ...(timeInRange(e.ordered) ? { ordered: e.ordered } : {}),
    ...(orderedMat && orderedMat.at === e.ordered ? { orderedMat } : {}),
    topic: typeof e.topic === "string" && e.topic.length <= 64 ? e.topic : null,
    text,
    site: typeof e.site === "string" ? e.site.slice(0, SITE_MAX) : "",
    ...(typeof e.siteId === "string" && e.siteId && e.siteId.length <= 64 ? { siteId: e.siteId } : {}),
    checked,
    images,
    ...(Object.keys(captions).length ? { captions } : {}),
    ...(Object.keys(drawnFrom).length ? { drawnFrom } : {}),
    ...(Object.keys(dimensions).length ? { dimensions } : {}),
    ...(level !== undefined ? { level } : {}),
    ...(barcode ? { barcode } : {}),
    ...(summary ? { summary } : {}),
    ...(recordings.length ? { recordings } : {}),
    ...(e.kind === "problem" && timeInRange(e.resolved) ? { resolved: e.resolved } : {}),
    ...(e.kind === "problem" && typeof e.solution === "string" && e.solution.trim() ? { solution: e.solution.trim().slice(0, JOURNAL_SOLUTION_MAX) } : {}),
    ...(e.kind === "problem" && typeof e.owner === "string" && e.owner.trim() ? { owner: e.owner.trim().slice(0, FAULT_OWNER_MAX) } : {}),
    ...(e.kind === "problem" && typeof e.due === "string" && DAY_RE.test(e.due) ? { due: e.due } : {}),
    ...(e.kind === "problem" && Array.isArray(e.after) && e.after.length ? { after: e.after.filter((r): r is string => typeof r === "string" && isImageRef(r)).slice(0, FAULT_AFTER_KEEP) } : {}),
    ...(e.kind === "problem" && isFaultStage(e.faultStage) ? { faultStage: e.faultStage, ...(timeInRange(e.faultStageAt) ? { faultStageAt: e.faultStageAt } : {}) } : {}),
    ...(test ? { test } : {}),
    ...(fittings.length ? { fittings } : {}),
    ...(pipes.length ? { pipes } : {}),
    ...(stage ? { stage } : {}),
    ...(geo ? { geo } : {}),
    ...(typeof e.point === "string" && e.point && e.point.length <= 64 ? { point: e.point } : {}),
    ...cleanWall(e),
    ...(cleanAuthor(e.by) ? { by: cleanAuthor(e.by) } : {}),
    ...(e.supply === "site" ? { supply: "site" as const } : {}),
    ...cleanNoteMarks({ ...e, text }),
    ...cleanWeather(e),
    ...cleanTestMarks({ ...e, images, test: test ?? undefined }),
  };
}

/** P3.1 / P3.2: pola protokołu próby — tylko przy wpisie z próbą; zdjęcie manometru musi być jednym ze zdjęć wpisu. */
export function cleanTestMarks(e: Partial<JournalEntry>): Pick<JournalEntry, "testSystem" | "testPhoto" | "testSigner" | "testSigned" | "testSignature" | "testPrint"> {
  if (!e.test || typeof e.test !== "object") return {};
  const out: Pick<JournalEntry, "testSystem" | "testPhoto" | "testSigner" | "testSigned" | "testSignature" | "testPrint"> = {};
  if (isTestSystem(e.testSystem)) out.testSystem = e.testSystem;
  if (typeof e.testPhoto === "string" && Array.isArray(e.images) && e.images.includes(e.testPhoto)) out.testPhoto = e.testPhoto;
  if (isPrint(e.testPrint)) {
    if (typeof e.at !== "number" || e.testPrint !== testPrint({ at: e.at, test: e.test })) return out;
    out.testPrint = e.testPrint;
  }
  if (typeof e.testSigner === "string" && e.testSigner.trim()) out.testSigner = safeLine(e.testSigner).trim().slice(0, SIGNER_MAX);
  if (typeof e.testSignature === "string" && isImageRef(e.testSignature)) out.testSignature = e.testSignature;
  if ((out.testSigner || out.testSignature) && timeInRange(e.testSigned)) out.testSigned = e.testSigned;
  return out;
}

/** E7: pomieszczenie i ściana — oba albo żadne; ściana nieznana tej wersji zostaje, bo nowsza może ją znać. */
export function cleanWall(e: Partial<Pick<JournalEntry, "room" | "wall">>): Pick<JournalEntry, "room" | "wall"> {
  const ok = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
  return ok(e.room, 64) && ok(e.wall, 16) ? { room: e.room, wall: e.wall } : {};
}

/** P2.6: pogoda — obie wartości albo żadna; poza rozsądnym zakresem odpada. */
export function cleanWeather(e: Partial<JournalEntry>): Pick<JournalEntry, "wTemp" | "wRain"> {
  const ok = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
  if (!ok(e.wTemp, -60, 60) || !ok(e.wRain, 0, 500)) return {};
  return { wTemp: Math.round(e.wTemp * 10) / 10, wRain: Math.round(e.wRain * 10) / 10 };
}

/** P2.1 / P2.2: pola decyzji i robót dodatkowych — tylko przy notatce, śmieci odpadają. */
export function cleanNoteMarks(e: Partial<JournalEntry>): Pick<JournalEntry, "decidedBy" | "extraWork" | "workAmount" | "workCurrency" | "workAccepted" | "workAcceptVia" | "workSignature" | "workPrint"> {
  if (e.kind !== "note") return {};
  const out: Pick<JournalEntry, "decidedBy" | "extraWork" | "workAmount" | "workCurrency" | "workAccepted" | "workAcceptVia" | "workSignature" | "workPrint"> = {};
  if (typeof e.decidedBy === "string" && e.decidedBy.trim()) out.decidedBy = e.decidedBy.trim().slice(0, DECIDED_BY_MAX);
  if (e.extraWork === true) {
    out.extraWork = true;
    if (typeof e.workAmount === "number" && Number.isFinite(e.workAmount) && e.workAmount > 0 && e.workAmount <= WORK_AMOUNT_MAX) out.workAmount = Math.round(e.workAmount * 100) / 100;
    if (out.workAmount !== undefined && e.workCurrency === "EUR") out.workCurrency = "EUR";
    const agreed = !isPrint(e.workPrint) || e.workPrint === workPrint({ text: typeof e.text === "string" ? e.text : "", workAmount: out.workAmount });
    if (agreed && timeInRange(e.workAccepted) && (e.workAcceptVia === "sign" || e.workAcceptVia === "sms")) {
      if (isPrint(e.workPrint)) out.workPrint = e.workPrint;
      out.workAccepted = e.workAccepted;
      out.workAcceptVia = e.workAcceptVia;
      if (e.workAcceptVia === "sign" && typeof e.workSignature === "string" && isImageRef(e.workSignature)) out.workSignature = e.workSignature;
    }
  }
  return out;
}

/**
 * Znacznik czasu w rozsądnym zakresie (1970…3000). Nie jest to „nie z przyszłości” — telefon z przesuniętym zegarem nie
 * ma gubić wpisów — tylko odcięcie oczywistych śmieci (`9e15`, ujemne), które wygrywałyby każde sortowanie (W17).
 */
const TIME_MAX = Date.UTC(3000, 0, 1);
export const timeInRange = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v < TIME_MAX;

/** Id etapu przy wpisie; śmieci → brak. */
const cleanEntryStage = (v: unknown): string | undefined => (typeof v === "string" && v && v.length <= 40 ? v : undefined);

/** Pola wpisu, które są uporządkowanymi listami `Y.Array` (wersja 2 kopii). */
export const ORDERED_ENTRY_LISTS = new Set<string>(["images", "fittings", "recordings", "pipes", "after"]);
/**
 * Pola wpisu będące słownikami „klucz zdjęcia → wartość” (podpisy, oryginały rysunków, wymiary). Zapisane jako `Y.Map`
 * z osobnym wpisem na klucz: dwa telefony opisujące różne zdjęcia tego samego wpisu nie nadpisują się (W11).
 */
export const KEYED_ENTRY_MAPS = new Set<string>(["captions", "drawnFrom", "dimensions"]);
/**
 * Pola wpisu, które ta wersja zna. Przy zapisie kasujemy tylko te, których brak w `next`;
 * pola z nowszej wersji (nieznane tutaj) zostają, żeby stara edycja ich nie wycinała.
 */
export const JOURNAL_ENTRY_KEYS: ReadonlySet<string> = new Set([
  "id", "at", "added", "ordered", "orderedMat", "kind", "topic", "text", "site", "siteId", "checked", "images", "captions", "drawnFrom", "dimensions", "level", "barcode", "summary", "recordings",
  "resolved", "solution", "test", "fittings", "pipes", "stage", "geo", "owner", "due", "after", "faultStage", "faultStageAt", "point", "room", "wall", "by", "supply",
  "decidedBy", "extraWork", "workAmount", "workCurrency", "workAccepted", "workAcceptVia", "workSignature", "workPrint", "wTemp", "wRain",
  "testSystem", "testPhoto", "testSigner", "testSigned", "testSignature", "testPrint",
]);

/** Oryginały narysowanych zdjęć (H0.1): tylko dla zdjęć ze `images`, oryginał to poprawny, inny klucz. */
function cleanDrawnFrom(raw: unknown, images: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const ref of images) {
    const v = (raw as Record<string, unknown>)[ref];
    if (typeof v === "string" && v !== ref && isImageRef(v)) out[ref] = v;
  }
  return out;
}

/**
 * Podpisy zdjęć wpisu (P-1): tylko dla zdjęć, które są we wpisie, tekst przycięty do 80 znaków,
 * puste pomijane. Nieprawidłowe wpisy znikają po cichu, zdjęcie zostaje.
 */
export function cleanCaptions(raw: unknown, images: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const ref of images) {
    const v = (raw as Record<string, unknown>)[ref];
    if (typeof v !== "string") continue;
    const text = v.trim().replace(/\s+/g, " ").slice(0, 80);
    if (text) out[ref] = text;
  }
  return out;
}

/** B3.3: wymiary na zdjęciach (miarka); tylko dla zdjęć ze `images`. */
function cleanDimensions(raw: unknown, images: readonly string[]): Record<string, Array<{ from: [number, number]; to: [number, number]; text: string }>> {
  const out: Record<string, Array<{ from: [number, number]; to: [number, number]; text: string }>> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const ref of images) {
    const v = (raw as Record<string, unknown>)[ref];
    if (!Array.isArray(v)) continue;
    const dims = cleanDimList(v);
    if (dims.length) out[ref] = dims;
  }
  return out;
}

/**
 * Kolejność wpisów po czasie, przy remisie (ta sama chwila z dwóch telefonów) po id — bez tego kolejność zależała od
 * kolejności odbioru i różniła się między urządzeniami (Z-17.9). `entryOldestFirst` rosnąco, `entryNewestFirst` malejąco.
 */
export const entryOldestFirst = (a: { at: number; id: string }, b: { at: number; id: string }) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export const entryNewestFirst = (a: { at: number; id: string }, b: { at: number; id: string }) => b.at - a.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
