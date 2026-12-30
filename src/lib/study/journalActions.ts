import { mergeEdit } from "./editMerge";
import { versionBeforeEdit } from "./entryVersions";
import { entrySiteId } from "./siteKey";
import { imageStore } from "@/lib/imageStore";
import { entryFileRefs } from "./journalRefs";
import type { FaultPatch } from "./faults";
import type { Fitting } from "./fittings";
import { currentAuthor } from "./companyPrefs";
import type { Pipe } from "./pipes";
import type { Attachment } from "@/lib/attachments";
import { TOPICS } from "./content";
import { yStudy } from "./data";
import { testVerdict, type PressureTest } from "./pressureTest";
import { type GeoPoint } from "./geo";
import { BOSS_NAME_MAX, normalizeGroupLink, normalizePhone } from "./boss";
import { resolveSite, siteKey } from "./sites";
import { defaultTrade } from "./tradePrefs";
import { cleanEntryParts, cleanNoteMarks, cleanTestMarks, cleanWall, cleanWeather, FAULT_AFTER_MAX, JOURNAL_MAX_IMAGES, testPrint, workPrint, type JournalEntry, type JournalKind } from "./journalEntry";
import type { TestSystem } from "./testProtocol";
import { getStudy, siteDirectoryOf, studyLists } from "./studyProjection";

/** Akcje dziennika z budowy (H0.2, z `store.ts`): wpisy, problemy i usterki, odbiorcy raportu, praktyka tematów. */

interface NewJournalEntry {
  kind: JournalKind;
  topic: string | null;
  text: string;
  checked?: string[];
  images?: string[];
  /** Podpisy zdjęć (ref → tekst); czyszczone przez `cleanEntryParts` (tylko zdjęcia ze `images`). */
  captions?: Record<string, string>;
  /** Oryginały narysowanych zdjęć (ref rysunku → ref oryginału, H0.1); czyszczone jak podpisy. */
  drawnFrom?: Record<string, string>;
  /** Nagrania głosowe (załączniki audio); brak = bez nagrań. Nagranie samo wystarcza, by wpis nie był pusty (jak zdjęcie). */
  recordings?: Attachment[];
  /** Moment wpisu („za wczoraj”); brak = teraz. Przyszłość przycina się do teraz. */
  at?: number | null;
  /** Protokół próby szczelności; `null`/brak = bez próby. */
  test?: PressureTest | null;
  /** Zużyte kształtki; puste/brak = bez kształtek. */
  fittings?: Fitting[];
  /** Zużyte rury (cm); puste/brak = bez rur. */
  pipes?: Pipe[];
  /** H1.3: „site” = dostawa na budowę; brak = z auta. Liczy się tylko przy kształtkach albo rurach. */
  supply?: "site" | "van";
  /** Etap budowy zamknięty tym wpisem (id z karty); `null`/brak = bez etapu. */
  stage?: string | null;
  /** „Tu jestem” — lokalizacja wpisu; `null`/brak = bez lokalizacji. Sama nie czyni wpisu niepustym. */
  geo?: GeoPoint | null;
  /** B3.4: kąt z poziomicy (stopnie); brak = bez pomiaru. */
  level?: number;
  /** B3.5/B3.11: kod ze skanera albo tagu NFC; brak = bez kodu. */
  barcode?: string;
  /** B3.6: streszczenie wpisu z AI na urządzeniu; brak = bez streszczenia. */
  summary?: string;
  /** B3.3: wymiary na zdjęciach (ref zdjęcia → lista); czyszczone jak podpisy (tylko zdjęcia ze `images`). */
  dimensions?: Record<string, Array<{ from: [number, number]; to: [number, number]; text: string }>>;
  /** Punkt w pomieszczeniu (H2.3) — zdjęcie punktu z karty budowy; brak = bez punktu. */
  point?: string;
  /** Ściana pomieszczenia sprzed zakrycia (E7); brak = bez ściany. */
  room?: string;
  wall?: string;
  /** Budowa wpisu (nazwa; H4.3 zdjęcia z dnia); przy nowym wpisie brak = bieżąca budowa. */
  site?: string;
}

