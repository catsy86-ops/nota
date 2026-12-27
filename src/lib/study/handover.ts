import { entrySiteId, type SiteCard } from "./sites";
import { readingsLine, testLine, testVerdict } from "./pressureTest";
import { slopeLabel } from "./slope";
import { dayKeyOf, periodLabel } from "./report";
import { siteStages, type SiteStage } from "./stages";
import { entryOldestFirst, type JournalEntry } from "./journalEntry";
import { signatureCovers, type SiteSignature } from "./signature";
import { fnv1a } from "@/lib/fnv1a";
import { acceptanceChecklist } from "./stageTemplates";
import { pointPhotoPairs, pointsProgress, pointType, POINT_STEPS, sidesLabel, stepLabel, type PointShot, type Room, type WaterPoint } from "./points";
import { dateDmy } from "@/lib/dateFormat";
import { tradeOf, tradePack } from "./trades/registry";
import type { TradeId } from "./trades/types";

/**
 * Protokół odbioru dla inwestora — jedna kartka na koniec budowy: dane budowy, etapy z datami,
 * próby szczelności z wpisów, uwagi (otwarte problemy), zdjęcia i miejsca na podpisy.
 * Czysta funkcja; wydruk (PDF przez „Zapisz jako PDF”) w `HandoverPaper.tsx`.
 */

/** Ile zdjęć mieści się na wydruku; reszta jest w paczce ZIP budowy. */
export const HANDOVER_PHOTOS_MAX = 12;

export interface HandoverTest {
  at: number;
  line: string;
  ok: boolean;
  /** B3.1: odczyty ciśnienia w trakcie próby („0 min 6 bar → 30 min 6 bar”); brak = nie rejestrowano. */
  readings?: string;
}

export interface HandoverRemark {
  at: number;
  text: string;
  /** Odpowiedzialny za naprawę (P2.3), jeśli wpisano. */
  owner?: string;
  /** Termin naprawy (`YYYY-MM-DD`), jeśli wpisano. */
  due?: string;
  /** Zdjęcia przed (wpis) i po naprawie. */
  photosBefore: number;
  photosAfter: number;
}

/** Zdjęcia jednego etapu (wpisy przypięte do etapu) albo pozostałe (`stage: null`). */
export interface HandoverPhotoGroup {
  stage: string | null;
  photos: string[];
  /** Data wpisu każdego zdjęcia (ms, w kolejności `photos`): protokół podpisuje zdjęcie datą (P2.2). */
  dates: number[];
}

/** Punkt w protokole (H2.4): typ, strony, wysokość, zrobione kroki z datami i liczba zdjęć punktu. */
interface HandoverPoint {
  label: string;
  /** „Z C K”; pusty = bez stron. */
  sides: string;
  height?: number;
  /** Zrobione kroki od początku: „podejście”, „próba”, „biały montaż” z datą (ms). */
  steps: { label: string; at: number }[];
  photos: number;
  /** P2.5: zdjęcie sprzed zakrycia i po montażu (`pointPhotoPairs`); brak = punkt bez pary. */
  pair?: { before: PointShot; after: PointShot };
}

export interface HandoverRoom {
  name: string;
  points: HandoverPoint[];
}

/** B3.4: spadek rury zmierzony poziomicą w telefonie (orientacyjnie), z opisem wpisu. */
export interface HandoverSlope {
  at: number;
  /** „Spadek 2,1% (1,2°) — Pion w łazience”. */
  line: string;
}

