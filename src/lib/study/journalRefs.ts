import { isImageRef } from "@/lib/imageStore";
import { journalFields } from "./journalFields";
import { siteKey } from "./siteKey";

type MapLike = { forEach(cb: (value: unknown, key: string) => void): void };

/** Plik budowy większy niż to (i nie obraz) zostaje na urządzeniu — jak załącznik notatki (`ATTACHMENT_SYNC_MAX_BYTES`). */
const DOC_SYNC_MAX_BYTES = 2 * 1024 * 1024;
/** Rodzaj listy dokumentów w kluczu `studySiteItems` (`budowa␁docs␁id`, `siteItems.ts`). */
const DOCS_KEY = "\u0001docs\u0001";

/**
 * Pliki budów (plany, PDF, dokumenty z kart budów) — osobno od zdjęć dziennika, żeby raport kopii
 * nie nazywał planu zdjęciem. Tylko klucze dokumentów z `studySiteItems`.
 */
export function siteDocRefsIn(doc: { getMap(name: string): MapLike }): Set<string> {
  const refs = new Set<string>();
  doc.getMap("studySiteItems").forEach((_v, key) => {
    const i = key.indexOf(DOCS_KEY);
    if (i < 0) return;
    const id = key.slice(i + DOCS_KEY.length);
    if (isImageRef(id)) refs.add(id);
  });
  return refs;
}

/**
 * Klucze bajtów działu Praca w dokumencie — dla sprzątania magazynu, kopii i synchronizacji
 * (`yjsStore.ts`): zdjęcia wpisów dziennika i plany/dokumenty z kart budów (`siteDocs.ts`).
 * `syncable` pomija dokumenty (nie obrazy) większe niż 2 MB — nie jadą do innego urządzenia.
 * Osobny, mały moduł: rdzeń synchronizacji nie ciągnie za sobą całego `yStudy.ts` do paczki
 * startowej. Typ dokumentu strukturalny, bez importu `yjs`.
 */
export function journalRefsIn(doc: { getMap(name: string): MapLike }, syncable = false): Set<string> {
  const refs = new Set<string>();
  doc.getMap("studyJournal").forEach((e) => {
    const entry = journalFields(e) as { images?: unknown; after?: unknown; drawnFrom?: unknown; recordings?: unknown } | null;
    // Zdjęcia wpisu, zdjęcia usterki po naprawie (P2.3) i oryginały narysowanych zdjęć (H0.1).
    const drawn = entry?.drawnFrom && typeof entry.drawnFrom === "object" ? Object.values(entry.drawnFrom) : [];
    for (const list of [entry?.images, entry?.after, drawn]) {
      if (Array.isArray(list)) for (const r of list) if (typeof r === "string" && isImageRef(r)) refs.add(r);
    }
    // Nagrania (U8): ten sam magazyn; do innego urządzenia jadą jak załączniki do 2 MB.
    if (Array.isArray(entry?.recordings)) {
      for (const r of entry.recordings) {
        const a = r as { hash?: unknown; size?: unknown } | null;
        if (typeof a?.hash !== "string" || !isImageRef(a.hash)) continue;
        if (syncable && !(typeof a.size === "number" && a.size <= DOC_SYNC_MAX_BYTES)) continue;
        refs.add(a.hash);
      }
    }
  });
  doc.getMap("studySiteItems").forEach((v, key) => {
    const i = key.indexOf(DOCS_KEY);
    if (i < 0) return;
    const id = key.slice(i + DOCS_KEY.length);
    if (!isImageRef(id)) return;
    const d = v as { size?: unknown; type?: unknown } | null;
    const image = typeof d?.type === "string" && d.type.startsWith("image/");
    if (syncable && !image && !(typeof d?.size === "number" && d.size <= DOC_SYNC_MAX_BYTES)) return;
    refs.add(id);
  });
  // Podpisy klientów (karta budowy P2.4, roboty dodatkowe P2.1, protokół próby P3.1) — małe PNG, jadą zawsze.
  for (const id of signatureRefsIn(doc)) refs.add(id);
  return refs;
}