/** Wejście z arkusza → pola wpisu przefiltrowane przez materiał; `null` = pusty wpis. */
function entryFields(input: NewJournalEntry, now: number) {
  const items = studyLists(getStudy().custom).checklist;
  // Odhaczenia tylko z istniejących punktów — pustość liczona po tym filtrze (w odróżnieniu od `sanitizeStudy`).
  const parts = cleanEntryParts({
    text: input.text.trim(),
    checked: (input.checked ?? []).filter((id) => items.some((c) => c.id === id)),
    images: input.images ?? [],
    captions: input.captions,
    drawnFrom: input.drawnFrom,
    dimensions: input.dimensions,
    level: input.level,
    barcode: input.barcode,
    summary: input.summary,
    recordings: input.recordings ?? [],
    test: input.test,
    fittings: input.fittings,
    pipes: input.pipes,
    stage: input.stage,
    geo: input.geo,
  });
  if (parts.empty) return null;
  const { text, checked, images, captions, drawnFrom, dimensions, level, barcode, summary, recordings, test, fittings, pipes, stage, geo } = parts;
  return {
    at: typeof input.at === "number" && Number.isFinite(input.at) ? Math.min(input.at, now) : now,
    kind: input.kind,
    topic: input.topic && TOPICS.some((t) => t.id === input.topic) ? input.topic : null,
    text,
    checked,
    images,
    ...(input.supply === "site" && (fittings.length || pipes.length) ? { supply: "site" as const } : {}),
    ...(Object.keys(captions).length ? { captions } : {}),
    ...(Object.keys(drawnFrom).length ? { drawnFrom } : {}),
    ...(Object.keys(dimensions).length ? { dimensions } : {}),
    ...(level !== undefined ? { level } : {}),
    ...(barcode ? { barcode } : {}),
    ...(summary ? { summary } : {}),
    ...(recordings.length ? { recordings } : {}),
    ...(test ? { test } : {}),
    ...(fittings.length ? { fittings } : {}),
    ...(pipes.length ? { pipes } : {}),
    ...(stage ? { stage } : {}),
    ...(geo ? { geo } : {}),
  };
}

/**
 * Dopisuje wpis z budowy. Problem przy temacie z kolumny „Umiem” cofa go do „W trakcie” —
 * teoria nie wytrzymała praktyki, więc wraca do powtórki (i na początek quizu).
 */
export function addJournalEntry(input: NewJournalEntry, now: number = Date.now()): JournalEntry | null {
  return addEntryWith(input, now, (e) => e);
}

/** Jak `addJournalEntry`, ale `finish` uzupełnia wpis przed zapisem — jeden zapis w dokumencie zamiast dwóch. */
function addEntryWith(input: NewJournalEntry, now: number, finish: (e: JournalEntry) => JournalEntry): JournalEntry | null {
  const fields = entryFields(input, now);
  if (!fields) return null;
  const s = getStudy();
  const { siteId, site, card } = resolveSite(siteDirectoryOf(s), input.site ?? s.site, now, defaultTrade());
  const point = typeof input.point === "string" && input.point && input.point.length <= 64 ? input.point : undefined;
  const by = currentAuthor();
  const entry = finish({ id: crypto.randomUUID(), ...fields, added: now, site, ...(siteId ? { siteId } : {}), ...(point ? { point } : {}), ...cleanWall(input), ...(by ? { by } : {}) });
  yStudy.addEntry(entry, card);
  return entry;
}

const entryById = (id: string): JournalEntry | undefined => getStudy().journal.find((e) => e.id === id);

interface JournalEdit extends NewJournalEntry {
  site: string;
  /** Problem rozwiązany: moment rozwiązania; `null` = otwarty. Inny rodzaj gubi rozwiązanie. */
  resolved: number | null;
  /** Wpis w chwili otwarcia edycji: pola, których nie zmieniono, zostają takie jak w dokumencie teraz (W4). */
  base?: JournalEntry;
}

/**
 * A2 planu Pracy 2026-12-23: podpis pod protokołem próby dotyczy wartości, które klient widział. Zmiana próby albo daty
 * wpisu zdejmuje podpis, osobę i moment podpisu; sam tekst i zdjęcia ich nie ruszają.
 */
