import type { Note } from "@/lib/types/note";
import type { YjsStore } from "@/lib/yjsStore";
import { logDiag, logSecurity } from "@/lib/diagnostics";
import { fieldsCovered, mergePrivateFields, parseContent, type PrivateContent, type PrivateMeta } from "@/lib/private/content";
import { encryptNoteWrite, NOTE_FORMAT_V2_SCHEMA } from "@/lib/private/noteCipher";
import { othersSeenSince, PRIVATE_FIELDS_SCHEMA, writeFormatAllowed } from "@/lib/formatSchema";
import { decryptNoteString, encryptNoteStringV2, VaultError } from "@/lib/vault";
import { REMOTE_LIMITS } from "@/lib/safeProjection";
import { expiredOrphans, hasVaultFiles, manifestRawRefs, mergeVaultManifests } from "@/lib/vaultBlobRefs";
import { setWritePending, type VaultSession } from "@/lib/private/session";

type Late = { json: string; epoch: number };

export interface ContentIODeps {
  writeDelayMs: number;
  now: () => number;
  /** K3: odczyt wycofanym kluczem i przyjęcie odzyskanej treści (`recovery`). */
  tryRetired: (id: string, token: string, k: CryptoKey) => Promise<Late | null>;
  adoptRecovered: (id: string, token: string, late: Late, k: CryptoKey) => boolean;
}

/**
 * Zapis i odczyt szyfrogramów notatek prywatnych (O-1, krok 6): sink zapisu z `yjsStore`, jedna kolejka zapisu
 * (`enqueue` — także zapis odzyskanej treści z `recovery` idzie przez nią), odszyfrowanie, migracja v1 → v2.
 * Fabryka rejestruje sink zapisu w `store` — wywołać ją w miejscu, w którym fasada ustawiała sink.
 */
