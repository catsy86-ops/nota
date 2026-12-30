import { entrySiteId, type SiteCard } from "./sites";
import { readingsLine, testVerdict } from "./pressureTest";
import { slopeLabel } from "./slope";
import { docDate, docDayKey, docDecimals, docName, docPeriod, docPhotoCount, docSlope, docT, docTestLine, type DocLang, type DocText } from "./docLang";
import { dayKeyOf, periodLabel } from "./report";
import { quotePrint, type Job } from "./jobs";
import { siteStages, type SiteStage } from "./stages";
import { entryOldestFirst, type JournalEntry } from "./journalEntry";
import { signatureCovers, type SiteSignature } from "./signature";
import { fnv1a } from "@/lib/fnv1a";
import { acceptanceChecklist } from "./stageTemplates";
import { pointPhotoPairs, pointsProgress, pointType, POINT_STEPS, sidesLabel, stepLabel, type PointShot, type Room, type WaterPoint } from "./points";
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
  /** Język dokumentu; dane niżej są już w tym języku. */
  lang: DocLang;
  /** Teksty wpisane ręcznie, które zostają po polsku w dokumencie obcojęzycznym; pusta przy polskim. */
  untranslated: string[];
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
  /** Na budowie zgłoszono jakikolwiek problem; bez tego „wszystkie rozwiązane” mówiłoby o czymś, czego nie było. */
  hadProblems: boolean;
  /** Zakres prac z wyceny zlecenia własnego: „Co zrobić” i robocizna, bez cen; `null` = budowa bez wyceny albo odbiór częściowy. */
  work: string[] | null;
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
export function signatureStale(journal: readonly JournalEntry[], site: Pick<SiteCard, "id" | "stages" | "signature" | "trade">, sitePoints?: SitePoints, job?: HandoverJob | null): boolean {
  const sig = site.signature;
  if (!sig) return false;
  if (job && !sig.scope && sig.quote && sig.quote !== quotePrint(job)) return true;
  if (sig.print) return sig.print !== handoverPrint(journal, site, sitePoints, sig.scope);
  const later = (t: number | undefined) => t !== undefined && t > sig.at;
  return (site.stages ?? []).some((s) => later(s.done))
    || (sitePoints?.points ?? []).some((p) => POINT_STEPS.some((s) => later(p.steps[s])))
    || journal.some((e) => entrySiteId(e) === site.id && (later(e.resolved)
      || (later(e.added ?? e.at) && (!!e.test || e.level !== undefined || e.kind === "problem" || e.images.length > 0))));
}

type HandoverJob = Pick<Job, "scope" | "margin" | "items" | "doc">;

const workOf = (job: HandoverJob, name: (s: string) => string): string[] => [
  ...(job.scope?.trim() ? job.scope.trim().split("\n").map((l) => l.trim()).filter(Boolean).map(name) : []),
  ...job.items.filter((i) => i.kind === "labor").map((i) => name(i.name)),
];

/** Zdanie pod „Uwagi”, gdy nic nie zostało do poprawienia. */
export const noRemarks = (h: Pick<Handover, "hadProblems" | "lang">): string =>
  docT(h.lang, h.hadProblems ? "Brak uwag — wszystkie zgłoszone problemy rozwiązane." : "Brak uwag.");

export const STALE_SIGNATURE = "treść zmieniono po podpisie";