function dropStaleTestSign(next: JournalEntry, prev: JournalEntry | undefined): JournalEntry {
  if (!prev || (!prev.testSignature && !prev.testSigner)) return next;
  if (testPrint(next) === testPrint(prev)) return next;
  const { testSigner: _n, testSigned: _t, testSignature: _g, testPrint: _p, ...rest } = next;
  return rest;
}

/** D9: zgoda klienta na robotę dodatkową dotyczy treści i kwoty, które widział. Ich zmiana cofa robotę do „czeka na zgodę”. */
function dropStaleWork(next: JournalEntry, prev: JournalEntry | undefined): JournalEntry {
  if (!prev?.workAccepted || workPrint(next) === workPrint(prev)) return next;
  const { workAccepted: _a, workAcceptVia: _v, workSignature: _s, workPrint: _p, ...rest } = next;
  return rest;
}

/** Przywraca wpis sprzed poprawki („Cofnij” po zapisie, który zdjął podpis próby albo zgodę klienta). */
export const revertJournalEntry = (before: JournalEntry) => yStudy.updateEntry(before);

/** Zapisuje zmiany wpisu z arkusza; `null` = pusty wpis (nic się nie zmienia). */
export function updateJournalEntry(id: string, input: JournalEdit, now: number = Date.now()): JournalEntry | null {
  const fields = entryFields(input, now);
  if (!fields) return null;
  const s = getStudy();
  const { siteId, site, card } = resolveSite(siteDirectoryOf(s), input.site, now, defaultTrade());
  // Opis rozwiązania i pola usterki (P2.3: odpowiedzialny, termin, zdjęcia po naprawie) nie są w formularzu
  // arkusza — zostają z zapisanego wpisu, dopóki to problem. Bez tego poprawka tekstu je kasowała.
  const prev = entryById(id);
  const sameSite = !!prev && entrySiteId(prev) === (siteId ?? siteKey(site));
  const kept = {
    // Punkt zdjęcia (H2.3) nie jest w formularzu arkusza — zostaje przy każdym rodzaju wpisu, dopóki wpis jest na tej samej budowie.
    point: sameSite ? prev.point : undefined,
    ...(sameSite ? cleanWall(prev) : {}),
    // Autor zostaje ten, kto wpis zapisał (H5.1) — poprawka nie zmienia autora.
    by: prev?.by,
    // Moment zapisu zostaje pierwotny (zamówienie liczy od niego, nie od daty wpisu).
    added: prev?.added,
    // Poprawka nie wraca zamówionego materiału na listę „Do zamówienia”; wraca tylko dopisany ponad zamówiony.
    ordered: prev?.ordered,
    orderedMat: prev?.orderedMat,
    ...(fields.kind === "problem" && prev ? { solution: prev.solution, owner: prev.owner, due: prev.due, after: prev.after, faultStage: prev.faultStage, faultStageAt: prev.faultStageAt } : {}),
    // P2.1 / P2.2: decyzja i roboty dodatkowe nie są w formularzu arkusza — zostają, dopóki wpis jest notatką.
    ...(prev ? cleanNoteMarks({ ...prev, kind: fields.kind }) : {}),
    // P3.1: protokół próby (instalacja, manometr, podpis) zostaje, dopóki wpis ma próbę i to zdjęcie.
    ...(prev && fields.test ? cleanTestMarks({ ...prev, test: fields.test, images: fields.images }) : {}),
    // P2.6: pogoda z godziny wpisu zostaje przy poprawce treści; zmiana daty ją zdejmuje (pobierze się na nowo).
    ...(prev && prev.at === fields.at ? cleanWeather(prev) : {}),
  };
  const entry: JournalEntry = {
    id, ...fields, site,
    ...(siteId ? { siteId } : {}),
    ...(fields.kind === "problem" && input.resolved !== null ? { resolved: input.resolved } : {}),
    ...Object.fromEntries(Object.entries(kept).filter(([, v]) => v !== undefined)),
  };
  const merged = dropStaleWork(dropStaleTestSign(mergeEdit(input.base, entry, prev), prev), prev);
  // P2.3: poprawka wpisu starszego niż 24 h zostawia poprzednią wersję (tym samym zapisem co poprawka).
  yStudy.updateEntry(merged, card, versionBeforeEdit(prev, merged, now));
  return merged;
}