export interface Handover {
  site: string;
  /** Branża budowy: tytuł protokołu i to, czy brak próby szczelności w ogóle coś znaczy. */
  trade: TradeId;
  address: string;
  investor: string;
  /** „1–14 października 2026”; `null` = budowa bez wpisów. */
  period: string | null;
  /** Data protokołu („16 października 2026”). */
  date: string;
  /** Etapy z karty; `null` = karta bez etapów. */
  stages: SiteStage[] | null;
  tests: HandoverTest[];
  /** Spadki rur z poziomicy telefonu (B3.4); puste = żadnego pomiaru. */
  slopes: HandoverSlope[];
  /** Otwarte problemy — uwagi do odbioru. */
  remarks: HandoverRemark[];
  /** Zdjęcia od najstarszego (przed zakryciem są zwykle pierwsze), do `HANDOVER_PHOTOS_MAX`. */
  photos: string[];
  /** Te same zdjęcia po etapach (kolejność listy etapów), na końcu pozostałe; bez przypiętych — jedna grupa `null`. */
  photoGroups: HandoverPhotoGroup[];
  /** Zdjęcia, które się nie zmieściły. */
  morePhotos: number;
  /** Punkty w pomieszczeniach (H2.4); `null` = budowa bez punktów. */
  rooms: HandoverRoom[] | null;
  /** Gotowe punkty (po białym montażu) z wszystkich; `null` bez punktów. */
  pointsDone: { done: number; total: number } | null;
  /** P2.4: podpis klienta z karty (klucz obrazu, imię, moment); `null` = puste pole na podpis, także gdy podpis dotyczy innego zakresu. */
  signature: SiteSignature | null;
  /** A3: protokół zmienił się po podpisie — mówi o tym wydruk, PDF i tekst. */
  signatureStale: boolean;
  /** P3.4 Odbiór częściowy: nazwy pomieszczeń w zakresie; `null` = cała budowa. */
  scope: string[] | null;
  /** P3.3 Lista kontrolna przed odbiorem (etap „Odbiór”); `null` = budowa bez etapu odbioru. */
  checklist: { item: string; done: boolean }[] | null;
}

type SitePoints = { rooms: readonly Room[]; points: readonly WaterPoint[] };

/** P3.4: pomieszczenia i punkty odbioru częściowego; `null` = cała budowa. */
const scopedPoints = (sp: SitePoints | undefined, scope: readonly string[] | undefined): SitePoints | null =>
  sp && scope && scope.length > 0
    ? { rooms: sp.rooms.filter((r) => scope.includes(r.id)), points: sp.points.filter((p) => scope.includes(p.room)) }
    : null;

/** Wpisy, których zdjęcia są na protokole: w odbiorze częściowym tylko z punktów i ścian wybranych pomieszczeń. */
function photoEntriesOf(entries: JournalEntry[], scoped: SitePoints | null): JournalEntry[] {
  if (!scoped) return entries;
  const ids = new Set(scoped.points.map((p) => p.id));
  const rooms = new Set(scoped.rooms.map((r) => r.id));
  return entries.filter((e) => (e.point !== undefined && ids.has(e.point)) || (e.room !== undefined && rooms.has(e.room)));
}

/**
 * Odcisk treści protokołu (A3 planu Pracy 2026-12-23), całej budowy albo zakresu odbioru częściowego: etapy, próby, spadki, uwagi, lista kontrolna, liczba
 * zdjęć i punkty. Liczony z danych, nie z gotowych napisów — zmiana sformułowania w nowej wersji aplikacji nie może
 * udawać zmiany po podpisie. Zdjęcia tylko liczbą, bo archiwizacja podmienia ich klucze na miniatury.
 */
export function handoverPrint(journal: readonly JournalEntry[], site: Pick<SiteCard, "id" | "stages" | "trade">, sitePoints?: SitePoints, scope?: readonly string[]): string {
  const entries = journal.filter((e) => entrySiteId(e) === site.id).sort(entryOldestFirst);
  const scoped = scopedPoints(sitePoints, scope);
  const shown = scoped ?? sitePoints;
  return fnv1a(JSON.stringify([
    site.stages?.map((s) => [s.name, s.done ?? 0]) ?? [],
    entries.filter((e) => e.test).map((e) => [e.at, e.test!.medium, e.test!.bar, e.test!.minutes, e.test!.drop, e.test!.noResult ? null : e.test!.ok]),
    entries.filter((e) => e.level !== undefined).map((e) => [e.at, e.level]),
    entries.filter((e) => e.kind === "problem" && e.resolved === undefined).map((e) => [e.at, e.text.trim()]),
    acceptanceChecklist(siteStages(site), entries, tradeOf(site))?.filter((c) => c.done).length ?? 0,
    photoEntriesOf(entries, scoped).reduce((n, e) => n + e.images.length, 0),
    (shown?.points ?? []).map((p) => [p.id, p.room, p.type, p.height ?? 0, ...POINT_STEPS.map((s) => p.steps[s] ?? 0)]),
    (shown?.rooms ?? []).map((r) => [r.id, r.name]),
  ]));
}

