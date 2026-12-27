import * as Y from "yjs";
import type { Note } from "@/lib/types/note";
import { type YNote, type YChecklistItem, FUTURE_CONTENT_KEY, yChecklistFromPlain, PRIVATE_META, type PrivateFields, plainFromYNote, applyPropsDiff, plainPropsFromY } from "./codec";
import type { StoreCtx } from "./context";
import type { Attachment } from "@/lib/attachments";
import { clearNoteFiles, dropNoteFiles, noteAttachments, noteImageRefs } from "./noteFiles";
import { RETIRED_PREFIX } from "@/lib/vault";
import { fieldsFromFuture, mergePrivateFields, type PrivateNoteFields } from "@/lib/private/content";
import { cleanVaultBlobs } from "@/lib/vaultBlobRefs";
import type { TextBase } from "../yTextEdit";

/** `origin` transakcji sprzątania łańcucha (K3) — nie jest edycją użytkownika. */
const RETIRED_ORIGIN = "vault:retired";
/** `origin` odtworzenia `vaultBlobs` z manifestu (K6.2) — nie jest edycją użytkownika. */
const VAULT_BLOBS_ORIGIN = "vault:blobs";

/**
 * Notatki prywatne w dokumencie (F3, krok 4 — w planie krok 3): blokada i zdjęcie blokady, szyfrogramy, metadane
 * skarbca, zmiana klucza i ujście zapisów treści (`setLockedWriteSink`, ustawia je `privateNotes.ts`). Szyfruje
 * i odszyfrowuje `privateNotes.ts` — tu są tylko operacje na dokumencie. `textBases` z `textEdit.ts`: zablokowanie
 * kończy sesję edycji treści.
 */