/**
 * P2.2 Decyzja inwestora albo P2.1 roboty dodatkowe: notatka z oznaczeniem, zapisana bez arkusza wpisu (okno w karcie).
 * `site` — nazwa budowy; pusty tekst → `null`.
 */
export function addMarkedNote(
  input: { site: string; text: string; images?: string[] } & ({ decidedBy: string } | { extraWork: true; workAmount?: number; workCurrency?: "EUR" }),
  now: number = Date.now(),
): JournalEntry | null {
  const marks = "decidedBy" in input ? { decidedBy: input.decidedBy.trim() || "Inwestor" } : { extraWork: true as const, ...(input.workAmount ? { workAmount: input.workAmount, workCurrency: input.workCurrency } : {}) };
  return addEntryWith({ kind: "note", topic: null, text: input.text, images: input.images ?? [], site: input.site }, now,
    (e) => ({ ...e, ...cleanNoteMarks({ ...e, ...marks }) }));
}

/** Krok 1.7: wynik próby do wpisu zapisanego w jej trakcie; nieszczelna zmienia „Zrobione” na problem. `null` = nie ma wpisu albo ma już swoją próbę. */
export function attachEntryTest(id: string, test: PressureTest): JournalEntry | null {
  const prev = entryById(id);
  if (!prev || prev.test) return null;
  const next: JournalEntry = { ...prev, test, ...(prev.kind === "ok" && testVerdict(test) === "nieszczelna" ? { kind: "problem" } : {}) };
  yStudy.updateEntry(next);
  return next;
}

/** PR4: dopisuje zdjęcie do zapisanego wpisu (manometr z okna protokołu); `false` = nie ma wpisu albo jest już komplet zdjęć. */
export function addEntryImage(id: string, ref: string): boolean {
  const prev = entryById(id);
  if (!prev) return false;
  if (prev.images.includes(ref)) return true;
  if (prev.images.length >= JOURNAL_MAX_IMAGES) return false;
  yStudy.updateEntry({ ...prev, images: [...prev.images, ref] });
  return true;
}

/**
 * Zdjęcie po naprawie dopisane do świeżego wpisu — dwa szybkie zdjęcia albo zdjęcie z drugiego telefonu nie nadpisują
 * się (D5 audytu 2026-12-23). `false` = nie ma usterki albo jest już komplet zdjęć.
 */
export function addFaultAfter(id: string, ref: string): boolean {
  const prev = entryById(id);
  if (!prev || prev.kind !== "problem") return false;
  const after = prev.after ?? [];
  if (after.includes(ref)) return true;
  if (after.length >= FAULT_AFTER_MAX) return false;
  yStudy.setFault(id, { after: [...after, ref] });
  return true;
}

/** Wpis z podmienionymi kluczami zdjęć (stary → nowy) wszędzie, gdzie wskazują na zdjęcia wpisu; reszta pól bez zmian. */
function withSwappedImages(e: JournalEntry, map: ReadonlyMap<string, string>): JournalEntry {
  const to = (r: string) => map.get(r) ?? r;
  const rekey = <T,>(rec: Record<string, T>) => Object.fromEntries(Object.entries(rec).map(([r, v]) => [to(r), v]));
  return {
    ...e,
    images: e.images.map(to),
    ...(e.captions ? { captions: rekey(e.captions) } : {}),
    ...(e.dimensions ? { dimensions: rekey(e.dimensions) } : {}),
    // Klucz to zdjęcie z wpisu, wartość to oryginał sprzed rysunku — oryginału nie ruszamy, w paczce ZIP go nie ma.
    ...(e.drawnFrom ? { drawnFrom: rekey(e.drawnFrom) } : {}),
    ...(e.testPhoto ? { testPhoto: to(e.testPhoto) } : {}),
  };
}

/** Zmniejszenie zdjęć przy archiwizacji: na świeżym wpisie podmienia tylko klucze zdjęć (bez wersji poprawki). */
export function swapEntryImages(id: string, map: ReadonlyMap<string, string>): void {
  const prev = entryById(id);
  if (prev) yStudy.updateEntry(withSwappedImages(prev, map));
}