/** Czy treść protokołu zmieniła się po podpisie. Podpis bez odcisku (starszy) — po datach: coś zapisano później. */
export function signatureStale(journal: readonly JournalEntry[], site: Pick<SiteCard, "id" | "stages" | "signature" | "trade">, sitePoints?: SitePoints): boolean {
  const sig = site.signature;
  if (!sig) return false;
  if (sig.print) return sig.print !== handoverPrint(journal, site, sitePoints, sig.scope);
  const later = (t: number | undefined) => t !== undefined && t > sig.at;
  return (site.stages ?? []).some((s) => later(s.done))
    || (sitePoints?.points ?? []).some((p) => POINT_STEPS.some((s) => later(p.steps[s])))
    || journal.some((e) => entrySiteId(e) === site.id && (later(e.resolved)
      || (later(e.added ?? e.at) && (!!e.test || e.level !== undefined || e.kind === "problem" || e.images.length > 0))));
}

export const STALE_SIGNATURE = "treść zmieniono po podpisie";

export function buildHandover(
  journal: readonly JournalEntry[],
  site: Pick<SiteCard, "id" | "name" | "address" | "investor" | "stages" | "signature" | "trade">,
  now: number = Date.now(),
  /** Pomieszczenia i punkty budowy (`pointsStore.ts`); brak = protokół bez sekcji punktów. */
  sitePoints?: SitePoints,
  /** P3.4 Odbiór częściowy: id pomieszczeń; pusty albo brak = cała budowa. */
  scopeRooms?: readonly string[],
): Handover {
  const entries = journal.filter((e) => entrySiteId(e) === site.id).sort(entryOldestFirst);
  // P3.4: w odbiorze częściowym punkty i zdjęcia tylko z wybranych pomieszczeń; próby, spadki i uwagi zostają z całej budowy.
  const scoped = scopedPoints(sitePoints, scopeRooms);
  const photoEntries = photoEntriesOf(entries, scoped);
  const signature = site.signature && signatureCovers(site.signature, scopeRooms) ? site.signature : null;
  // Najpierw zdjęcia przypięte do etapów (w kolejności etapów), potem reszta — limit wydruku tnie od końca.
  // Karta bez własnej listy ma domyślne etapy — wpis mógł zostać przypięty do jednego z nich.
  const stageList = siteStages(site);
  // Każde zdjęcie niesie czas swojego wpisu (wpisy są posortowane), żeby protokół mógł podpisać je datą.
  const shots = (list: readonly JournalEntry[]) => list.flatMap((e) => e.images.map((ref) => ({ ref, at: e.at, wall: e.wall !== undefined })));
  const groups: { stage: string | null; shots: ReturnType<typeof shots> }[] = stageList
    .map((s) => ({ stage: s.name, shots: shots(photoEntries.filter((e) => e.stage === s.id)) }))
    .filter((g) => g.shots.length > 0);
  const known = new Set(stageList.map((s) => s.id));
  const rest = shots(photoEntries.filter((e) => !e.stage || !known.has(e.stage)));
  if (rest.length > 0) groups.push({ stage: null, shots: rest });
  const all = groups.flatMap((g) => g.shots);
  // Zdjęcia ścian biorą tylko wolne miejsca: mają osobny PDF tras, a kilka pomieszczeń wypchnęłoby gotową robotę.
  const printed = new Set([...all.filter((x) => !x.wall), ...all.filter((x) => x.wall)].slice(0, HANDOVER_PHOTOS_MAX));
  const photoGroups: HandoverPhotoGroup[] = groups
    .map((g) => {
      const taken = g.shots.filter((x) => printed.has(x));
      return { stage: g.stage, photos: taken.map((x) => x.ref), dates: taken.map((x) => x.at) };
    })
    .filter((g) => g.photos.length > 0);
  const first = entries[0]?.at;
  const last = entries[entries.length - 1]?.at;
  const trade = tradeOf(site);
  return {
    site: site.name,
    trade,
    address: site.address,
    investor: site.investor,
    period: first !== undefined && last !== undefined ? periodLabel(dayKeyOf(first), dayKeyOf(last)) : null,
    date: periodLabel(dayKeyOf(now), dayKeyOf(now)),
    stages: site.stages ? site.stages.map((s) => ({ ...s })) : null,
    tests: entries.filter((e) => e.test).map((e) => ({ at: e.at, line: testLine(e.test!, e.testSystem), ok: testVerdict(e.test!, e.testSystem) === "szczelna", ...(readingsLine(e.test!) ? { readings: readingsLine(e.test!) } : {}) })),
    slopes: entries
      .filter((e) => e.level !== undefined)
      .map((e) => {
        const what = e.text.trim().split("\n")[0].slice(0, 80);
        return { at: e.at, line: `Spadek ${slopeLabel(e.level!)}${what ? ` — ${what}` : ""}` };
      }),
    remarks: entries
      .filter((e) => e.kind === "problem" && e.resolved === undefined)
      .map((e) => ({ at: e.at, text: e.text.trim().split("\n")[0] || "bez opisu", owner: e.owner, due: e.due, photosBefore: e.images.length, photosAfter: e.after?.length ?? 0 })),
    photos: photoGroups.flatMap((g) => g.photos),
    photoGroups,
    morePhotos: all.length - printed.size,
    ...handoverPoints(entries, trade, scoped ?? sitePoints),
    signature: signature ? { ...signature } : null,
    signatureStale: !!signature && signatureStale(journal, site, sitePoints),
    scope: scoped ? scoped.rooms.map((r) => r.name) : null,
    checklist: acceptanceChecklist(stageList, entries, trade),
  };
}