export function createContentIO(s: VaultSession, store: YjsStore, deps: ContentIODeps) {
  const { writeDelayMs, now, tryRetired, adoptRecovered } = deps;
  let chain: Promise<void> = Promise.resolve();
  let writing = 0;
  let compactTimer: ReturnType<typeof setTimeout> | null = null;


  store.setLockedWriteSink((id, fields) => {
    if (fields.images?.length || fields.attachments?.length) {
      logDiag("warn", "privateNotes", "files are not allowed in a private note — dropped");
    }
    const entry = s.cache.get(id);
    if (!s.key || !entry) {
      logDiag("warn", "privateNotes", "write to a private note without an unlocked vault — dropped");
      return false;
    }
    const next: PrivateContent = { ...entry.content };
    if (fields.title !== undefined) next.title = fields.title;
    if (fields.content !== undefined) next.content = fields.content;
    if (fields.checklist !== undefined) next.checklist = fields.checklist.map((i) => ({ ...i }));
    if (fields.labels !== undefined) next.labels = fields.labels.slice();
    const meta: PrivateMeta = { ...entry.content.meta };
    for (const f of ["color", "folderId", "parentId", "icon"] as const) {
      if (f in fields) (meta as Record<string, unknown>)[f] = fields[f];
    }
    if (Object.keys(meta).length) next.meta = meta;
    s.cache.set(id, { ...entry, content: next, dirty: true });
    schedule(id);
    s.emit();
    return true;
  });

  function schedule(id: string) {
    const t = s.timers.get(id);
    if (t) clearTimeout(t);
    setWritePending(true);
    // Edytor oddaje ostatni tekst dopiero przy chowaniu strony, już po `flush` z `privateNotes.ts`; zegar mógłby wtedy nie zdążyć.
    if (typeof document !== "undefined" && document.visibilityState === "hidden") { s.timers.delete(id); void writeNow(id); return; }
    s.timers.set(id, setTimeout(() => { s.timers.delete(id); void writeNow(id); }, writeDelayMs));
  }

  function enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = chain.then(fn, fn);
    chain = run.then(() => undefined, () => undefined);
    return run;
  }

  /**
   * K6.2 (§4.2): jawne `vaultBlobs` musi zawierać każdy blob z manifestu — inaczej synchronizacja i kopia go nie
   * przeniosą. Pole jest niezaufane (ktoś z kodem synchronizacji mógł je wyczyścić), więc po odszyfrowaniu
   * uzupełniamy braki z CAS na żetonie; `restored` — wpis w dzienniku (odczyt), zwykły zapis bez wpisu.
   */
  function listBlobs(id: string, content: PrivateContent, token: string, restored: boolean): void {
    const refs = manifestRawRefs(content.files);
    if (!refs.length && !store.getVaultBlobs(id).length) return;
    // Zapis posiadacza klucza sprząta sieroty po 30 dniach i bloby plików usuniętych przez użytkownika; odczyt tylko uzupełnia.
    const drop = restored ? undefined : expiredOrphans(now());
    if (drop) { for (const r of s.removedBlobs.get(id) ?? []) drop.add(r); s.removedBlobs.delete(id); }
    if (store.addVaultBlobs(id, refs, token, drop) && restored) logSecurity("vault-blobs-restored", `notatka ${id}`);
  }

  /** Treść żetonu z dokumentu, gdy różni się od tego, na którym oparto edycję; `undefined` — brak albo nieczytelny. */
  async function remoteContent(id: string, base: string, k: CryptoKey): Promise<PrivateContent | undefined> {
    const doc = store.getVault(id);
    if (!doc || doc === base || doc.length > REMOTE_LIMITS.vault) return undefined;
    try { return parseContent(await decryptNoteString(k, doc, id, s.sessionEpoch)); } catch { return undefined; }
  }

  /** Pliki, aliasy i pola własne z drugiego urządzenia: nasz zapis „ostatni wygrywa” nie może ich zgubić. */
  function withRemote(mine: PrivateContent, remote: PrivateContent | undefined): PrivateContent {
    if (!remote) return mine;
    const files = remote.files === undefined ? null : mergeVaultManifests(mine.files, remote.files);
    const fields = remote.fields && !fieldsCovered(mine.fields, remote.fields) ? mergePrivateFields(remote.fields, mine.fields) : null;
    return files || fields ? { ...mine, ...(files ? { files } : {}), ...(fields ? { fields } : {}) } : mine;
  }

  /** `touch` = `false`: zapis bez zmiany daty notatki (porządki, nie edycja). */
  function writeNow(id: string, touch = true): Promise<void> {
    writing++;
    return enqueue(() => writeEntry(id, touch).finally(() => {
      writing--;
      if (writing === 0 && s.timers.size === 0) setWritePending(false);
    }));
  }

  async function writeEntry(id: string, touch: boolean): Promise<void> {
    const k = s.key;
    const entry = s.cache.get(id);
    if (!k || !entry || !entry.dirty) return;
    // Przegląd K6.2, M-3: inne urządzenie mogło w międzyczasie dodać plik — jego wpis (z kluczem) dołączamy, zanim
    // nasz zapis „ostatni wygrywa” zastąpi tamten żeton.
    const content = withRemote(entry.content, await remoteContent(id, entry.vault, k));
    const print0 = s.sessionFingerprint;
    const token = await encryptNoteWrite(k, JSON.stringify(content), id, s.sessionEpoch);
    const current = s.cache.get(id);
    if (!current || !store.isLocked(id)) return;
    // Przegląd poprawek K7, M-2: klucz albo nagłówek zmienił się w trakcie szyfrowania — żeton pod starym kluczem
    // nadpisałby notatkę czymś nieczytelnym. Zostaje „brudna”; zapis ponowi się z bieżącym kluczem.
    // Przegląd 2026-11-30 (K8): ponowienie tylko, gdy sesja poszła dalej (nowy klucz albo własny nowy nagłówek). Obcy nagłówek
    // przy tym samym kluczu ponawiałby się bez końca — wpis zostaje „brudny”, a decyzję (blokada) podejmuje obserwator meta.
    if (!s.sessionStill(k, print0, true)) { if (s.key && (s.key !== k || s.sessionFingerprint !== print0)) schedule(id); return; }
    // Przegląd K6.2: żeton i `vaultBlobs` w jednej transakcji — drugie urządzenie nie zobaczy manifestu bez listy blobów.
    store.doc.transact(() => {
      store.setVault(id, token, touch);
      listBlobs(id, content, token, false);
    });
    // Zmiana w trakcie szyfrowania zostaje „brudna” — kolejny zapis ją zabierze (z dołączonymi zdalnymi wpisami).
    const stillSame = current.content === entry.content;
    const nextContent = stillSame ? content : content !== entry.content ? withRemote(current.content, content) : current.content;
    s.cache.set(id, { ...current, content: nextContent, vault: token, dirty: !stillSame });
    if (!stillSame) schedule(id);
  }

  /** Zapisuje wszystkie oczekujące zmiany (przed blokadą, zmianą hasła, backupem). */
  async function flush(): Promise<void> {
    for (const [id, t] of s.timers) { clearTimeout(t); s.timers.delete(id); }
    for (const [id, e] of [...s.cache]) if (e.dirty) await writeNow(id);
    await chain;
  }

  async function decryptOne(id: string, token: string): Promise<void> {
    const k = s.key;
    if (!k) return;
    try {
      const plain = await decryptNoteString(k, token, id, s.sessionEpoch);
      if (s.key !== k) return; // skarbiec zablokowany w trakcie
      const existing = s.cache.get(id);
      if (existing?.dirty) return; // lokalna, niezapisana edycja ma pierwszeństwo (LWW)
      const content = parseContent(plain);
      const before = existing ? manifestRawRefs(existing.content.files) : [];
      s.cache.set(id, { vault: token, content, dirty: false });
      s.failed.delete(id);
      listBlobs(id, content, token, true);
      // Przegląd K7, L-6: plik, który wypadł z manifestu (podstawiony starszy żeton, edycja z innego urządzenia), dostaje
      // pełną karencję od teraz — inaczej odśmiecanie skasowałoby go od razu, bo liczy ją od dodania pliku.
      const after = new Set(manifestRawRefs(content.files));
      const lost = before.filter((r) => !after.has(r));
      if (lost.length) void store.images.touch(lost);
    } catch (err) {
      if (s.key !== k) return;
      const late = await tryRetired(id, token, k);
      if (s.key !== k) return;
      if (late && adoptRecovered(id, token, late, k)) return;
      s.failed.add(id);
      s.cache.delete(id);
      // Przegląd K7, L-4: `SyntaxError` z `JSON.parse` cytuje odszyfrowany tekst — w dzienniku tylko kod albo nazwa błędu.
      logDiag("warn", "privateNotes", "cannot decrypt a private note", err instanceof VaultError ? err.code : err instanceof Error ? err.name : "error");
    }
  }

  /** Odszyfrowuje notatkę prywatną do pamięci, jeśli jeszcze nie jest (albo szyfrogram się zmienił). */
  function ensureDecrypted(note: Pick<Note, "id" | "vault">): Promise<void> {
    if (!s.key || !note.vault) return Promise.resolve();
    const entry = s.cache.get(note.id);
    if (entry && (entry.vault === note.vault || entry.dirty)) return Promise.resolve();
    const tag = `${note.id}:${note.vault}`;
    const inflight = s.decrypting.get(tag);
    if (inflight) return inflight;
    const p = decryptOne(note.id, note.vault).then(() => { s.decrypting.delete(tag); s.emit(); });
    s.decrypting.set(tag, p);
    return p;
  }

  async function decryptAll(): Promise<void> {
    await Promise.all(store.lockedNoteIds().map((id) => decryptOne(id, store.getVault(id)!)));
  }

  /**
   * Przegląd V-3, punkt 3: stare szyfrogramy v1, których nikt nie edytował, przechodzą na v2 przy odblokowaniu,
   * ale tylko gdy bramka schematu na to pozwala. Błąd zostawia v1 (następne odblokowanie spróbuje ponownie).
   */
  async function migrateToV2(): Promise<void> {
    if (!s.key || !writeFormatAllowed(NOTE_FORMAT_V2_SCHEMA)) return;
    for (const [id, entry] of [...s.cache]) {
      // Przegląd K6.3, N-1: notatka z plikami idzie tylko do v3 (`encryptNoteWrite`) — v2 pozwoliłby starszym klientom ją edytować.
      if (entry.dirty || !entry.vault.startsWith("v1.") || !store.isLocked(id) || hasVaultFiles(entry.content.files)) continue;
      try {
        const token = await encryptNoteStringV2(s.key, JSON.stringify(entry.content), id, s.sessionEpoch);
        // Przegląd V-3 (M-2): podczas szyfrowania notatkę mogła zmienić edycja albo zdalne urządzenie.
        // Zapisujemy tylko, gdy wpis w cache jest ten sam, niebrudny, a dokument nadal ma poprzedni szyfrogram (CAS).
        if (s.cache.get(id) !== entry || entry.dirty || store.getVault(id) !== entry.vault) continue;
        if (store.setVault(id, token, false)) s.cache.set(id, { ...entry, vault: token });
      } catch {
        // zostaje v1
      }
    }
  }

  /**
   * Audyt OWASP 2026-12-24: notatki zablokowane przez starszą wersję mają aliasy i pola własne jawnie w dokumencie.
   * Dwa kroki: pierwsze odblokowanie zapisuje je w szyfrogramie z chwilą zapisu (`fieldsAt`), a jawne zostają. Kasuje je
   * dopiero odblokowanie, które widzi je w żetonie z dokumentu, a każde urządzenie z rejestru zgłosiło się po tej chwili.
   * Wcześniej równoległa edycja offline (żeton bez pól) mogła wygrać, a kasowanie i tak obowiązywało — aliasy znikały.
   * Błąd zostawia je na następny raz.
   */
  async function sealLeftoverFields(): Promise<void> {
    if (!s.key || !writeFormatAllowed(PRIVATE_FIELDS_SCHEMA)) return;
    let sealed = false;
    for (const [id, entry] of [...s.cache]) {
      const left = entry.dirty ? null : store.leftoverFields(id);
      const k = s.key;
      if (!left || !k) continue;
      try {
        if (entry.content.fieldsAt !== undefined && fieldsCovered(entry.content.fields, left)) {
          if (store.getVault(id) === entry.vault && othersSeenSince(entry.content.fieldsAt)) { store.dropLeftoverFields(id); sealed = true; }
          continue;
        }
        const content: PrivateContent = { ...entry.content, fields: mergePrivateFields(entry.content.fields, left), fieldsAt: Date.now() };
        const print0 = s.sessionFingerprint;
        const token = await encryptNoteWrite(k, JSON.stringify(content), id, s.sessionEpoch);
        if (!s.sessionStill(k, print0) || s.cache.get(id) !== entry || store.getVault(id) !== entry.vault) continue;
        if (!store.setVault(id, token, false)) continue;
        s.cache.set(id, { ...entry, content, vault: token });
      } catch { /* następne odblokowanie spróbuje ponownie */ }
    }
    if (sealed) scheduleCompaction();
  }

  function scheduleCompaction() {
    if (compactTimer) clearTimeout(compactTimer);
    compactTimer = setTimeout(() => { compactTimer = null; void store.compactPersistence(); }, 1500);
  }

  return { schedule, enqueue, listBlobs, writeNow, flush, decryptOne, ensureDecrypted, decryptAll, migrateToV2, sealLeftoverFields, scheduleCompaction };
}