export function buildHandover(
  journal: readonly JournalEntry[],
  site: Pick<SiteCard, "id" | "name" | "address" | "investor" | "stages" | "signature" | "trade">,
  now: number = Date.now(),
  /** Pomieszczenia i punkty budowy (`pointsStore.ts`); brak = protokół bez sekcji punktów. */
  sitePoints?: SitePoints,
  /** P3.4 Odbiór częściowy: id pomieszczeń; pusty albo brak = cała budowa. */
  scopeRooms?: readonly string[],
  /** Język dokumentu (krok 56a): fabryczne nazwy się tłumaczą, wpisane ręcznie trafiają do `untranslated`. */
  lang: DocLang = "pl",
  /** Zlecenie własne tej budowy: zakres prac z wyceny. */
  job?: HandoverJob | null,
): Handover {
  const left = new Set<string>();
  const name = (s: string) => docName(lang, s, left);
  const period = (from: number, to: number) => (lang === "pl" ? periodLabel(dayKeyOf(from), dayKeyOf(to)) : docPeriod(lang, from, to));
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
      return { stage: g.stage === null ? null : name(g.stage), photos: taken.map((x) => x.ref), dates: taken.map((x) => x.at) };
    })
    .filter((g) => g.photos.length > 0);
  // Podpisy zdjęć składa dopiero PDF, ale o nieprzetłumaczonych okno ma wiedzieć przed wysłaniem.
  if (lang !== "pl") {
    const shown = new Set([...printed].map((x) => x.ref));
    for (const e of photoEntries) for (const ref of e.images) if (shown.has(ref)) name(e.captions?.[ref] ?? "");
  }
  const first = entries[0]?.at;
  const last = entries[entries.length - 1]?.at;
  const trade = tradeOf(site);
  const work = job && !scoped ? workOf(job, name) : [];
  const out: Omit<Handover, "untranslated"> = {
    lang,
    site: site.name,
    trade,
    address: site.address,
    investor: site.investor,
    period: first !== undefined && last !== undefined ? period(first, last) : null,
    date: period(now, now),
    stages: site.stages ? site.stages.map((s) => ({ ...s, name: name(s.name) })) : null,
    tests: entries.filter((e) => e.test).map((e) => ({ at: e.at, line: docTestLine(lang, e.test!, e.testSystem), ok: testVerdict(e.test!, e.testSystem) === "szczelna", ...(readingsLine(e.test!) ? { readings: docDecimals(lang, readingsLine(e.test!)) } : {}) })),
    slopes: entries
      .filter((e) => e.level !== undefined)
      .map((e) => {
        const what = e.text.trim().split("\n")[0].slice(0, 80);
        return { at: e.at, line: `${docT(lang, "Spadek")} ${lang === "pl" ? slopeLabel(e.level!) : docSlope(lang, e.level!)}${what ? ` — ${name(what)}` : ""}` };
      }),
    remarks: entries
      .filter((e) => e.kind === "problem" && e.resolved === undefined)
      .map((e) => ({ at: e.at, text: name(e.text.trim().split("\n")[0]) || docT(lang, "bez opisu"), owner: e.owner, due: e.due, photosBefore: e.images.length, photosAfter: e.after?.length ?? 0 })),
    hadProblems: entries.some((e) => e.kind === "problem"),
    work: work.length > 0 ? work : null,
    photos: photoGroups.flatMap((g) => g.photos),
    photoGroups,
    morePhotos: all.length - printed.size,
    ...handoverPoints(entries, trade, scoped ?? sitePoints, lang, name),
    signature: signature ? { ...signature } : null,
    signatureStale: !!signature && signatureStale(journal, site, sitePoints, job),
    scope: scoped ? scoped.rooms.map((r) => name(r.name)) : null,
    checklist: acceptanceChecklist(stageList, entries, trade)?.map((c) => ({ ...c, item: name(c.item) })) ?? null,
  };
  return { ...out, untranslated: [...left] };
}

/** Sekcja punktów: pomieszczenia w kolejności karty, w nich punkty; zdjęcia liczone z wpisów z `point`. */
function handoverPoints(entries: readonly JournalEntry[], trade: TradeId, sp: { rooms: readonly Room[]; points: readonly WaterPoint[] } | undefined, lang: DocLang, name: (s: string) => string): Pick<Handover, "rooms" | "pointsDone"> {
  if (!sp || sp.points.length === 0) return { rooms: null, pointsDone: null };
  const photos = new Map<string, number>();
  for (const e of entries) if (e.point) photos.set(e.point, (photos.get(e.point) ?? 0) + e.images.length);
  const pairs = pointPhotoPairs(entries, sp.points, trade);
  const rooms = sp.rooms
    .filter((r) => sp.points.some((p) => p.room === r.id))
    .map((r) => ({
      name: name(r.name),
      points: sp.points.filter((p) => p.room === r.id).map((p) => ({
        label: name(pointType(p.type).label),
        sides: sidesLabel(p.sides).split(" ").map((s) => docName(lang, s)).join(" "),
        ...(p.height !== undefined ? { height: p.height } : {}),
        steps: POINT_STEPS.filter((s) => p.steps[s] !== undefined).map((s) => ({ label: name(stepLabel(s, p.type, trade)), at: p.steps[s]! })),
        photos: photos.get(p.id) ?? 0,
        ...(pairs.has(p.id) ? { pair: pairs.get(p.id)! } : {}),
      })),
    }));
  return { rooms, pointsDone: pointsProgress(sp.points) };
}

/** „Umywalka · Z C K · 58 cm — podejście 12.10.2026, próba 14.10.2026 · 2 zdj.” — linia punktu w tekście i PDF. */
export function handoverPointLine(p: HandoverPoint, lang: DocLang): string {
  const head = [p.label, p.sides, p.height !== undefined ? `${p.height} cm` : ""].filter(Boolean).join(" · ");
  const steps = p.steps.length ? p.steps.map((s) => `${s.label} ${docDate(lang, s.at)}`).join(", ") : docT(lang, "do zrobienia");
  return `${head} — ${steps}${p.photos ? ` · ${docPhotoCount(lang, p.photos)}` : ""}`;
}

/** „Jan Kowalski” albo „inwestor”, gdy imienia nie wpisano. */
export const signerLabel = (s: Pick<SiteSignature, "name">, lang: DocLang = "pl") => s.name || docT(lang, "inwestor");