/**
 * P3.1 / P3.2 Protokół próby we wpisie z próbą: instalacja, zdjęcie manometru (`null` = bez), osoba podpisująca
 * i podpis (`null` usuwa; brak pola = bez zmiany). Nowy podpis albo osoba ustawiają moment podpisu.
 */
export function setTestProtocol(
  id: string,
  p: { system: TestSystem; photo: string | null; signer: string; signature?: string | null },
  now: number = Date.now(),
): JournalEntry | null {
  const prev = entryById(id);
  if (!prev?.test) return null;
  const { testSystem: _s, testPhoto: _p, testSigner: _n, testSigned: _t, testSignature: _g, testPrint: _pr, ...rest } = prev;
  // Inna instalacja to inny dokument: stary podpis pod nim nie zostaje.
  const kept = prev.testSystem === undefined || prev.testSystem === p.system ? prev.testSignature : undefined;
  const signature = p.signature === undefined ? kept : p.signature ?? undefined;
  const signer = p.signer.trim() || undefined;
  const changedSign = signature !== prev.testSignature || signer !== prev.testSigner;
  const next: JournalEntry = {
    ...rest,
    ...cleanTestMarks({
      ...rest, testSystem: p.system, testPhoto: p.photo ?? undefined, testSigner: signer, testSignature: signature,
      testSigned: changedSign ? now : prev.testSigned ?? now, testPrint: signature || signer ? testPrint(prev) : undefined,
    }),
  };
  yStudy.updateEntry(next);
  return next;
}

/**
 * P2.6 Pogoda z godziny wpisu (zapis automatyczny, bez wersji P2.3). `expect` — data i budowa, dla których ją policzono:
 * gdy wpis w międzyczasie się zmienił, nic nie zapisujemy. `null`, gdy wpisu nie ma, nie pasuje albo wartości są złe.
 */
export function setEntryWeather(id: string, w: { wTemp: number; wRain: number }, expect: { at: number; siteId: string }): JournalEntry | null {
  const prev = entryById(id);
  const weather = cleanWeather(w);
  if (!prev || weather.wTemp === undefined || prev.at !== expect.at || entrySiteId(prev) !== expect.siteId) return null;
  if (prev.wTemp === weather.wTemp && prev.wRain === weather.wRain) return prev;
  const next: JournalEntry = { ...prev, ...weather };
  yStudy.updateEntry(next);
  return next;
}

/** P2.1 Akceptacja robót dodatkowych przez klienta (podpis albo zgoda SMS); `null` cofa akceptację. */
export function setWorkAccepted(id: string, accept: { via: "sign" | "sms"; signature?: string; at?: number } | null): JournalEntry | null {
  const prev = entryById(id);
  if (!prev?.extraWork) return null;
  const { workAccepted: _a, workAcceptVia: _v, workSignature: _s, workPrint: _p, ...rest } = prev;
  const next: JournalEntry = accept
    ? { ...rest, ...cleanNoteMarks({ ...rest, workAccepted: accept.at ?? Date.now(), workAcceptVia: accept.via, workSignature: accept.signature, workPrint: workPrint(rest) }) }
    : rest;
  yStudy.updateEntry(next);
  return next;
}

/** Problem rozwiązany albo z powrotem otwarty — z listy, bez otwierania arkusza. */
export function setProblemResolved(id: string, resolved: boolean, now: number = Date.now()) {
  yStudy.setResolved(id, resolved ? now : null);
}

/**
 * „Otwórz ponownie”: naprawa nie wyszła, więc usterka wraca jako „do naprawy”, bez dawnego „do sprawdzenia”.
 * Zwraca wpis sprzed otwarcia (dla „Cofnij”, razem z datą naprawy); `null`, gdy nie jest rozwiązany.
 */
export function reopenProblem(id: string): JournalEntry | null {
  const prev = entryById(id);
  if (!prev || prev.kind !== "problem" || prev.resolved === undefined) return null;
  const { resolved: _r, faultStage: _s, faultStageAt: _a, ...rest } = prev;
  yStudy.updateEntry(rest);
  return prev;
}