/** Sekcja punktów: pomieszczenia w kolejności karty, w nich punkty; zdjęcia liczone z wpisów z `point`. */
function handoverPoints(entries: readonly JournalEntry[], trade: TradeId, sp?: { rooms: readonly Room[]; points: readonly WaterPoint[] }): Pick<Handover, "rooms" | "pointsDone"> {
  if (!sp || sp.points.length === 0) return { rooms: null, pointsDone: null };
  const photos = new Map<string, number>();
  for (const e of entries) if (e.point) photos.set(e.point, (photos.get(e.point) ?? 0) + e.images.length);
  const pairs = pointPhotoPairs(entries, sp.points, trade);
  const rooms = sp.rooms
    .map((r) => ({
      name: r.name,
      points: sp.points.filter((p) => p.room === r.id).map((p) => ({
        label: pointType(p.type).label,
        sides: sidesLabel(p.sides),
        ...(p.height !== undefined ? { height: p.height } : {}),
        steps: POINT_STEPS.filter((s) => p.steps[s] !== undefined).map((s) => ({ label: stepLabel(s, p.type, trade), at: p.steps[s]! })),
        photos: photos.get(p.id) ?? 0,
        ...(pairs.has(p.id) ? { pair: pairs.get(p.id)! } : {}),
      })),
    }))
    .filter((r) => r.points.length > 0);
  return { rooms, pointsDone: pointsProgress(sp.points) };
}

/** „Umywalka · Z C K · 58 cm — podejście 12.10.2026, próba 14.10.2026 · 2 zdj.” — linia punktu w tekście i PDF. */
export function handoverPointLine(p: HandoverPoint, date: (at: number) => string): string {
  const head = [p.label, p.sides, p.height !== undefined ? `${p.height} cm` : ""].filter(Boolean).join(" · ");
  const steps = p.steps.length ? p.steps.map((s) => `${s.label} ${date(s.at)}`).join(", ") : "do zrobienia";
  return `${head} — ${steps}${p.photos ? ` · ${p.photos} zdj.` : ""}`;
}

/** „Jan Kowalski” albo „inwestor”, gdy imienia nie wpisano. */
export const signerLabel = (s: Pick<SiteSignature, "name">) => s.name || "inwestor";