/** „odpowiedzialny: Marek”, „termin: 30.10.2026”, „po naprawie: 1 zdj.” — dopiski uwagi w tekście, PDF i wydruku. */
export const remarkMeta = (r: HandoverRemark, lang: DocLang): string[] => [
  ...(r.owner ? [`${docT(lang, "odpowiedzialny")}: ${r.owner}`] : []),
  ...(r.due ? [`${docT(lang, "termin")}: ${docDayKey(lang, r.due)}`] : []),
  ...(r.photosAfter ? [`${docT(lang, "po naprawie")}: ${docPhotoCount(lang, r.photosAfter)}`] : []),
];

/** Tytuł protokołu z paczki branży: całość albo odbiór częściowy (P3.4); `paper` — wydruk i PDF, `text` — notatka i wiadomość. */
/** Sekcja prób szczelności: zawsze u hydraulika (jej brak też jest informacją), w innej branży tylko z próbami. */
export const showsPressureTests = (h: Pick<Handover, "trade" | "tests">): boolean => tradePack(h.trade).protocol === "pressure" || h.tests.length > 0;

export const handoverTitle = (h: Pick<Handover, "scope" | "trade" | "lang">, form: "paper" | "text"): string =>
  docName(h.lang, tradePack(h.trade).documents.handoverTitle[form][h.scope ? "partial" : "whole"]);

/** Protokół jako tekst (do notatki albo wiadomości) — ta sama treść co wydruk, bez zdjęć. */
export function handoverText(h: Handover): string {
  const w = (s: DocText) => docT(h.lang, s);
  const shortDate = (at: number) => docDate(h.lang, at);
  const lines = [`# ${handoverTitle(h, "text")} — ${h.site}`, ""];
  if (h.scope) lines.push(`${w("Zakres odbioru")}: ${h.scope.join(", ")}`);
  if (h.address) lines.push(`${w("Adres")}: ${h.address}`);
  if (h.investor) lines.push(`${w("Inwestor")}: ${h.investor}`);
  if (h.period) lines.push(`${w("Okres prac")}: ${h.period}`);
  lines.push(`${w("Data protokołu")}: ${h.date}`);
  if (h.work) lines.push("", `## ${w("Zakres prac z wyceny")}`, ...h.work.map((x) => `- ${x}`));
  if (h.stages && h.stages.length > 0) {
    lines.push("", `## ${w("Zakres prac (etapy)")}`);
    for (const s of h.stages) lines.push(s.done !== undefined ? `- [x] ${s.name} (${shortDate(s.done)})` : `- [ ] ${s.name}`);
  }
  if (h.rooms && h.pointsDone) {
    lines.push("", `## ${w("Punkty")} (${h.pointsDone.done}/${h.pointsDone.total} ${w("gotowe")})`);
    for (const r of h.rooms) {
      lines.push(`### ${r.name}`);
      for (const p of r.points) lines.push(`- ${handoverPointLine(p, h.lang)}`);
    }
  }
  if (h.checklist) {
    lines.push("", `## ${w("Lista kontrolna przed odbiorem")}`);
    for (const c of h.checklist) lines.push(`- [${c.done ? "x" : " "}] ${c.item}`);
  }
  if (showsPressureTests(h)) {
    lines.push("", `## ${w("Próby szczelności")}`);
    if (h.tests.length === 0) lines.push(w("Brak protokołów prób w dzienniku."));
    for (const t of h.tests) lines.push(`- ${shortDate(t.at)} ${t.line}`);
  }
  if (h.slopes.length > 0) {
    lines.push("", `## ${w("Spadki rur (pomiar orientacyjny z telefonu)")}`);
    for (const sl of h.slopes) lines.push(`- ${shortDate(sl.at)} ${sl.line}`);
  }
  lines.push("", `## ${w("Uwagi")}`);
  if (h.remarks.length === 0) lines.push(noRemarks(h));
  for (const r of h.remarks) {
    const meta = remarkMeta(r, h.lang);
    lines.push(`- ${shortDate(r.at)} ${r.text}${meta.length ? ` (${meta.join(", ")})` : ""}`);
  }
  if (h.photos.length > 0) {
    const byStage = h.photoGroups.filter((g) => g.stage).map((g) => `${g.stage}: ${g.photos.length}`);
    lines.push("", `${w("Dokumentacja zdjęciowa")}: ${h.lang === "pl" ? `${h.photos.length + h.morePhotos} zdjęć` : docPhotoCount(h.lang, h.photos.length + h.morePhotos)}${byStage.length ? ` (${byStage.join(", ")})` : ""}.`);
  }
  // Sam fakt podpisu — obraz podpisu nie wychodzi w tekście (dane osobowe, wiadomość idzie dalej).
  if (h.signature) lines.push("", `${w("Odbiór podpisał")}: ${signerLabel(h.signature, h.lang)}, ${shortDate(h.signature.at)}${h.signatureStale ? ` (${w(STALE_SIGNATURE)})` : ""}`);
  return lines.join("\n");
}
