import type { Note } from "@/lib/types/note";
import type { YjsStore } from "@/lib/yjsStore";
import type { VersionsStore } from "@/lib/versionsStore";
import { logDiag } from "@/lib/diagnostics";
import { fieldsFromFuture, futureFieldsJson, mergePrivateFields, parseContent, parseFutureFields, privateFieldsOf, privateMetaOf, withoutAliases, type PrivateContent } from "@/lib/private/content";
import { encryptNoteWrite } from "@/lib/private/noteCipher";
import { METADATA_IN_CIPHERTEXT_SCHEMA, PRIVATE_FIELDS_SCHEMA, writeFormatAllowed } from "@/lib/formatSchema";
import { decryptNoteString } from "@/lib/vault";
import { hasVaultFiles } from "@/lib/vaultBlobRefs";
import { setWritePending, type VaultSession } from "@/lib/private/session";
import type { LockNoteResult } from "@/lib/private/types";

export interface NoteOpsDeps {
  versions: Pick<VersionsStore, "remove">;
  now: () => number;
  listBlobs: (id: string, content: PrivateContent, token: string, restored: boolean) => void;
  scheduleCompaction: () => void;
}

/** Operacje na pojedynczych notatkach prywatnych: blokada, zdjęcie blokady, kopie, nowa notatka (O-1, krok 5). */
export function createNoteOps(s: VaultSession, store: YjsStore, deps: NoteOpsDeps) {
  const { versions, now, listBlobs, scheduleCompaction } = deps;

  async function lockNote(id: string): Promise<LockNoteResult> {
    const k = s.key;
    if (!k || s.locking) return { ok: false, reason: "session-locked" };
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const plain = store.readPlainNote(id);
        if (!plain) return { ok: false, reason: "missing" };
        if (plain.images.length || plain.attachments?.length) return { ok: false, reason: "has-files" };
        const meta = writeFormatAllowed(METADATA_IN_CIPHERTEXT_SCHEMA) ? privateMetaOf(plain) : undefined;
        const sealFields = writeFormatAllowed(PRIVATE_FIELDS_SCHEMA);
        // `saved`: pola, które starsza wersja odłożyła przy zdjęciu blokady; bez bramki też wracają, skąd przyszły.
        const sealedOf = (n: Note) => mergePrivateFields(fieldsFromFuture(store.getFutureContent(id)), sealFields ? privateFieldsOf(n) : undefined);
        const fields = sealedOf(plain);
        // Pola z przyszłości zachowane przy zdjęciu blokady wracają do szyfrogramu (znane pola mają pierwszeństwo).
        const future = parseFutureFields(store.getFutureContent(id));
        const content: PrivateContent = { ...future, title: plain.title, content: plain.content, checklist: plain.checklist, labels: plain.labels, ...(meta ? { meta } : {}), ...(fields ? { fields } : {}) };
        const json = JSON.stringify(content);
        const print0 = s.sessionFingerprint;
        const token = await encryptNoteWrite(k, json, id, s.sessionEpoch);
        if (!s.sessionStill(k, print0) || s.rekeying) return { ok: false, reason: "changed" };
        // Edytor mógł zatwierdzić szkic w trakcie szyfrowania — wtedy powtarzamy.
        const again = store.readPlainNote(id);
        const againMeta = writeFormatAllowed(METADATA_IN_CIPHERTEXT_SCHEMA) && again ? privateMetaOf(again) : undefined;
        const againFields = again ? sealedOf(again) : undefined;
        if (!again || JSON.stringify({ ...parseFutureFields(store.getFutureContent(id)), title: again.title, content: again.content, checklist: again.checklist, labels: again.labels, ...(againMeta ? { meta: againMeta } : {}), ...(againFields ? { fields: againFields } : {}) }) !== json) continue;
        if (!store.lockNote(id, token, writeFormatAllowed(METADATA_IN_CIPHERTEXT_SCHEMA), sealFields)) return { ok: false, reason: "missing" };
        s.cache.set(id, { vault: token, content, dirty: false });
        listBlobs(id, content, token, false);
        versions.remove(id);
        scheduleCompaction();
        s.emit();
        return { ok: true };
      }
      return { ok: false, reason: "changed" };
    } catch (err) {
      logDiag("error", "privateNotes", "lockNote failed", err);
      return { ok: false, reason: "error" };
    }
  }

  /** Zdejmuje blokadę z jednej notatki (wymaga odblokowanego skarbca). */
  async function removeLock(id: string): Promise<boolean> {
    if (!s.key || s.locking) return false;
    const entry = s.cache.get(id);
    // K3 (przegląd L-3): jawny tekst zgubiłby znacznik odzysku — najpierw „Sprawdzone”.
    if (!entry || entry.content.recovered) return false;
    // K6.2 (§4.6): pliki skarbca nie mają jawnej postaci — zdjęcie blokady zgubiłoby ich klucze (`has-files`).
    if (hasVaultFiles(entry.content.files)) return false;
    const t = s.timers.get(id);
    if (t) { clearTimeout(t); s.timers.delete(id); if (s.timers.size === 0) setWritePending(false); }
    // C-14: pola z przyszłości nie mieszczą się w jawnym modelu — idą do osobnego klucza dokumentu.
    const ok = store.unlockNote(id, { ...entry.content, ...(entry.content.meta ?? {}), ...(mergePrivateFields(entry.content.fields, store.leftoverFields(id)) ?? {}) }, futureFieldsJson(entry.content));
    s.cache.delete(id);
    s.emit();
    return ok;
  }

  /** Kopia notatki prywatnej — zaszyfrowana pod nowym id (AAD!). */
  async function duplicate(id: string): Promise<string | null> {
    const k = s.key;
    const entry = s.cache.get(id);
    const original = store.projectNotes().find((n) => n.id === id);
    if (!k || s.locking || s.rekeying || !entry || !original) return null;
    const newId = crypto.randomUUID();
    const content: PrivateContent = { ...withoutAliases(entry.content), title: entry.content.title ? `${entry.content.title} (kopia)` : "" };
    const print0 = s.sessionFingerprint;
    const token = await encryptNoteWrite(k, JSON.stringify(content), newId, s.sessionEpoch);
    if (!s.sessionStill(k, print0) || s.rekeying) return null;
    const t = now();
    const { dailyDate: _daily, periodKey: _period, ...rest } = original;
    // §4.6: duplikat dzieli bloby z oryginałem (odśmiecanie liczy odwołania z obu manifestów). Żeton i `vaultBlobs`
    // w jednej transakcji (przegląd K6.3, N-4).
    store.doc.transact(() => {
      store.upsertNote({ ...rest, id: newId, locked: true, vault: token, pinned: false, createdAt: t, updatedAt: t });
      listBlobs(newId, content, token, false);
    });
    s.cache.set(newId, { vault: token, content, dirty: false });
    s.emit();
    return newId;
  }

  /**
   * Z-16.1B: szyfrogram notatki z kopii dziennej pod **nowy** id (AAD = id, więc sam szyfrogram nie nadaje się do
   * kopii). Wymaga odblokowanego skarbca z tym samym kluczem; inny klucz albo epoka — `null` (pozycja wyszarzona).
   * `folderId` trafia też do metadanych w szyfrogramie, żeby zdjęcie blokady nie przeniosło kopii do starego folderu.
   */
  async function reencryptCopy(oldId: string, token: string, newId: string, folderId: string): Promise<{ token: string; content: PrivateContent } | null> {
    const k = s.key;
    if (!k || s.locking || s.rekeying) return null;
    const epoch0 = s.sessionEpoch;
    try {
      const parsed = parseContent(await decryptNoteString(k, token, oldId, s.sessionEpoch));
      const content: PrivateContent = { ...withoutAliases(parsed), meta: { ...parsed.meta, folderId } };
      const next = await encryptNoteWrite(k, JSON.stringify(content), newId, s.sessionEpoch);
      if (s.key !== k || s.sessionEpoch !== epoch0) return null;
      return { token: next, content };
    } catch {
      return null;
    }
  }

  /**
   * Znacznik sesji klucza (Z-16.1B, L1): między `reencryptCopy` a wstawieniem kopii może przyjść blokada albo zmiana
   * hasła — wtedy szyfrogramy kopii są pod nieaktualny klucz i nie wolno ich wstawić.
   */
  function copySession(): () => boolean {
    const k = s.key;
    const epoch0 = s.sessionEpoch;
    return () => !!k && s.key === k && s.sessionEpoch === epoch0 && !s.locking && !s.rekeying;
  }

  /**
   * Z-16.1B (M3): notatka jawna w kopii dziennej, a prywatna teraz — kopia wraca od razu zaszyfrowana (pod swój nowy id),
   * nigdy jawnie. Bez odblokowanego skarbca albo z plikami (jak `lockNote`) — `null`.
   */
  async function sealCopy(note: Note): Promise<{ token: string; content: PrivateContent } | null> {
    const k = s.key;
    if (!k || s.locking || s.rekeying || note.images.length || note.attachments?.length) return null;
    const epoch0 = s.sessionEpoch;
    try {
      const meta = writeFormatAllowed(METADATA_IN_CIPHERTEXT_SCHEMA) ? privateMetaOf(note) : undefined;
      const fields = writeFormatAllowed(PRIVATE_FIELDS_SCHEMA) ? privateFieldsOf({ props: note.props }) : undefined;
      const content: PrivateContent = { title: note.title, content: note.content, checklist: note.checklist, labels: note.labels, ...(meta ? { meta } : {}), ...(fields ? { fields } : {}) };
      const token = await encryptNoteWrite(k, JSON.stringify(content), note.id, s.sessionEpoch);
      if (s.key !== k || s.sessionEpoch !== epoch0) return null;
      return { token, content };
    } catch {
      return null;
    }
  }

  /** Po wstawieniu kopii (`reencryptCopy`) — treść od razu w pamięci, bez ponownego odszyfrowania. */
  function adoptCopy(id: string, token: string, content: PrivateContent): void {
    s.cache.set(id, { vault: token, content, dirty: false });
    // K6.2: kopia ma swój żeton — bloby z manifestu dopisane do jej `vaultBlobs` (wstawiona już do dokumentu).
    listBlobs(id, content, token, false);
    s.emit();
  }

  /**
   * 2.2: nowa notatka prywatna od pierwszego znaku. Szyfrogram powstaje od razu; w dokumencie
   * leży tylko pusta, zablokowana notatka z tokenem. Dalsze zmiany idą przez `yjsStore.patchNote`
   * (sink zapisu), więc jawny tekst nigdy nie trafia do Yjs.
   */
  async function createNote(initial: Omit<PrivateContent, "meta">): Promise<string | null> {
    const k = s.key;
    if (!k || s.locking || s.rekeying) return null;
    const epoch0 = s.sessionEpoch;
    const id = crypto.randomUUID();
    const content: PrivateContent = { title: initial.title, content: initial.content, checklist: initial.checklist, labels: initial.labels };
    const token = await encryptNoteWrite(k, JSON.stringify(content), id, s.sessionEpoch);
    // Skarbiec zablokowany, zmiana hasła tu albo na innym urządzeniu w trakcie szyfrowania — token byłby pod nieaktualny klucz.
    const m = s.meta();
    if (s.key !== k || s.locking || s.rekeying || s.sessionEpoch !== epoch0 || !m || (s.sessionFingerprint !== "" && s.fingerprint(m) !== s.sessionFingerprint)) return null;
    const t = now();
    store.upsertNote({ id, title: "", content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null, labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, locked: true, vault: token, createdAt: t, updatedAt: t });
    s.cache.set(id, { vault: token, content, dirty: false });
    s.emit();
    return id;
  }

  return { lockNote, removeLock, duplicate, reencryptCopy, copySession, sealCopy, adoptCopy, createNote };
}
