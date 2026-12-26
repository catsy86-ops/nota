import { useSyncExternalStore } from "react";
import { createPersistedStore } from "@/lib/persistedStore";
import { type Fitting } from "./fittings";
import type { Pipe } from "./pipes";
import { TEST_TOPICS, type PressureTest } from "./pressureTest";
import { JOURNAL_DRAFT_KEY } from "./keys";
import { siteKey } from "./siteKey";
import { type GeoPoint } from "./geo";
import { cleanEntryParts, JOURNAL_KINDS, SITE_MAX, type JournalKind } from "./journalEntry";
import type { Attachment } from "@/lib/attachments";

/**
 * Niezapisany wpis do dziennika. Trzymany poza komponentem: przejście na Quiz, „Wpis z budowy”
 * z karty tematu albo odświeżenie strony nie gubi tekstu ani zdjęć zrobionych na budowie.
 */
export interface JournalDraft {
  topic: string;
  kind: JournalKind;
  text: string;
  checked: string[];
  images: string[];
  /** Podpisy zdjęć (ref → tekst); starszy szkic dostaje `{}` (`sanitizeDraft`). */
  captions: Record<string, string>;
  /** Oryginały narysowanych zdjęć (ref rysunku → ref oryginału, H0.1); brak = bez rysunków. */
  drawnFrom?: Record<string, string>;
  /** B3.4: poziomnica — kąt nachylenia w stopniach; brak = bez pomiaru. */
  level?: number;
  /** B3.5: kod skanowany (QR, EAN, Code128, itd); brak = bez kodu. */
  barcode?: string;
  /** B3.6: streszczenie AI tekstu (offline); brak = bez streszczenia. */
  summary?: string;
  /** B3.9: punkt z karty budowy, którego dotyczy wpis (wybrany w aparacie); brak = bez punktu. */
  point?: string;
  /** B3.3: wymiary na zdjęciach (ref → lista); brak = bez wymiarów. */
  dimensions?: Record<string, Array<{ from: [number, number]; to: [number, number]; text: string }>>;
  /** Nagrania głosowe (załączniki audio); starszy szkic dostaje pustą listę (`sanitizeDraft`). */
  recordings: Attachment[];
  /** Protokół próby szczelności; `null` = bez próby. */
  test: PressureTest | null;
  /** Zużyte kształtki. */
  fittings: Fitting[];
  /** Zużyte rury (cm, H1.1); brak w starszym szkicu = bez rur. */
  pipes?: Pipe[];
  /** Moment wpisu ustawiony ręcznie („za wczoraj”); `null` = chwila zapisu. */
  at: number | null;
  /** Etap budowy odhaczony z tego wpisu (id z karty); `null` = bez etapu. Brak w starszym szkicu = `null`. */
  stage?: string | null;
  /** „Tu jestem” — lokalizacja wpisu; `null` = bez lokalizacji. Brak w starszym szkicu = `null`. */
  geo?: GeoPoint | null;
  /** Budowa, na której zaczęto wpis (nazwa i id z karty); brak albo pusta = bieżąca budowa. Liczy się tylko przy szkicu z treścią. */
  site?: string;
  siteId?: string;
}

export const EMPTY_DRAFT: JournalDraft = { topic: "", kind: "ok", text: "", checked: [], images: [], captions: {}, recordings: [], test: null, fittings: [], at: null, stage: null, geo: null, level: undefined, barcode: undefined, summary: undefined };

export function sanitizeDraft(defaults: JournalDraft, stored: unknown): JournalDraft {
  if (!stored || typeof stored !== "object") return defaults;
  const s = stored as Partial<JournalDraft>;
  // Pola wpisu czyści ta sama funkcja co w dzienniku i w kopii (`cleanEntryParts`); szkic nie odrzuca pustego wpisu.
  const parts = cleanEntryParts(s);
  return {
    topic: typeof s.topic === "string" ? s.topic.slice(0, 64) : "",
    kind: JOURNAL_KINDS.includes(s.kind as JournalKind) ? (s.kind as JournalKind) : "ok",
    text: parts.text,
    checked: parts.checked,
    images: parts.images,
    captions: parts.captions,
    ...(Object.keys(parts.drawnFrom).length ? { drawnFrom: parts.drawnFrom } : {}),
    ...(Object.keys(parts.dimensions).length ? { dimensions: parts.dimensions } : {}),
    ...(typeof s.point === "string" && s.point && s.point.length <= 64 ? { point: s.point } : {}),
    ...(parts.level !== undefined ? { level: parts.level } : {}),
    ...(parts.barcode ? { barcode: parts.barcode } : {}),
    ...(parts.summary ? { summary: parts.summary } : {}),
    recordings: parts.recordings,
    test: parts.test,
    fittings: parts.fittings,
    ...(parts.pipes.length ? { pipes: parts.pipes } : {}),
    at: typeof s.at === "number" && Number.isFinite(s.at) ? s.at : null,
    stage: parts.stage ?? null,
    geo: parts.geo ?? null,
    ...(typeof s.site === "string" && s.site ? { site: s.site.slice(0, SITE_MAX) } : {}),
    ...(typeof s.siteId === "string" && s.siteId ? { siteId: s.siteId.slice(0, 200) } : {}),
  };
}