export function createVaultApi(ctx: StoreCtx, textBases: Map<string, TextBase>) {
  const { doc, notesMap, vaultMap } = ctx;
  /** Odbiorca zapisów treści notatek prywatnych (ustawia `privateNotes.ts`). */
  let lockedWriteSink: ((id: string, fields: PrivateFields) => boolean) | null = null;

  /** Zapis pól treści notatki prywatnej przez ujście skarbca; `false`, gdy ujścia nie ma albo je odrzuciło. */
  function writeLocked(id: string, fields: PrivateFields): boolean {
    return lockedWriteSink?.(id, fields) ?? false;
  }

  /** Jawna, pełna notatka z dokumentu (dla skarbca przy blokowaniu). `null`, gdy nie ma albo jest już prywatna. */
  function readPlainNote(id: string): Note | null {
    const y = notesMap.get(id);
    if (!y || y.get("locked") === true) return null;
    return plainFromYNote(id, y);
  }

  function isLocked(id: string): boolean {
    return notesMap.get(id)?.get("locked") === true;
  }

  /** Id wszystkich notatek prywatnych (też w koszu i archiwum). */
  function lockedNoteIds(): string[] {
    const ids: string[] = [];
    notesMap.forEach((y, id) => { if (y.get("locked") === true && typeof y.get("vault") === "string") ids.push(id); });
    return ids;
  }

  function getVault(id: string): string | null {
    const y = notesMap.get(id);
    const v = y?.get("locked") === true ? y.get("vault") : undefined;
    return typeof v === "string" ? v : null;
  }

  /**
   * Zamienia notatkę w prywatną: jawne pola znikają z dokumentu (stary `Y.Text` i
   * mapa listy są zastępowane nowymi, więc ich zawartość zostaje odśmiecona),
   * zostaje szyfrogram. Jedna transakcja.
   */
  function lockNote(id: string, vault: string, dropMeta = false, dropFields = false): boolean {
    const y = notesMap.get(id);
    if (!y || y.get("locked") === true) return false;
    doc.transact(() => {
      y.set("content", new Y.Text());
      y.set("title", "");
      y.set("labels", []);
      y.set("checklist", new Y.Map<YChecklistItem>());
      clearNoteFiles(y);
      // Metadane idą do szyfrogramu (krok 3): z dokumentu znikają jawne wartości.
      if (dropMeta) for (const f of PRIVATE_META) y.delete(f);
      if (dropFields) { y.delete("aliases"); y.delete("props"); }
      // Pola z przyszłości wróciły do szyfrogramu (`privateNotes.lockNote`) — jawna kopia znika.
      y.delete(FUTURE_CONTENT_KEY);
      y.delete("vaultBlobs");
      y.set("vault", vault);
      y.set("locked", true);
      y.set("updatedAt", Date.now());
    });
    textBases.delete(id);
    return true;
  }

  /** Aliasy i pola własne, które zostały jawne przy notatce zablokowanej przez starszą wersję; `null` — brak. */
  function leftoverFields(id: string): Pick<Note, "aliases" | "props"> | null {
    const y = notesMap.get(id);
    if (!y || y.get("locked") !== true) return null;
    const aliases = y.get("aliases");
    const props = plainPropsFromY(y.get("props"));
    const list = Array.isArray(aliases) ? aliases.filter((a): a is string => typeof a === "string") : [];
    if (!list.length && !Object.keys(props).length) return null;
    return { ...(list.length ? { aliases: list } : {}), ...(Object.keys(props).length ? { props } : {}) };
  }

  /** Usuwa jawne aliasy i pola notatki prywatnej, gdy szyfrogram już je ma (`sealLeftoverFields`), bez zmiany daty. */
  function dropLeftoverFields(id: string): void {
    const y = notesMap.get(id);
    if (!y || y.get("locked") !== true) return;
    doc.transact(() => {
      y.delete("aliases");
      y.delete("props");
    });
  }

  /** Zdjęcia i załączniki notatki prywatnej, które zostały jawne, bo doszły z innego urządzenia w chwili blokady; `null` — brak. */
  function leftoverFiles(id: string): { images: string[]; attachments: Attachment[] } | null {
    const y = notesMap.get(id);
    if (!y || y.get("locked") !== true) return null;
    const images = noteImageRefs(y);
    const attachments = noteAttachments(y);
    return images.length || attachments.length ? { images, attachments } : null;
  }

  /** Usuwa jawne wpisy plików, które są już w manifeście (`sealLeftoverFiles`), bez zmiany daty. `true`, gdy coś usunięto. */
  function dropLeftoverFiles(id: string, hashes: ReadonlySet<string>): boolean {
    const y = notesMap.get(id);
    const left = leftoverFiles(id);
    if (!y || !left || ![...left.images, ...left.attachments.map((a) => a.hash)].some((h) => hashes.has(h))) return false;
    doc.transact(() => dropNoteFiles(y, hashes));
    return true;
  }

  /**
   * Aliasy i pola, które wersja ze schematem 4 odłożyła przy zdjęciu blokady (`futureContent.fields`), wracają do jawnej
   * notatki. Wpis znika z `futureContent`, więc późniejsze usunięcie aliasu przez użytkownika zostaje.
   */
  function restoreFutureFields(): void {
    const todo: [YNote, string, PrivateNoteFields][] = [];
    notesMap.forEach((y) => {
      const json = y.get("locked") === true ? null : y.get(FUTURE_CONTENT_KEY);
      const fields = typeof json === "string" && json.includes('"fields"') ? fieldsFromFuture(json) : undefined;
      if (fields) todo.push([y, json as string, fields]);
    });
    if (!todo.length) return;
    doc.transact(() => {
      for (const [y, json, fields] of todo) {
        const now = Array.isArray(y.get("aliases")) ? (y.get("aliases") as string[]) : [];
        const merged = mergePrivateFields(fields, { aliases: now, props: plainPropsFromY(y.get("props")) });
        if (merged?.aliases) y.set("aliases", merged.aliases);
        if (merged?.props) applyPropsDiff(y, merged.props);
        const { fields: _restored, ...rest } = JSON.parse(json) as Record<string, unknown>;
        if (Object.keys(rest).length) y.set(FUTURE_CONTENT_KEY, JSON.stringify(rest)); else y.delete(FUTURE_CONTENT_KEY);
      }
    });
  }

  /** Nowy szyfrogram istniejącej notatki prywatnej. */
  function setVault(id: string, vault: string, touch = true): boolean {
    const y = notesMap.get(id);
    if (!y || y.get("locked") !== true) return false;
    doc.transact(() => {
      y.set("vault", vault);
      if (touch) y.set("updatedAt", Date.now());
    });
    return true;
  }

  /** Zdejmuje blokadę: jawna treść wraca do dokumentu, szyfrogram znika. */
  function unlockNote(id: string, plain: Pick<Note, "title" | "content" | "checklist" | "labels"> & Partial<Pick<Note, "color" | "folderId" | "parentId" | "icon" | "aliases" | "props">>, futureContent?: string): boolean {
    const y = notesMap.get(id);
    if (!y || y.get("locked") !== true) return false;
    doc.transact(() => {
      const text = new Y.Text();
      if (plain.content) text.insert(0, plain.content);
      y.set("content", text);
      y.set("title", plain.title);
      y.set("labels", plain.labels.slice());
      y.set("checklist", yChecklistFromPlain(plain.checklist));
      // Metadane z szyfrogramu wracają do dokumentu, ale tylko tam, gdzie dokument ich nie ma: wartość jawna
      // (zapisana przy zablokowanym skarbcu) jest świeższa niż ta z szyfrogramu. Starsze treści: zostają jak były.
      for (const f of PRIVATE_META) if (plain[f] !== undefined && y.get(f) === undefined) y.set(f, plain[f]);
      // Aliasy i pola są już złączone z jawnymi resztkami (`removeLock`).
      if (plain.aliases?.length) y.set("aliases", plain.aliases.slice());
      if (plain.props) applyPropsDiff(y, plain.props);
      // Nieznane pola treści szyfrogramu (nowsza wersja) — poza projekcją `Note`, wracają przy ponownej blokadzie.
      if (futureContent) y.set(FUTURE_CONTENT_KEY, futureContent);
      y.delete("vault");
      y.delete("locked");
      // K6.2: zdjęcie blokady odmawia przy plikach w manifeście — zostać mogą tylko sieroty, które sprząta odśmiecanie.
      y.delete("vaultBlobs");
      y.set("updatedAt", Date.now());
    });
    return true;
  }

  /** K6.2: jawna lista blobów plików notatki prywatnej (po walidacji). */
  function getVaultBlobs(id: string): string[] {
    const y = notesMap.get(id);
    return y?.get("locked") === true ? cleanVaultBlobs(y.get("vaultBlobs")) : [];
  }

  /**
   * K6.2 (§4.2): `vaultBlobs` = bloby z odszyfrowanego manifestu, a za nimi dotychczasowe wpisy (pole jawne
   * i niezaufane — ktoś mógł je wyczyścić albo zapchać). Manifest ma pierwszeństwo przy limicie (przegląd K6.2, M-1),
   * a `drop` (sieroty po 30 dniach) wypada. CAS na szyfrogramie: tylko gdy notatka ma nadal ten żeton, z którego
   * odczytano manifest. Bez `updatedAt` i z własnym `origin` — to nie edycja. Zwraca, czy dopisano brakujący blob.
   */
  function addVaultBlobs(id: string, refs: readonly string[], expectVault: string, drop: ReadonlySet<string> = new Set()): boolean {
    const y = notesMap.get(id);
    if (!y || y.get("locked") !== true || y.get("vault") !== expectVault) return false;
    const current = cleanVaultBlobs(y.get("vaultBlobs"));
    const mine = new Set(refs);
    const next = cleanVaultBlobs([...refs, ...current.filter((r) => !mine.has(r) && !drop.has(r))]);
    if (next.length === current.length && next.every((r, i) => r === current[i])) return false;
    const had = new Set(current);
    doc.transact(() => { y.set("vaultBlobs", next); }, VAULT_BLOBS_ORIGIN);
    return next.some((r) => !had.has(r));
  }

  /** Pola z przyszłości zachowane przy zdjęciu blokady (JSON) albo `null`. */
  function getFutureContent(id: string): string | null {
    const v = notesMap.get(id)?.get(FUTURE_CONTENT_KEY);
    return typeof v === "string" ? v : null;
  }

  function getVaultMeta(): unknown {
    return vaultMap.get("meta");
  }

  function setVaultMeta(meta: unknown): void {
    doc.transact(() => { vaultMap.set("meta", meta); });
  }

  /** K2: surowe wpisy łańcucha wycofanych kluczy (`retired:*`) — niezaufane, waliduje `cleanRetired`. */
  function getRetiredEntries(): [string, unknown][] {
    const out: [string, unknown][] = [];
    vaultMap.forEach((v, k) => { if (k.startsWith(RETIRED_PREFIX)) out.push([k, v]); });
    return out.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  }

  /**
   * K3 (§3.6): sprzątanie i przywracanie łańcucha po odblokowaniu, jedna transakcja z własnym `origin` (nie edycja
   * użytkownika). Usuwa klucz tylko, gdy nadal ma tę samą wartość (inne urządzenie mogło go w międzyczasie przepakować);
   * dopisuje tylko pod kluczem, którego nie ma. `false`, gdy któryś wpis nie wszedł (klucz zajęty — zmienił się w międzyczasie).
   */
  function updateRetired(remove: ReadonlyMap<string, unknown>, add: ReadonlyMap<string, unknown>): boolean {
    let added = true;
    doc.transact(() => {
      for (const [k, v] of remove) if (k.startsWith(RETIRED_PREFIX) && vaultMap.get(k) === v) vaultMap.delete(k);
      for (const [k, v] of add) {
        if (k.startsWith(RETIRED_PREFIX) && !vaultMap.has(k)) vaultMap.set(k, v);
        else added = false;
      }
    }, RETIRED_ORIGIN);
    return added;
  }

  /** K3: przywrócenie kopii JSON — łańcuch z kopii zastępuje cały bieżący (razem z nagłówkiem, który go opakowuje). */
  function replaceRetired(entries: ReadonlyMap<string, unknown>): void {
    doc.transact(() => {
      for (const [k] of getRetiredEntries()) if (!entries.has(k)) vaultMap.delete(k);
      for (const [k, v] of entries) if (k.startsWith(RETIRED_PREFIX)) vaultMap.set(k, v);
    });
  }

  function observeVaultMeta(listener: () => void): () => void {
    vaultMap.observe(listener);
    return () => vaultMap.unobserve(listener);
  }

  /**
   * Zmiana klucza skarbca: nowe metadane i nowe szyfrogramy wszystkich podanych
   * notatek w JEDNEJ transakcji — peer widzi albo stary stan, albo cały nowy.
   * Zwraca `false` (nic nie zapisuje), gdy któraś notatka zmieniła szyfrogram
   * od chwili, gdy go odczytano (`expected`), albo przestała być prywatna,
   * albo gdy bieżące metadane skarbca nie spełniają `metaUnchanged` (inne
   * urządzenie zmieniło nagłówek w trakcie — nie nadpisujemy go).
   */
  function rekeyVault(
    meta: unknown, next: Map<string, { expected: string; vault: string }>, metaUnchanged?: (current: unknown) => boolean, trash?: Map<string, string>,
    /**
     * K2: nowy łańcuch — każdy wpis pod swoim kluczem, klucze `retired:*` spoza zestawu usuwane. `expected` to
     * `new Map(getRetiredEntries())` z chwili odczytu: łańcuch zmieniony w trakcie przerywa zapis jak metadane.
     * Porównanie kluczy i referencji (Y.Map zwraca tę samą wartość, dopóki klucz nie zostanie nadpisany), bez
     * `JSON.stringify` — wartość `bigint` z dokumentu rzuciłaby i zablokowała każdą zmianę hasła.
     */
    retired?: { expected: Map<string, unknown>; entries: Map<string, unknown> },
    /**
     * Przegląd K7, M-3: id notatek prywatnych, które zmiana hasła zna (przeszyfrowane i pominięte). Notatka dodana
     * w trakcie — np. zablokowana w drugiej karcie — zostałaby pod starym kluczem i przepadła, więc zapis jest przerywany.
     */
    known?: ReadonlySet<string>,
  ): boolean {
    if (metaUnchanged && !metaUnchanged(vaultMap.get("meta"))) return false;
    if (known && lockedNoteIds().some((id) => !known.has(id))) return false;
    if (retired) {
      const now = getRetiredEntries();
      if (now.length !== retired.expected.size || now.some(([k, v]) => !retired.expected.has(k) || retired.expected.get(k) !== v)) return false;
    }
    for (const [id, { expected }] of next) if (getVault(id) !== expected) return false;
    for (const [id, expected] of trash ?? []) if (getVault(id) !== expected) return false;
    doc.transact(() => {
      // Nieczytelne notatki idą do kosza ze starym szyfrogramem (da się go pobrać) — w tej samej transakcji.
      const t = Date.now();
      for (const id of trash?.keys() ?? []) {
        const y = notesMap.get(id)!;
        if (y.get("trashed") !== true) { y.set("trashed", true); y.set("trashedAt", t); }
      }
      for (const [id, { vault }] of next) notesMap.get(id)!.set("vault", vault);
      vaultMap.set("meta", meta);
      if (retired) {
        for (const [k] of getRetiredEntries()) if (!retired.entries.has(k)) vaultMap.delete(k);
        for (const [k, v] of retired.entries) vaultMap.set(k, v);
      }
    });
    return true;
  }

  function setLockedWriteSink(sink: typeof lockedWriteSink): void {
    lockedWriteSink = sink;
  }

  return { writeLocked, readPlainNote, isLocked, lockedNoteIds, getVault, lockNote, setVault, leftoverFields, dropLeftoverFields, leftoverFiles, dropLeftoverFiles, restoreFutureFields, unlockNote, getVaultBlobs, addVaultBlobs, getFutureContent, getVaultMeta, setVaultMeta, getRetiredEntries, updateRetired, replaceRetired, observeVaultMeta, rekeyVault, setLockedWriteSink };
}