const shortDate = dateDmy;

/** Tytuł protokołu z paczki branży: całość albo odbiór częściowy (P3.4); `paper` — wydruk i PDF, `text` — notatka i wiadomość. */
/** Sekcja prób szczelności: zawsze u hydraulika (jej brak też jest informacją), w innej branży tylko z próbami. */
export const showsPressureTests = (h: Pick<Handover, "trade" | "tests">): boolean => tradePack(h.trade).protocol === "pressure" || h.tests.length > 0;

export const handoverTitle = (h: Pick<Handover, "scope" | "trade">, form: "paper" | "text"): string =>
  tradePack(h.trade).documents.handoverTitle[form][h.scope ? "partial" : "whole"];

/** Protokół jako tekst (do notatki albo wiadomości) — ta sama treść co wydruk, bez zdjęć. */
export function handoverText(h: Handover): string {
  const lines = [`# ${handoverTitle(h, "text")} — ${h.site}`, ""];
  if (h.scope) lines.push(`Zakres odbioru: ${h.scope.join(", ")}`);
  if (h.address) lines.push(`Adres: ${h.address}`);
  if (h.investor) lines.push(`Inwestor: ${h.investor}`);
  if (h.period) lines.push(`Okres prac: ${h.period}`);
  lines.push(`Data protokołu: ${h.date}`);
  if (h.stages && h.stages.length > 0) {
    lines.push("", "## Zakres prac (etapy)");
    for (const s of h.stages) lines.push(s.done !== undefined ? `- [x] ${s.name} (${shortDate(s.done)})` : `- [ ] ${s.name}`);
  }
  if (h.rooms && h.pointsDone) {
    lines.push("", `## Punkty (${h.pointsDone.done}/${h.pointsDone.total} gotowe)`);
    for (const r of h.rooms) {
      lines.push(`### ${r.name}`);
      for (const p of r.points) lines.push(`- ${handoverPointLine(p, shortDate)}`);
    }
  }
  if (h.checklist) {
    lines.push("", "## Lista kontrolna przed odbiorem");
    for (const c of h.checklist) lines.push(`- [${c.done ? "x" : " "}] ${c.item}`);
  }
  if (showsPressureTests(h)) {
    lines.push("", "## Próby szczelności");
    if (h.tests.length === 0) lines.push("Brak protokołów prób w dzienniku.");
    for (const t of h.tests) lines.push(`- ${shortDate(t.at)} ${t.line}`);
  }
  if (h.slopes.length > 0) {
    lines.push("", "## Spadki rur (pomiar orientacyjny z telefonu)");
    for (const sl of h.slopes) lines.push(`- ${shortDate(sl.at)} ${sl.line}`);
  }
  lines.push("", "## Uwagi");
  if (h.remarks.length === 0) lines.push("Brak uwag — wszystkie zgłoszone problemy rozwiązane.");
  for (const r of h.remarks) {
    const meta = [r.owner ? `odpowiedzialny: ${r.owner}` : null, r.due ? `termin: ${r.due.split("-").reverse().join(".")}` : null, r.photosAfter ? `po naprawie: ${r.photosAfter} zdj.` : null].filter(Boolean);
    lines.push(`- ${shortDate(r.at)} ${r.text}${meta.length ? ` (${meta.join(", ")})` : ""}`);
  }
  if (h.photos.length > 0) {
    const byStage = h.photoGroups.filter((g) => g.stage).map((g) => `${g.stage}: ${g.photos.length}`);
    lines.push("", `Dokumentacja zdjęciowa: ${h.photos.length + h.morePhotos} zdjęć${byStage.length ? ` (${byStage.join(", ")})` : ""}.`);
  }
  // Sam fakt podpisu — obraz podpisu nie wychodzi w tekście (dane osobowe, wiadomość idzie dalej).
  if (h.signature) lines.push("", `Odbiór podpisał: ${signerLabel(h.signature)}, ${shortDate(h.signature.at)}${h.signatureStale ? ` (${STALE_SIGNATURE})` : ""}`);
  return lines.join("\n");
}