const store = createPersistedStore<JournalDraft>(JOURNAL_DRAFT_KEY, EMPTY_DRAFT, { merge: sanitizeDraft });

export const useJournalDraft = () => store.use();
export const getJournalDraft = () => store.get();

/** Szkic ma treść (tekst, zdjęcia, nagrania, odhaczenia, próba albo kształtki) — „Dokończ wpis” zamiast „Wpis”. */
export function draftHasContent(d: JournalDraft): boolean {
  return !!d.text.trim() || d.images.length > 0 || d.recordings.length > 0 || d.checked.length > 0 || d.test !== null || d.fittings.length > 0 || (d.pipes?.length ?? 0) > 0 || d.level !== undefined || !!d.barcode;
}

/** Samo „czy jest szkic” — pisanie w arkuszu nie przerysowuje dziennika, bo wartość zmienia się tylko na granicy pusty/niepusty. */
export const useHasJournalDraft = () => useSyncExternalStore(store.subscribe, () => draftHasContent(store.get()));

/**
 * Pola przypinające budowę do szkicu przy pierwszej treści. Bez nich niedokończony wpis przechodził na inną budowę razem
 * z przełączeniem budowy albo branży. Szkic, który ma już treść i budowę, zostaje przy swojej.
 */
export function draftSitePin(site: string, siteId?: string): Partial<JournalDraft> {
  const d = store.get();
  if (draftHasContent(d) && d.site) return {};
  // Pusty szkic przechodzi na inną budowę bez etapu, punktu, miejsca i daty: to dane tamtej budowy, a id etapów są wspólne.
  const moved = !!d.site && (d.siteId && siteId ? d.siteId !== siteId : siteKey(d.site) !== siteKey(site));
  return { site, siteId, ...(moved ? { stage: null, point: undefined, geo: null, at: null } : {}) };
}

/** Otwarcie arkusza na innej budowie: pusty szkic zostawia dane poprzedniej od razu, a nie dopiero przy pierwszej literze. */
export function moveEmptyDraft(site: string, siteId?: string): void {
  const pin = draftSitePin(site, siteId);
  if ("stage" in pin) patchJournalDraft(pin);
}

/** Szkic z treścią jest z innej budowy: rozpoczęcie wpisu na `site` (głosem, z przypomnienia) nie może do niego dopisywać. */
export function draftElsewhere(site: string): boolean {
  const d = store.get();
  return draftHasContent(d) && !!d.site && siteKey(d.site) !== siteKey(site);
}

/** Budowa szkicu: przypięta (po id, więc także po zmianie nazwy), a bez treści albo bez przypięcia — bieżąca. */
export function draftSiteName(d: JournalDraft, current: string, dir: readonly { id: string; name: string }[]): string {
  if (!d.site || !draftHasContent(d)) return current;
  return dir.find((s) => s.id === d.siteId)?.name ?? d.site;
}

export function patchJournalDraft(patch: Partial<JournalDraft>) {
  store.set({ ...store.get(), ...patch });
}

/** Inny temat = inna lista kontrolna, więc zaznaczone punkty się zerują; tekst i zdjęcia zostają. */
export function setJournalDraftTopic(topic: string) {
  if (topic === store.get().topic) return;
  patchJournalDraft({ topic, checked: [] });
}

/**
 * Po zapisie wpisu temat zostaje (kolejny wpis zwykle dotyczy tego samego), a rodzaj wraca do „Zrobione”: zapamiętany
 * „Problem” robił z następnych wpisów uwagi w protokole klienta. Temat próby też się czyści, bo otwiera pola protokołu
 * próby i włącza przypomnienie o niej.
 */
export function clearJournalDraft() {
  const { topic } = store.get();
  store.set({ ...EMPTY_DRAFT, topic: TEST_TOPICS.has(topic) ? "" : topic });
}