/**
 * Klucze wszystkich podpisów klientów: z kart budów (`SiteCard.signature.image`; karta bywa mapą pól albo starszym
 * obiektem) i z wpisów — roboty dodatkowe (`workSignature`) i protokół próby (`testSignature`). Wyłączenie podpisów
 * z kopii ma objąć każdy z nich (D6 audytu 2026-12-23).
 */
export function signatureRefsIn(doc: { getMap(name: string): MapLike }): Set<string> {
  const refs = new Set<string>();
  doc.getMap("studySites").forEach((card) => {
    const c = card as { get?: (k: string) => unknown; signature?: unknown } | null;
    const sig = (typeof c?.get === "function" ? c.get("signature") : c?.signature) as { image?: unknown } | null | undefined;
    if (typeof sig?.image === "string" && isImageRef(sig.image)) refs.add(sig.image);
  });
  doc.getMap("studyJournal").forEach((e) => {
    const entry = journalFields(e) as { workSignature?: unknown; testSignature?: unknown } | null;
    for (const r of [entry?.workSignature, entry?.testSignature]) if (typeof r === "string" && isImageRef(r)) refs.add(r);
  });
  return refs;
}

/** Klucze nagrań głosowych (`JournalEntry.recordings`) — osobno od zdjęć, żeby raport kopii je nazywał. */
export function recordingRefsIn(doc: { getMap(name: string): MapLike }): Set<string> {
  const refs = new Set<string>();
  doc.getMap("studyJournal").forEach((e) => {
    const list = (journalFields(e) as { recordings?: unknown } | null)?.recordings;
    if (!Array.isArray(list)) return;
    for (const r of list) {
      const hash = (r as { hash?: unknown } | null)?.hash;
      if (typeof hash === "string" && isImageRef(hash)) refs.add(hash);
    }
  });
  return refs;
}

/**
 * Kolejność zdjęć dziennika w kopii (plan Pracy 2026-12-08, P0.2): przy braku miejsca w budżecie kopii wypadają najpierw
 * zdjęcia z budów w archiwum i najstarsze — nie te z bieżącej budowy. Zwraca klucze bez powtórzeń: budowy nie w archiwum
 * przed archiwalnymi, w każdej grupie od najnowszego wpisu.
 */
export function journalImageOrderIn(doc: { getMap(name: string): MapLike }): string[] {
  const archived = new Set<string>();
  doc.getMap("studySites").forEach((card, id) => {
    const c = card as { get?: (k: string) => unknown; archived?: unknown } | null;
    const a = typeof c?.get === "function" ? c.get("archived") : c?.archived;
    if (typeof a === "number") archived.add(id);
  });
  const rows: { at: number; arch: boolean; refs: string[] }[] = [];
  doc.getMap("studyJournal").forEach((e) => {
    const f = journalFields(e) as { at?: unknown; site?: unknown; siteId?: unknown; images?: unknown; after?: unknown; drawnFrom?: unknown } | null;
    if (!f) return;
    const siteId = typeof f.siteId === "string" && f.siteId ? f.siteId : typeof f.site === "string" && f.site.trim() ? siteKey(f.site) : "";
    const drawn = f.drawnFrom && typeof f.drawnFrom === "object" ? Object.values(f.drawnFrom) : [];
    const refs: string[] = [];
    for (const list of [f.images, f.after, drawn]) {
      if (Array.isArray(list)) for (const r of list) if (typeof r === "string" && isImageRef(r)) refs.push(r);
    }
    if (refs.length) rows.push({ at: typeof f.at === "number" ? f.at : 0, arch: archived.has(siteId), refs });
  });
  rows.sort((a, b) => Number(a.arch) - Number(b.arch) || b.at - a.at);
  return [...new Set(rows.flatMap((r) => r.refs))];
}