/** Jak problem rozwiązano — baza własnych rozwiązań; pusty tekst usuwa opis. */
export function setProblemSolution(id: string, text: string) {
  yStudy.setSolution(id, text);
}

/** Usterka (P2.3, PR2): opis, odpowiedzialny, termin, zdjęcia po naprawie i stan; pusta wartość kasuje pole. */
export function setProblemFault(id: string, patch: FaultPatch) {
  yStudy.setFault(id, patch);
}

/** Problemy, które czekają na rozwiązanie. */
export const openProblems = (journal: readonly JournalEntry[]) =>
  journal.filter((e) => e.kind === "problem" && e.resolved === undefined).length;

/** Przywraca usunięty wpis (Cofnij) na właściwe miejsce w czasie. */
export function restoreJournalEntry(entry: JournalEntry) {
  yStudy.restoreEntry(entry);
}

/**
 * Usuwa wpis z pominięciem kosza: „Cofnij” po dodaniu wpisu. Usunięcie przez użytkownika idzie przez `trashJournalEntry`
 * (`journalTrash.ts`).
 */
export function removeJournalEntry(id: string): JournalEntry | null {
  const removed = yStudy.removeEntry(id);
  // Karencja sprzątania plików od chwili usunięcia, nie od zrobienia zdjęcia: „Cofnij” i kopia dzienna oddają wpis ze zdjęciami.
  if (removed) void imageStore.touch(entryFileRefs(removed));
  return removed;
}

/**
 * Zapisuje szefa (imię i numer WhatsApp). Pusty numer usuwa kontakt;
 * niepoprawny → `false`, nic się nie zmienia.
 */
export function saveBoss(name: string, phone: string): boolean {
  if (!phone.trim()) { yStudy.setBoss(null); return true; }
  const normalized = normalizePhone(phone);
  if (!normalized) return false;
  yStudy.setBoss({ name: name.trim().slice(0, BOSS_NAME_MAX), phone: normalized });
  return true;
}

/**
 * Zapisuje grupę WhatsApp na raporty. Pusta nazwa usuwa grupę; link opcjonalny,
 * ale wpisany musi być linkiem zaproszenia (`chat.whatsapp.com/…`) → inaczej `false`.
 */
export function saveGroup(name: string, link: string): boolean {
  if (!name.trim()) { yStudy.setGroup(null); return true; }
  const normalized = link.trim() ? normalizeGroupLink(link) : "";
  if (normalized === null) return false;
  yStudy.setGroup({ name: name.trim().slice(0, BOSS_NAME_MAX), link: normalized });
  return true;
}

export interface TopicPractice {
  ok: number;
  problem: number;
  /** Moment ostatniego wpisu o temacie. */
  last: number;
  /** Ostatni problem z tematem — otwarty ma pierwszeństwo przed nowszym rozwiązanym. */
  lastProblem?: JournalEntry;
  /** Rozwiązane problemy z opisem rozwiązania, od najnowszego — „Moje rozwiązania”. */
  solutions: JournalEntry[];
}

/** Ile razy temat pojawił się na budowie i ile razy sprawił problem. */
export function practiceByTopic(journal: readonly JournalEntry[]): Map<string, TopicPractice> {
  const out = new Map<string, TopicPractice>();
  for (const e of journal) {
    if (!e.topic) continue;
    const p = out.get(e.topic) ?? { ok: 0, problem: 0, last: 0, solutions: [] };
    if (e.kind === "ok") p.ok += 1;
    else if (e.kind === "problem") {
      p.problem += 1;
      const prev = p.lastProblem;
      const open = e.resolved === undefined;
      const prevOpen = prev?.resolved === undefined;
      if (!prev || (open && !prevOpen) || (open === prevOpen && e.at > prev.at)) p.lastProblem = e;
      if (!open && e.solution) p.solutions.push(e);
    }
    p.last = Math.max(p.last, e.at);
    out.set(e.topic, p);
  }
  for (const p of out.values()) p.solutions.sort((a, b) => (b.resolved ?? b.at) - (a.resolved ?? a.at));
  return out;
}
