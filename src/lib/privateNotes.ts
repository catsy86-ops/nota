import type { Note } from "@/lib/types/note";
import { VAULT_LOCK, withExclusiveLock } from "@/lib/tabLock";
import type { YjsStore } from "@/lib/yjsStore";
import { yjsStore as defaultStore } from "@/lib/yjsStore";
import { versionsStore as defaultVersions, type VersionsStore } from "@/lib/versionsStore";
import { logDiag, logSecurity } from "@/lib/diagnostics";
import { futureFieldsJson, knownContent, parseContent, parseFutureFields, privateMetaOf, type PrivateContent, type PrivateMeta, type RecoveredMark } from "@/lib/private/content";
import { encryptNoteWrite, NOTE_FORMAT_V2_SCHEMA } from "@/lib/private/noteCipher";
import { readThrottle, throttleDelayMs, writeThrottle } from "@/lib/private/throttle";
import { METADATA_IN_CIPHERTEXT_SCHEMA, VAULT_FILES_SCHEMA, writeFormatAllowed } from "@/lib/formatSchema";
import { docWritable, requireFeature, VAULT_FILES_FEATURE } from "@/lib/docFormat";
import { safeMime } from "@/lib/imageStore";
import { comparePin, prevHeaderMeta, readPrevHeaders, readVaultPin, rememberPrevHeader, trimPrevHeaders, withPinnedIter, writeVaultPin } from "@/lib/vaultPin";
import { assertPasskey, registerPasskey } from "@/lib/passkey";
import { MAX_PASSKEYS, unlockWithPasskey as unlockKeyWithPasskey, unwrapRawWithPassword, wrapDataKeyForPasskey, fromB64u, toB64u } from "@/lib/vault";
import { toast } from "@/lib/notify";
import { pluralPl } from "@/lib/plural";
import {
  KDF_ITERATIONS, VaultError, createVault, decryptNoteString, encryptNoteStringV2, isValidMeta,
  unlockWithPassword, unlockWithRecovery, VAULT_VERSION, MAX_EPOCH, type VaultMeta,
  importDataKey, metaFingerprint, retiredMapKey, rewrapRetired, unwrapRawWithRecovery, wrapRetired,
  limitRetired, openRetired, parseRetired, vaultIdOf, unwrapRetired, unwrapRawWithPasswordChecked, RETIRED_TTL_FAILED_MS, RETIRED_TTL_MS, retiredForBackup, type RetiredKey,
} from "@/lib/vault";
import { SKARBIEC } from "@/lib/storage/names";
import { REMOTE_LIMITS } from "@/lib/safeProjection";
import { expiredOrphans, hasVaultFiles, isVaultRecord, manifestRawRefs, MAX_VAULT_FILES_PER_NOTE, mergeVaultManifests, RAW_MAX, VAULT_BLOB_MIME } from "@/lib/vaultBlobRefs";
import type { VaultGcView } from "@/lib/vaultBlobGc";

/**
 * Sesja skarbca i operacje na notatkach prywatnych.
 *
 * Zasada: jawna treść notatki prywatnej istnieje WYŁĄCZNIE w pamięci tego
 * modułu (`cache`), dopóki skarbiec jest odblokowany. Dokument Yjs, IndexedDB,
 * localStorage, backup i synchronizacja dostają tylko szyfrogram. Projekcja
 * notatki prywatnej jest pusta (patrz `yjsStore.plainFromYNote`), więc reszta
 * aplikacji — wyszukiwarka, graf, przegląd, eksport — nie ma czego wyciec.
 * Treść widzi wyłącznie karta (przez `PrivateNoteGate`), po odblokowaniu.
 */

export type { PrivateContent, PrivateMeta } from "@/lib/private/content";
export { NOTE_FORMAT_V2_SCHEMA } from "@/lib/private/noteCipher";
export { throttleDelayMs } from "@/lib/private/throttle";

export type VaultPhase = "none" | "locked" | "unlocked" | "locking";

export interface VaultSnapshot {
  phase: VaultPhase;
  /** Pod kluczem `meta` leży coś, co nie jest poprawnym skarbcem: nie zakładamy nowego, żeby go nie nadpisać. */
  corrupt: boolean;
  /** Rośnie przy każdej zmianie widocznej dla UI (stan, treść w pamięci). */
  version: number;
}

type LockNoteResult =
  | { ok: true }
  | { ok: false; reason: "session-locked" | "missing" | "has-files" | "changed" | "error" };

/** Za dużo prób hasła — odczekaj. */
export class VaultThrottledError extends Error {
  constructor(public readonly retryAt: number) {
    super("vault-throttled");
    this.name = "VaultThrottledError";
  }
}

/**
 * Zmiana hasła przerwana, bo części notatek nie da się odszyfrować starym kluczem. `skipped` — ich id; ponowienie
 * z `{ dropUnreadable: true }` przenosi je do kosza (ze starym szyfrogramem) i przeszyfrowuje resztę.
 */
export class VaultUnreadableError extends Error {
  constructor(public readonly skipped: string[]) {
    super(`Zmiana hasła przerwana: ${skipped.length} ${pluralPl(skipped.length, ["notatki", "notatek", "notatek"])} nie da się odszyfrować tym kluczem. Nic nie zostało zmienione.`);
    this.name = "VaultUnreadableError";
  }
}

interface RekeyOptions {
  withRecovery?: boolean;
  /** Nieczytelne notatki do kosza (szyfrogram zostaje) zamiast przerwania. */
  dropUnreadable?: boolean;
}

/**
 * K2 (wariant minimalny KR-5 z KR-6): co zmiana klucza robi z łańcuchem wycofanych kluczy. Zwykła zmiana hasła
 * działa jak „hasło mogło wyciec”: bez nowego wpisu i bez wpisów `rekey`; zostaje tylko `foreign` (klucz drugiego
 * skarbca, o który użytkownik sam poprosił — nie ma związku ze starym hasłem). Reset kodem awaryjnym (zapomniane
 * hasło to nie wyciek) przepakowuje cały łańcuch i dopisuje stary klucz (`keepRaw`).
 */
interface ChainPolicy {
  keepRekey: boolean;
  /** Surowy stary klucz danych do dopisania; zeruje go wołający. */
  keepRaw?: Uint8Array;
}

const RETIRED_LOCAL_KEY = SKARBIEC.retired;

/** Kopia lokalna łańcucha (§3.1): opakowana bieżącym kluczem, więc po zmianie hasła na innym urządzeniu bezużyteczna. */
function writeRetiredLocal(entries: readonly RetiredKey[]): void {
  try {
    if (entries.length) localStorage.setItem(RETIRED_LOCAL_KEY, JSON.stringify(entries));
    else localStorage.removeItem(RETIRED_LOCAL_KEY);
  } catch { /* bez kopii lokalnej łańcuch żyje tylko w dokumencie */ }
}

const RETIRED_LOCAL_MAX = 8;
const FOREIGN_THROTTLE = SKARBIEC.foreignAttempts;
/** K3 (§3.4): stały limit prób wycofanymi kluczami na odblokowanie, z oddaniem sterowania co 20. */
const RETIRED_ATTEMPTS = 200;
const RETIRED_YIELD_EVERY = 20;
/** Sprzątanie (§3.6): ile surowych wpisów oglądać i ile najwyżej usunąć na odblokowanie. */
const RETIRED_SCAN_MAX = 64;
/**
 * Przegląd poprawek K7, H-1: tyle wpisów o poprawnym kształcie odpakowujemy (z oddawaniem sterowania co 20); dalsze
 * liczą się jako śmieci do sprzątnięcia. Przepełnienia, które blokuje zmianę hasła, już nie ma — o łańcuchu decyduje
 * to, co odpakowuje klucz (najwyżej 3 + 1), a nie liczba podrzuconych wpisów.
 */
const RETIRED_SHAPED_MAX = 4096;
/** Sprzątanie po odblokowaniu: wszystko, co dowodnie nie należy do łańcucha (zły kształt, obcy klucz, nadmiar), w jednej transakcji. */
const RETIRED_CLEAN_MAX = RETIRED_SHAPED_MAX + RETIRED_SCAN_MAX;
/** Wynik `readChain`: łańcuch w limitach (od najnowszego) i klucze mapy do sprzątnięcia. */
type ChainRead = { valid: RetiredKey[]; bad: string[] };

/** Kopia lokalna jako surowa lista (niezaufana — waliduje `parseRetired` i odpakowanie bieżącym kluczem). */
function readRetiredLocal(): unknown[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RETIRED_LOCAL_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.slice(0, RETIRED_LOCAL_MAX) : [];
  } catch { return []; }
}

/** Wycofany klucz otwarty w sesji — tylko w pamięci, czyszczony w `lock()`. */
interface OpenRetired { key: CryptoKey; epoch: number; mapKey: string }

async function sha256Hex(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}


interface Entry {
  /** Szyfrogram, z którego (albo do którego) ta treść pochodzi. */
  vault: string;
  content: PrivateContent;
  /** Są zmiany jeszcze nieszyfrowane do dokumentu. */
  dirty: boolean;
}

interface PrivateNotesOptions {
  /** Liczba iteracji PBKDF2 przy zakładaniu skarbca (testy używają mało). */
  iterations?: number;
  /** Najniższa akceptowana liczba iteracji w metadanych z dokumentu. */
  minIterations?: number;
  /** Opóźnienie zapisu szyfrogramu po edycji. */
  writeDelayMs?: number;
  versions?: VersionsStore;
  now?: () => number;
}

/** K6.3: plik do dodania — bajty już przeczytane; miniatura (WebP) opcjonalna, robi ją interfejs. */
export interface VaultFileInput {
  name: string;
  type: string;
  /** Rozmiar pliku — limity sprawdzane przed czytaniem (przegląd K6.3, L-4). */
  size: number;
  /** `null`: interfejs nie wczytał pliku, bo już po rozmiarze wiadomo, że limit go odrzuci. */
  bytes: Uint8Array | null;
  thumb?: Uint8Array | null;
}

export interface VaultFileReject {
  name: string;
  reason: "too-many" | "empty" | "too-big" | "total-limit" | "storage";
}

export type AddVaultFilesResult =
  | { ok: true; added: number; rejected: VaultFileReject[] }
  | { ok: false; reason: "session-locked" | "missing" | "old-devices" | "doc-format" | "unknown-manifest" | "changed" | "vault-incomplete" };

export function createPrivateNotes(store: YjsStore, opts: PrivateNotesOptions = {}) {
  const iterations = opts.iterations ?? KDF_ITERATIONS;
  const minIterations = opts.minIterations ?? KDF_ITERATIONS;
  const writeDelayMs = opts.writeDelayMs ?? 400;
  const versions = opts.versions ?? defaultVersions;
  const now = opts.now ?? (() => Date.now());

  let key: CryptoKey | null = null;
  let sessionEpoch = 0;
  /** Odcisk metadanych, z którymi odblokowano sesję. Sam `epoch` nie wystarcza: dwa urządzenia zakładające skarbiec offline mają oba epoch 1. */
  let sessionFingerprint = "";
  let locking = false;
  /** Trwa zmiana hasła: nowa notatka dostałaby szyfrogram pod klucz, który zaraz zniknie. */
  let rekeying = false;
  /** Trwa własny, synchroniczny zapis nowych metadanych w `rekeyInner` — obserwator nie blokuje wtedy sesji (K0 cz. 4). */
  let ownMetaWrite = false;
  /** Rośnie przy każdej blokadzie — zmiana hasła, w trakcie której zablokowano skarbiec, nie otwiera go z powrotem (K7, L-1). */
  let lockGen = 0;
  let version = 0;
  let snapshot: VaultSnapshot = { phase: "none", corrupt: false, version: 0 };
  const cache = new Map<string, Entry>();
  /** Id notatek, których szyfrogramu nie da się odszyfrować tym kluczem. */
  const failed = new Set<string>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** K6.3 (§4.6): bloby usuniętych plików — przy najbliższym zapisie wypadają też z jawnego `vaultBlobs`. */
  const removedBlobs = new Map<string, Set<string>>();
  const decrypting = new Map<string, Promise<void>>();
  const listeners = new Set<() => void>();
  let chain: Promise<void> = Promise.resolve();
  let compactTimer: ReturnType<typeof setTimeout> | null = null;

  let rejectedMetaLogged = false;

  // K3: wycofane klucze tej sesji (§3.4). `retiredView` — surowe wpisy z chwili wczytania (wykrywanie zmiany).
  // Limit prób odnawia tylko wpis, którego ta sesja jeszcze nie widziała (przegląd K3, M-1): usunięcie i ponowne
  // dopisanie tego samego wpisu przez kogoś z kodem synchronizacji nie daje nowych 200 prób.
  let retiredKeys: OpenRetired[] = [];
  let retiredView = new Map<string, unknown>();
  const seenRetired = new Set<string>();
  let retiredBudget = RETIRED_ATTEMPTS;
  let retiredTries = 0;
  let retiredLogged = false;
  let budgetLogged = false;
  /** `<SHA-256 z id i żetonu>:<klucz mapy>` — para, której ten wycofany klucz nie otworzył. */
  const retiredMiss = new Set<string>();
  /** Ostatni skrót żetonu na notatkę — ten sam żeton (do 5 MB) nie jest haszowany przy każdym ponowieniu (L-6). */
  const tokenTags = new Map<string, { token: string; tag: string }>();
  let retryRun: Promise<void> | null = null;
  /** K4: nagłówki, o których komunikat „był inny skarbiec” już się pokazał w tej karcie. */
  const offeredFps = new Set<string>();
  let retryAgain = false;
  let retiredChain: Promise<unknown> = Promise.resolve();
  let recoveredCount = 0;
  let recoveredTimer: ReturnType<typeof setTimeout> | null = null;
  const fingerprint = (m: VaultMeta) => [m.epoch, m.salt, m.wrapped, m.check].join("|");

  function meta(): VaultMeta | null {
    const m = store.getVaultMeta();
    if (isValidMeta(m)) { rejectedMetaLogged = false; return m; }
    // Coś jest pod kluczem skarbca, ale to nie są poprawne metadane (peer/plik/uszkodzenie).
    if (m !== undefined && m !== null && !rejectedMetaLogged) {
      rejectedMetaLogged = true;
      logSecurity("vault-meta-rejected", "metadane skarbca z dokumentu mają zły kształt lub parametry KDF");
    }
    return null;
  }

  function phase(): VaultPhase {
    if (key) return locking ? "locking" : "unlocked";
    return meta() ? "locked" : "none";
  }

  function isCorrupt(): boolean {
    const raw = store.getVaultMeta();
    return raw !== undefined && raw !== null && !isValidMeta(raw);
  }

  function emit() {
    version++;
    snapshot = { phase: phase(), corrupt: isCorrupt(), version };
    listeners.forEach((l) => l());
  }
  snapshot = { phase: phase(), corrupt: isCorrupt(), version };

  // Metadane zmienione z zewnątrz (sync): pojawił się skarbiec albo hasło zmieniono na innym urządzeniu.
  // Porównujemy cały odcisk (sól, klucz opakowany, kod sprawdzający), nie tylko epoch — przy równoległym
  // zakładaniu skarbca offline oba urządzenia mają epoch 1, a klucz tego przegranego przestałby pasować.
  store.observeVaultMeta(() => {
    if (ownMetaWrite) return;
    const m = meta();
    if (key && (!m || m.epoch !== sessionEpoch || (sessionFingerprint !== "" && fingerprint(m) !== sessionFingerprint))) void lock();
    else {
      emit();
      // K3 (§3.4 pkt 5): nowy albo zmieniony wpis `retired:*` przy tych samych metadanych — ponów odczyt `failed`.
      // W trakcie wczytywania każda zmiana daje kolejny obieg: `retiredView` jest jeszcze sprzed niej, a wpis
      // usunięty i dopisany z tą samą wartością wyglądałby na niezmieniony.
      if (key && !locking && (retryRun || retiredChanged())) void reloadRetiredAndRetry();
    }
  });

  // Historia wersji trzyma jawny tekst, więc dla notatek prywatnych jej po prostu nie ma.
  versions.setBlocker((id) => store.isLocked(id));

  store.setLockedWriteSink((id, fields) => {
    if (fields.images?.length || fields.attachments?.length) {
      logDiag("warn", "privateNotes", "files are not allowed in a private note — dropped");
    }
    const entry = cache.get(id);
    if (!key || !entry) {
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
    cache.set(id, { ...entry, content: next, dirty: true });
    schedule(id);
    emit();
    return true;
  });

  function schedule(id: string) {
    const t = timers.get(id);
    if (t) clearTimeout(t);
    timers.set(id, setTimeout(() => { timers.delete(id); void writeNow(id); }, writeDelayMs));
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
    if (drop) { for (const r of removedBlobs.get(id) ?? []) drop.add(r); removedBlobs.delete(id); }
    if (store.addVaultBlobs(id, refs, token, drop) && restored) logSecurity("vault-blobs-restored", `notatka ${id}`);
  }

  /** Manifest żetonu z dokumentu, gdy różni się od tego, na którym oparto edycję; `undefined` — brak albo nieczytelny. */
  async function remoteManifest(id: string, base: string, k: CryptoKey): Promise<unknown> {
    const doc = store.getVault(id);
    if (!doc || doc === base || doc.length > REMOTE_LIMITS.vault) return undefined;
    try { return parseContent(await decryptNoteString(k, doc, id, sessionEpoch)).files; } catch { return undefined; }
  }

  /**
   * Ta sama sesja co przed `await`: klucz, brak blokady, nagłówek w dokumencie wciąż ten, z którym odblokowano.
   * `duringLock`: zapis oczekujących zmian w trakcie blokady (`lock()` ustawia `locking` i dopiero robi `flush`) — klucz
   * jeszcze jest ważny, więc zapis ma przejść; bez tego blokada skarbca gubiła niezapisane zmiany (e2e „2.2”).
   */
  function sessionStill(k: CryptoKey, print0: string, duringLock = false): boolean {
    const m = meta();
    return key === k && (duringLock || !locking) && sessionFingerprint === print0 && !!m && fingerprint(m) === print0;
  }

  function writeNow(id: string): Promise<void> {
    return enqueue(async () => {
      const k = key;
      const entry = cache.get(id);
      if (!k || !entry || !entry.dirty) return;
      // Przegląd K6.2, M-3: inne urządzenie mogło w międzyczasie dodać plik — jego wpis (z kluczem) dołączamy, zanim
      // nasz zapis „ostatni wygrywa” zastąpi tamten żeton.
      const remoteFiles = await remoteManifest(id, entry.vault, k);
      const merged = remoteFiles === undefined ? null : mergeVaultManifests(entry.content.files, remoteFiles);
      const content = merged ? { ...entry.content, files: merged } : entry.content;
      const print0 = sessionFingerprint;
      const token = await encryptNoteWrite(k, JSON.stringify(content), id, sessionEpoch);
      const current = cache.get(id);
      if (!current || !store.isLocked(id)) return;
      // Przegląd poprawek K7, M-2: klucz albo nagłówek zmienił się w trakcie szyfrowania — żeton pod starym kluczem
      // nadpisałby notatkę czymś nieczytelnym. Zostaje „brudna”; zapis ponowi się z bieżącym kluczem.
      // Przegląd 2026-11-30 (K8): ponowienie tylko, gdy sesja poszła dalej (nowy klucz albo własny nowy nagłówek). Obcy nagłówek
      // przy tym samym kluczu ponawiałby się bez końca — wpis zostaje „brudny”, a decyzję (blokada) podejmuje obserwator meta.
      if (!sessionStill(k, print0, true)) { if (key && (key !== k || sessionFingerprint !== print0)) schedule(id); return; }
      // Przegląd K6.2: żeton i `vaultBlobs` w jednej transakcji — drugie urządzenie nie zobaczy manifestu bez listy blobów.
      store.doc.transact(() => {
        store.setVault(id, token);
        listBlobs(id, content, token, false);
      });
      // Zmiana w trakcie szyfrowania zostaje „brudna” — kolejny zapis ją zabierze (z dołączonymi zdalnymi wpisami).
      const stillSame = current.content === entry.content;
      const later = merged && !stillSame ? mergeVaultManifests(current.content.files, merged) : null;
      const nextContent = stillSame ? content : later ? { ...current.content, files: later } : current.content;
      cache.set(id, { ...current, content: nextContent, vault: token, dirty: !stillSame });
      if (!stillSame) schedule(id);
    });
  }

  /** Zapisuje wszystkie oczekujące zmiany (przed blokadą, zmianą hasła, backupem). */
  async function flush(): Promise<void> {
    for (const [id, t] of timers) { clearTimeout(t); timers.delete(id); }
    for (const [id, e] of [...cache]) if (e.dirty) await writeNow(id);
    await chain;
  }

  async function decryptOne(id: string, token: string): Promise<void> {
    const k = key;
    if (!k) return;
    try {
      const plain = await decryptNoteString(k, token, id, sessionEpoch);
      if (key !== k) return; // skarbiec zablokowany w trakcie
      const existing = cache.get(id);
      if (existing?.dirty) return; // lokalna, niezapisana edycja ma pierwszeństwo (LWW)
      const content = parseContent(plain);
      const before = existing ? manifestRawRefs(existing.content.files) : [];
      cache.set(id, { vault: token, content, dirty: false });
      failed.delete(id);
      listBlobs(id, content, token, true);
      // Przegląd K7, L-6: plik, który wypadł z manifestu (podstawiony starszy żeton, edycja z innego urządzenia), dostaje
      // pełną karencję od teraz — inaczej odśmiecanie skasowałoby go od razu, bo liczy ją od dodania pliku.
      const after = new Set(manifestRawRefs(content.files));
      const lost = before.filter((r) => !after.has(r));
      if (lost.length) void store.images.touch(lost);
    } catch (err) {
      if (key !== k) return;
      const late = await tryRetired(id, token, k);
      if (key !== k) return;
      if (late && adoptRecovered(id, token, late, k)) return;
      failed.add(id);
      cache.delete(id);
      // Przegląd K7, L-4: `SyntaxError` z `JSON.parse` cytuje odszyfrowany tekst — w dzienniku tylko kod albo nazwa błędu.
      logDiag("warn", "privateNotes", "cannot decrypt a private note", err instanceof VaultError ? err.code : err instanceof Error ? err.name : "error");
    }
  }

  // ── K3: odzysk spóźnionego zapisu (§3.4) ─────────────────────────────────────

  /**
   * Treść żetonu odczytana wycofanym kluczem albo `null`. Próby po kolei (osobny łańcuch), najwyżej
   * `RETIRED_ATTEMPTS` na odblokowanie — liczbę notatek kontroluje każdy, kto zna kod synchronizacji.
   */
  function tryRetired(id: string, token: string, k: CryptoKey): Promise<{ json: string; epoch: number } | null> {
    if (!retiredKeys.length || token.length > REMOTE_LIMITS.vault) return Promise.resolve(null);
    const run = retiredChain.then(async () => {
      if (key !== k || !retiredKeys.length) return null;
      // Przegląd K3, L-6: najpierw limit, potem praca (skrót żetonu do 5 MB też kosztuje).
      if (retiredBudget <= 0) { logBudget(); return null; }
      const tag = await tokenTag(id, token);
      for (const r of retiredKeys) {
        const miss = `${tag}:${r.mapKey}`;
        if (retiredMiss.has(miss)) continue;
        if (retiredBudget <= 0) { logBudget(); return null; }
        retiredBudget--;
        if (++retiredTries % RETIRED_YIELD_EVERY === 0) await new Promise((res) => setTimeout(res, 0));
        if (key !== k) return null;
        try { return { json: await decryptNoteString(r.key, token, id, r.epoch), epoch: r.epoch }; } catch { retiredMiss.add(miss); }
      }
      return null;
    });
    retiredChain = run.then(() => undefined, () => undefined);
    return run;
  }

  function logBudget() {
    if (budgetLogged) return;
    budgetLogged = true;
    logSecurity("vault-retired-rejected", `limit prób starymi kluczami (${RETIRED_ATTEMPTS}) wyczerpany w tej sesji`);
  }

  async function tokenTag(id: string, token: string): Promise<string> {
    const known = tokenTags.get(id);
    if (known?.token === token) return known.tag;
    const tag = await sha256Hex(`${id}\n${token}`);
    tokenTags.set(id, { token, tag });
    return tag;
  }

  /** Odczytana starym kluczem: do pamięci ze znacznikiem, wpis w dzienniku za każdym razem i przeszyfrowanie z CAS. */
  function adoptRecovered(id: string, token: string, late: { json: string; epoch: number }, k: CryptoKey): boolean {
    let parsed: PrivateContent;
    try { parsed = parseContent(late.json); } catch { return false; }
    // Przegląd K3, L-1: odzysk trwa (kolejka, limit) — w tym czasie dokument mógł dostać nowszy żeton. Stary nie
    // wchodzi wtedy do pamięci: edycja nadpisałaby nim nowszą treść.
    if (store.getVault(id) !== token) return true;
    logSecurity("vault-late-write-recovered", `notatka ${id}`);
    if (cache.get(id)?.dirty) return true;
    const content: PrivateContent = { ...parsed, recovered: { at: now(), epoch: late.epoch } };
    cache.set(id, { vault: token, content, dirty: false });
    failed.delete(id);
    listBlobs(id, content, token, true);
    noteRecovered();
    void rewriteRecovered(id, token, content, k);
    return true;
  }

  /**
   * Przeszyfrowanie odzyskanej notatki bieżącym kluczem (wymaganie 5): tylko gdy dokument ma nadal ten sam żeton,
   * notatka jest prywatna, sesja ta sama (klucz, epoka, odcisk) i nic nie blokuje ani nie zmienia hasła. Bez
   * `updatedAt` — odzysk nie jest edycją. Warunek niespełniony → nic; następna obserwacja spróbuje ponownie.
   */
  function rewriteRecovered(id: string, token: string, content: PrivateContent, k: CryptoKey): Promise<void> {
    return enqueue(async () => {
      const epoch0 = sessionEpoch;
      const print0 = sessionFingerprint;
      const cur = cache.get(id);
      if (key !== k || locking || rekeying || !cur || cur.content !== content || cur.dirty) return;
      const next = await encryptNoteWrite(k, JSON.stringify(content), id, epoch0);
      if (key !== k || locking || rekeying || sessionEpoch !== epoch0 || sessionFingerprint !== print0) return;
      if (cache.get(id) !== cur || store.getVault(id) !== token || !store.isLocked(id)) return;
      if (store.setVault(id, next, false)) cache.set(id, { ...cur, vault: next });
    });
  }

  function noteRecovered() {
    recoveredCount++;
    if (recoveredTimer) return;
    recoveredTimer = setTimeout(() => {
      const n = recoveredCount;
      recoveredCount = 0;
      recoveredTimer = null;
      toast.info(`Odzyskano ${n} ${pluralPl(n, ["notatkę", "notatki", "notatek"])} zapisanych starym hasłem`, { description: "Są oznaczone na karcie — sprawdź ich treść i potwierdź." });
    }, 300);
  }

  /** Czy surowe wpisy `retired:*` różnią się od wczytanych (klucze albo wartości — Y.Map zwraca tę samą referencję). */
  function retiredChanged(): boolean {
    const current = store.getRetiredEntries();
    return current.length !== retiredView.size || current.some(([k, v]) => retiredView.get(k) !== v);
  }

  /**
   * Łańcuch do odczytu i zapisu (przegląd K7, M-1 i H-1): wpisy o poprawnym kształcie odpakowujemy bieżącym kluczem (do
   * `RETIRED_SHAPED_MAX`, z oddawaniem sterowania), bo tylko klucz rozróżnia prawdziwe od podrzuconych; potem limity
   * (`limitRetired`: 3 `rekey` + 1 `foreign`). Śmieci nie wypchną prawdziwych wpisów ani nie zablokują zmiany hasła.
   * `bad` — do sprzątnięcia: nadmiar ponad limit, obcy klucz, zły kształt (do `RETIRED_CLEAN_MAX`).
   * Każdy wpis parsowany i odpakowywany raz (przegląd 2026-11-30, K8).
   */
  async function readChain(k: CryptoKey, fp: string, raw: readonly (readonly [string, unknown])[] = store.getRetiredEntries()): Promise<ChainRead> {
    const shaped: (readonly [string, RetiredKey])[] = [];
    const junk: string[] = [];
    for (const [mk, v] of raw) {
      const e = parseRetired(mk, v, fp);
      if (e) shaped.push([mk, e]);
      else junk.push(mk);
    }
    const opened: RetiredKey[] = [];
    const strangers: string[] = [];
    let n = 0;
    for (const [mk, e] of shaped) {
      if (n >= RETIRED_SHAPED_MAX) { strangers.push(mk); continue; }
      if (++n % RETIRED_YIELD_EVERY === 0) await new Promise((res) => setTimeout(res, 0));
      try { (await unwrapRetired(k, e)).fill(0); opened.push(e); } catch { strangers.push(mk); }
    }
    const { kept, dropped } = limitRetired(opened);
    return { valid: kept, bad: [...dropped.map((e) => retiredMapKey(e.epoch, e.fp)), ...strangers, ...junk.slice(0, RETIRED_CLEAN_MAX)] };
  }

  /**
   * Wpisy z kopii lokalnej o poprawnym kształcie, które odpakowuje `k` — bez tych już obecnych w `have` i starszych niż
   * `deadline` (domyślnie 180 dni: inne urządzenie mogło je świadomie usunąć — przegląd poprawek K7, L-1).
   */
  async function localChain(k: CryptoKey, fp: string, have: ReadonlySet<string>, deadline = now() - RETIRED_TTL_FAILED_MS): Promise<RetiredKey[]> {
    const out: RetiredKey[] = [];
    for (const item of readRetiredLocal()) {
      const x = item as Partial<RetiredKey> | null;
      if (!x || typeof x !== "object" || typeof x.epoch !== "number" || typeof x.fp !== "string") continue;
      const mk = retiredMapKey(x.epoch, x.fp);
      if (have.has(mk) || out.some((r) => retiredMapKey(r.epoch, r.fp) === mk)) continue;
      const e = parseRetired(mk, item, fp);
      if (!e || e.retiredAt < deadline) continue;
      try { (await unwrapRetired(k, e)).fill(0); out.push(e); } catch { /* inny klucz — kopia sprzed zmiany hasła */ }
    }
    return out;
  }

  async function loadRetired(): Promise<void> {
    const k = key;
    const m = meta();
    if (!k || !m) return;
    const raw = store.getRetiredEntries();
    const cleaned = await readChain(k, await metaFingerprint(m), raw);
    const ttlFrom = now() - RETIRED_TTL_FAILED_MS;
    const open: OpenRetired[] = [];
    for (const e of cleaned.valid) {
      if (e.retiredAt < ttlFrom) continue;
      try { open.push({ key: await openRetired(k, e), epoch: e.epoch, mapKey: retiredMapKey(e.epoch, e.fp) }); } catch { /* sprawdzony w readChain */ }
    }
    if (key !== k) return;
    if (!retiredLogged && cleaned.bad.length) {
      retiredLogged = true;
      logSecurity("vault-retired-rejected", `pominięte wpisy łańcucha: ${cleaned.bad.length}`);
    }
    retiredView = new Map(raw);
    retiredKeys = open;
    // Nowy klucz (np. reset kodem na innym urządzeniu) może otworzyć notatki, na które poprzednim zabrakło prób.
    const fresh = open.filter((r) => !seenRetired.has(r.mapKey));
    if (fresh.length) {
      for (const r of fresh) seenRetired.add(r.mapKey);
      retiredBudget = RETIRED_ATTEMPTS;
      budgetLogged = false;
    }
  }

  /** Jedno ponowienie naraz; zmiany w trakcie dają jeszcze jedno po nim, nie kolejne równoległe (przegląd K3, M-1). */
  function reloadRetiredAndRetry(): Promise<void> {
    if (retryRun) { retryAgain = true; return retryRun; }
    retryRun = (async () => {
      do {
        retryAgain = false;
        const k = key;
        await loadRetired();
        if (key !== k || !retiredKeys.length || !failed.size) continue;
        for (const id of [...failed]) {
          const token = store.getVault(id);
          if (token && key === k) await decryptOne(id, token);
        }
        emit();
      } while (retryAgain && key);
    })().finally(() => { retryRun = null; });
    return retryRun;
  }

  /**
   * Wygaszanie i sprzątanie łańcucha po odblokowaniu (§3.6): wpisy, które nie przechodzą walidacji albo nie
   * odpakowują się bieżącym kluczem, i wpisy po terminie (90 dni; 180 przy niepustym `failed`) — najwyżej 16, jedna
   * transakcja. Z kopii lokalnej wracają tylko wpisy, które odpakowują się bieżącym kluczem i nie wygasły (C-26).
   */
  async function maintainRetired(): Promise<void> {
    const k = key;
    const m = meta();
    if (!k || !m || locking) return;
    const fp = await metaFingerprint(m);
    const raw = store.getRetiredEntries();
    // Przegląd K3, M-2 i K7, M-1: najpierw wpisy o poprawnym kształcie — śmieci posortowane przed nimi nie wypchną ich z okna.
    const c = await readChain(k, fp, raw);
    const deadline = now() - (failed.size ? RETIRED_TTL_FAILED_MS : RETIRED_TTL_MS);
    const live = c.valid.filter((e) => e.retiredAt >= deadline);
    const expired = c.valid.filter((e) => e.retiredAt < deadline).map((e) => retiredMapKey(e.epoch, e.fp));
    const rawMap = new Map(raw);
    const remove = new Map<string, unknown>();
    for (const mk of [...c.bad, ...expired]) {
      if (remove.size >= RETIRED_CLEAN_MAX) break;
      remove.set(mk, rawMap.get(mk));
    }
    // Kopia lokalna: wpis odpada tylko z jawnego powodu — zły kształt, inny klucz, po terminie albo poza limitem.
    // Wpis nadal obecny w dokumencie też zostaje w kopii, żeby jego usunięcie z dokumentu dało się cofnąć.
    const liveKeys = new Set(live.map((e) => retiredMapKey(e.epoch, e.fp)));
    const local = await localChain(k, fp, liveKeys, deadline);
    const kept = limitRetired([...live, ...local]).kept;
    const add = new Map<string, unknown>();
    for (const e of local) {
      const mk = retiredMapKey(e.epoch, e.fp);
      if (kept.includes(e) && (!rawMap.has(mk) || remove.has(mk))) add.set(mk, e);
    }
    if (key !== k || locking || rekeying) return;
    if (remove.size || add.size) {
      ownMetaWrite = true;
      try { store.updateRetired(remove, add); } finally { ownMetaWrite = false; }
      logDiag("info", "vault", `łańcuch kluczy: usunięte ${remove.size}, przywrócone ${add.size}`);
    }
    writeRetiredLocal(kept);
    if (remove.size || add.size) await reloadRetiredAndRetry();
  }

  // ── K4: drugi skarbiec offline (§3.5 pkt 3) ─────────────────────────────────

  /**
   * Czy pokazać „Na tym urządzeniu był inny skarbiec”: odblokowane, są notatki w `failed` (po zakończonym ponowieniu
   * z K3) i jest poprzedni nagłówek z tego urządzenia, inny niż bieżący i niebędący już w łańcuchu (przegląd K4, L-4).
   * `withRecovery` — czy któryś z nich da się otworzyć kodem awaryjnym.
   */
  async function foreignOffer(): Promise<{ notes: number; withRecovery: boolean; fps: string[] } | null> {
    if (retryRun) await retryRun;
    const m = meta();
    const k = key;
    if (!k || locking || rekeying || !m || !failed.size) return null;
    const headers = await foreignHeaders(k, m);
    if (!headers.length || !failed.size) return null;
    return { notes: failed.size, withRecovery: headers.some((h) => Boolean(h.meta.recovery)), fps: headers.map((h) => h.fp) };
  }

  /** Poprzednie nagłówki z tego urządzenia: bez bieżącego i bez tych, których klucz łańcuch już ma (`rekey` czy `foreign`). */
  async function foreignHeaders(k: CryptoKey, m: VaultMeta): Promise<{ meta: VaultMeta; fp: string }[]> {
    const currentFp = await metaFingerprint(m);
    const chain = await readChain(k, currentFp);
    const inChain = new Set(chain.valid.map((e) => e.fp));
    const out: { meta: VaultMeta; fp: string }[] = [];
    for (const h of readPrevHeaders().sort((a, b) => b.at - a.at)) {
      // Przegląd K7, M-2: nagłówek sprzed zwykłej zmiany hasła TEGO skarbca to nie „inny skarbiec” (KR-5).
      if (h.successor) continue;
      const hm = prevHeaderMeta(h);
      if (!hm) continue;
      const fp = await metaFingerprint(hm);
      if (fp !== currentFp && !inChain.has(fp)) out.push({ meta: hm, fp });
    }
    return out;
  }

  /** Czy klucz otwiera choć jedną notatkę z `failed` (najwyżej 50 prób) — bez tego wpis byłby bezużyteczny (przegląd K4, M-2c). */
  async function opensFailed(dk: CryptoKey, epoch: number): Promise<boolean> {
    let tries = 0;
    for (const id of failed) {
      if (++tries > 50) break;
      const token = store.getVault(id);
      if (!token || token.length > REMOTE_LIMITS.vault) continue;
      try { await decryptNoteString(dk, token, id, epoch); return true; } catch { /* następna */ }
    }
    return false;
  }

  /**
   * Hasło albo kod awaryjny drugiego skarbca → jego klucz danych z **lokalnego** nagłówka (nigdy z dokumentu), wpis
   * `foreign` opakowany bieżącym kluczem w dokumencie i kopii lokalnej, a ścieżka odzysku (K3) czyta jego notatki — także
   * na pozostałych urządzeniach. Osobny licznik prób (C-20). Zwraca, ile notatek z `failed` dało się odczytać.
   */
  function recoverForeign(secret: { password: string } | { recoveryCode: string }): Promise<{ recovered: number }> {
    return withExclusiveLock(VAULT_LOCK, () => recoverForeignLocked(secret));
  }

  async function recoverForeignLocked(secret: { password: string } | { recoveryCode: string }): Promise<{ recovered: number }> {
    const k = key;
    const m = meta();
    if (!k || locking || rekeying || !m) throw new Error("Odblokuj skarbiec");
    const t = readThrottle(FOREIGN_THROTTLE);
    if (t.until > now()) {
      logSecurity("vault-throttled", `drugi skarbiec: blokada prób do ${new Date(t.until).toISOString()}`);
      throw new VaultThrottledError(t.until);
    }
    const print0 = fingerprint(m);
    const currentFp = await metaFingerprint(m);
    const headers = await foreignHeaders(k, m);
    if (!headers.length) throw new Error("Na tym urządzeniu nie ma innego skarbca");
    let found: { raw: Uint8Array; hm: VaultMeta; fp: string } | null = null;
    for (const { meta: hm, fp } of headers) {
      try {
        const raw = "password" in secret
          ? await unwrapRawWithPasswordChecked(hm, secret.password, minIterations)
          : hm.recovery ? await unwrapRawWithRecovery(hm, secret.recoveryCode) : null;
        if (raw) { found = { raw, hm, fp }; break; }
      } catch (err) {
        // Przegląd K4, L-3: nagłówek ze zbyt słabym KDF (albo złym kształtem) nie zasłania kolejnych.
        if (err instanceof VaultError && (err.code === "weak-params" || err.code === "bad-format")) { logDiag("warn", "vault", `drugi skarbiec: nagłówek pominięty (${err.code})`); continue; }
        if (!(err instanceof VaultError) || !["bad-password", "bad-recovery", "decrypt-failed"].includes(err.code)) throw err;
      }
    }
    if (!found) {
      const fails = t.fails + 1;
      logSecurity("vault-unlock-failed", `drugi skarbiec: kolejna nieudana próba z rzędu: ${fails}`);
      writeThrottle({ fails, until: now() + throttleDelayMs(fails) }, FOREIGN_THROTTLE);
      throw new VaultError("password" in secret ? "bad-password" : "bad-recovery");
    }
    writeThrottle(null, FOREIGN_THROTTLE);
    const { raw, hm, fp } = found;
    let entry: RetiredKey;
    try {
      if (!(await opensFailed(await importDataKey(raw), hm.epoch))) {
        throw new Error("Hasło pasuje do tamtego skarbca, ale żadna z nieczytelnych notatek nie jest w nim zapisana — nic nie zmieniono");
      }
      // Przegląd K4, M-1: `retiredAt` z zegara, nie z wpisów dokumentu (nawet poprawnych) — jest w AAD i decyduje
      // o wygaśnięciu; wpis `foreign` jest jeden, więc nie musi być „najnowszy” względem innych.
      entry = await wrapRetired(k, raw, { epoch: hm.epoch, fp, src: "foreign", retiredAt: now() });
    } finally {
      raw.fill(0);
    }
    const mk = retiredMapKey(entry.epoch, entry.fp);
    const cleaned = await readChain(k, currentFp);
    // Jeden wpis `foreign`: poprzedni (innego skarbca) ustępuje nowemu w tej samej transakcji. Klucz z łańcucha
    // (`rekey`) nigdy nie staje się `foreign` — takie nagłówki odpadły w `foreignHeaders`.
    const rawMap = new Map(store.getRetiredEntries());
    const remove = new Map<string, unknown>();
    for (const e of cleaned.valid) {
      const ek = retiredMapKey(e.epoch, e.fp);
      if (e.src === "foreign") remove.set(ek, rawMap.get(ek));
    }
    if (rawMap.has(mk) && !remove.has(mk)) remove.set(mk, rawMap.get(mk));
    const before = failed.size;
    // Przegląd K4, L-1: sprawdzenie i zapis bez `await` między nimi.
    const cur = meta();
    if (key !== k || locking || rekeying || !cur || fingerprint(cur) !== print0) throw new Error("Skarbiec zmienił się w trakcie — spróbuj ponownie");
    let written: boolean;
    ownMetaWrite = true;
    try { written = store.updateRetired(remove, new Map([[mk, entry]])); } finally { ownMetaWrite = false; }
    if (!written) throw new Error("Łańcuch kluczy zmienił się w trakcie — spróbuj ponownie");
    // Kopia lokalna: dotychczasowe wpisy tej epoki zostają (przegląd K7, M-1), ustępuje tylko poprzedni `foreign`.
    const keptDoc = cleaned.valid.filter((e) => !remove.has(retiredMapKey(e.epoch, e.fp)));
    const extraLocal = (await localChain(k, currentFp, new Set([...keptDoc.map((e) => retiredMapKey(e.epoch, e.fp)), mk]))).filter((e) => e.src !== "foreign");
    writeRetiredLocal(limitRetired([...keptDoc, ...extraLocal, entry]).kept);
    // Klucz podany przez użytkownika dostaje pełny limit prób, także gdy ten sam wpis był już w tej sesji (L-5: celowo,
    // za dowodem hasła i licznikiem prób).
    seenRetired.delete(mk);
    await reloadRetiredAndRetry();
    if (key === k && !locking) trimPrevHeaders(failed.size === 0);
    return { recovered: Math.max(0, before - failed.size) };
  }

  /** Znacznik odzysku notatki (do pokazania na karcie) albo `undefined`. */
  function recoveredInfo(id: string): RecoveredMark | undefined {
    return key && !locking ? cache.get(id)?.content.recovered : undefined;
  }

  /** Użytkownik sprawdził odzyskaną notatkę: znacznik znika zwykłym zapisem. */
  function confirmRecovered(id: string): void {
    const entry = cache.get(id);
    if (!key || locking || !entry?.content.recovered) return;
    const { recovered: _r, ...content } = entry.content;
    cache.set(id, { ...entry, content, dirty: true });
    schedule(id);
    emit();
  }

  /** Odszyfrowuje notatkę prywatną do pamięci, jeśli jeszcze nie jest (albo szyfrogram się zmienił). */
  function ensureDecrypted(note: Pick<Note, "id" | "vault">): Promise<void> {
    if (!key || !note.vault) return Promise.resolve();
    const entry = cache.get(note.id);
    if (entry && (entry.vault === note.vault || entry.dirty)) return Promise.resolve();
    const tag = `${note.id}:${note.vault}`;
    const inflight = decrypting.get(tag);
    if (inflight) return inflight;
    const p = decryptOne(note.id, note.vault).then(() => { decrypting.delete(tag); emit(); });
    decrypting.set(tag, p);
    return p;
  }

  async function decryptAll(): Promise<void> {
    await Promise.all(store.lockedNoteIds().map((id) => decryptOne(id, store.getVault(id)!)));
  }

  // ── próby hasła ─────────────────────────────────────────────────────────────

  function checkThrottle() {
    const t = readThrottle();
    if (t.until > now()) {
      logSecurity("vault-throttled", `blokada prób do ${new Date(t.until).toISOString()}`);
      throw new VaultThrottledError(t.until);
    }
  }
  function recordFailure(kind: "vault-unlock-failed" | "vault-recovery-failed" = "vault-unlock-failed") {
    const t = readThrottle();
    const fails = t.fails + 1;
    logSecurity(kind, `kolejna nieudana próba z rzędu: ${fails}`);
    writeThrottle({ fails, until: now() + throttleDelayMs(fails) });
  }
  function recordSuccess() { writeThrottle(null); }

  /** Ile jeszcze trzeba czekać, zanim wolno spróbować ponownie (0 = wolno). */
  function retryInMs(): number {
    return Math.max(0, readThrottle().until - now());
  }

  async function adoptKey(newKey: CryptoKey, epoch: number): Promise<void> {
    key = newKey;
    sessionEpoch = epoch;
    const current = meta();
    sessionFingerprint = current ? fingerprint(current) : "";
    locking = false;
    failed.clear();
    await loadRetired();
    await decryptAll();
    await migrateToV2();
    await maintainRetired();
    emit();
  }

  /**
   * Przegląd V-3, punkt 3: stare szyfrogramy v1, których nikt nie edytował, przechodzą na v2 przy odblokowaniu,
   * ale tylko gdy bramka schematu na to pozwala. Błąd zostawia v1 (następne odblokowanie spróbuje ponownie).
   */
  async function migrateToV2(): Promise<void> {
    if (!key || !writeFormatAllowed(NOTE_FORMAT_V2_SCHEMA)) return;
    for (const [id, entry] of [...cache]) {
      // Przegląd K6.3, N-1: notatka z plikami idzie tylko do v3 (`encryptNoteWrite`) — v2 pozwoliłby starszym klientom ją edytować.
      if (entry.dirty || !entry.vault.startsWith("v1.") || !store.isLocked(id) || hasVaultFiles(entry.content.files)) continue;
      try {
        const token = await encryptNoteStringV2(key, JSON.stringify(entry.content), id, sessionEpoch);
        // Przegląd V-3 (M-2): podczas szyfrowania notatkę mogła zmienić edycja albo zdalne urządzenie.
        // Zapisujemy tylko, gdy wpis w cache jest ten sam, niebrudny, a dokument nadal ma poprzedni szyfrogram (CAS).
        if (cache.get(id) !== entry || entry.dirty || store.getVault(id) !== entry.vault) continue;
        if (store.setVault(id, token, false)) cache.set(id, { ...entry, vault: token });
      } catch {
        // zostaje v1
      }
    }
  }

  // ── cykl życia ──────────────────────────────────────────────────────────────

  /** Pierwsze użycie: zakłada skarbiec. Zwraca kod awaryjny (pokazać raz) albo `null`. */
  async function setup(password: string, { withRecovery = true }: { withRecovery?: boolean } = {}): Promise<{ recoveryCode: string | null }> {
    // Surowa wartość pod kluczem (także zepsuta) blokuje zapis. Inaczej uszkodzone meta zostałyby nadpisane
    // i notatki prywatne straciłyby klucz (przegląd V-4, M-3).
    if (store.getVaultMeta() !== undefined && store.getVaultMeta() !== null) {
      throw new Error(meta() ? "Skarbiec już istnieje — odblokuj go" : "Skarbiec w dokumencie jest uszkodzony — nie nadpisano go");
    }
    const created = await createVault(password, { iterations, withRecovery });
    store.setVaultMeta(created.meta);
    writeVaultPin(created.meta);
    await adoptKey(created.dataKey, created.meta.epoch);
    return { recoveryCode: created.recoveryCode };
  }

  /**
   * K1: metadane do KDF — przy `iter` podmienionym w dokumencie (klucz zgodny z pinem) `iter` z pinu i wpis
   * bezpieczeństwa. Bez tego podmiana dawała fałszywe „złe hasło” i dławienie (P4).
   */
  function kdfMeta(m: VaultMeta): VaultMeta {
    const { meta: fixed, rejected } = withPinnedIter(m);
    if (rejected) logSecurity("vault-meta-rejected", "iter changed in the document without a key change — pinned value used");
    return fixed;
  }

  /** Sama epoka zmieniona przy kluczu z pinu: odmowa przed KDF i bez nabijania licznika prób (K1, przegląd M-1). */
  function refuseEpochOnly(m: VaultMeta): void {
    if (comparePin(readVaultPin(), m) !== "epoch-only") return;
    logSecurity("vault-meta-rejected", "epoch changed in the document without a key change — refused");
    throw new VaultError("bad-format", "Skarbiec w dokumencie ma inny numer epoki niż ten, który zna to urządzenie. Nie odblokowano.");
  }

  async function unlock(password: string): Promise<void> {
    const m0 = meta();
    if (!m0) throw new Error("Brak skarbca");
    const m = kdfMeta(m0);
    refuseEpochOnly(m);
    checkThrottle();
    let k: CryptoKey;
    try {
      k = await unlockWithPassword(m, password, minIterations);
    } catch (err) {
      if (err instanceof VaultError && err.code === "bad-password") recordFailure();
      throw err;
    }
    recordSuccess();
    await adoptVerifiedMeta(k, m, true, true);
  }

  /**
   * Przegląd V-3, W-1: metadane w dokumencie są niezaufane. Przed przyjęciem sprawdzamy lokalny pin:
   * tylko-epoka → odrzucamy (nie da się tego wytłumaczyć zmianą hasła); zmienione opakowanie przy poprawnym
   * haśle → przyjmujemy i informujemy (zwykła zmiana hasła na innym urządzeniu). Po przyjęciu pin się aktualizuje.
   */
  async function adoptVerifiedMeta(k: CryptoKey, m0: VaultMeta, provedSecret: boolean, iterVerified = false): Promise<void> {
    // Przegląd poprawek K7, M-1: w trakcie zmiany hasła w tej karcie odblokowanie dałoby sesję ze starym kluczem.
    if (rekeying) throw new Error("Trwa zmiana hasła skarbca — spróbuj za chwilę");
    // K1: biometria nie liczy KDF, ale pin nie może przyjąć `iter` podmienionego w dokumencie.
    const m = kdfMeta(m0);
    const verdict = comparePin(readVaultPin(), m);
    if (verdict === "epoch-only") {
      logSecurity("vault-meta-rejected", "epoch changed in the document without a key change — refused");
      throw new VaultError("bad-format", "Skarbiec w dokumencie ma inny numer epoki niż ten, który zna to urządzenie. Nie odblokowano.");
    }
    // Biometria dowodzi tylko posiadania klucza, nie hasła. Zmianę w dokumencie przyjmujemy wyłącznie po haśle
    // albo kodzie awaryjnym (przegląd V-4, M-2).
    if (verdict === "changed" && !provedSecret) {
      logSecurity("vault-meta-rejected", "changed meta refused on biometric unlock");
      throw new VaultError("bad-format", "Skarbiec został zmieniony na innym urządzeniu. Odblokuj hasłem, aby przyjąć zmianę.");
    }
    if (verdict === "changed") {
      toast.info("Skarbiec w dokumencie różni się od zapisanego na tym urządzeniu — odblokowano Twoim hasłem");
      // K1: nagłówek z pinu zostaje na odzysk notatek drugiego skarbca (K4) — przed odblokowaniem, nic nie jest wypierane.
      if (!rememberPrevHeader(readVaultPin(), m)) logDiag("warn", "vault", "poprzednie nagłówki skarbca: limit, nowy pominięty");
    }
    await adoptKey(k, m.epoch);
    // Pin przyjmuje `iter` tylko po KDF z hasłem — biometria i kod awaryjny go nie sprawdzają (przegląd M-2).
    writeVaultPin(m, { iterVerified });
    // Blokada w trakcie odblokowania zostawia `failed` niepełne — wtedy bez przycinania (przegląd L-2).
    if (key === k && !locking) trimPrevHeaders(failed.size === 0);
    // K4: podpowiedź, gdzie odzyskać notatki drugiego skarbca (formularz w Ustawieniach).
    if (key === k && failed.size) {
      void foreignOffer().then((o) => {
        // Raz na nagłówek w tej karcie — komunikat nie wraca przy każdym odblokowaniu.
        if (!o || o.fps.every((fp) => offeredFps.has(fp))) return;
        for (const fp of o.fps) offeredFps.add(fp);
        toast.info(`Na tym urządzeniu był inny skarbiec — ${o.notes} ${pluralPl(o.notes, ["notatka czeka", "notatki czekają", "notatek czeka"])} na jego hasło`, { description: "Ustawienia → Prywatne notatki → „Odzyskaj notatki”." });
      });
    }
  }

  /** Czy skarbiec ma zapisany choć jeden passkey (V-4). */
  function hasPasskeys(): boolean {
    return (meta()?.passkeys?.entries.length ?? 0) > 0;
  }

  /**
   * Dodaje odblokowanie biometrią (V-4). Wymaga hasła, bo surowy klucz danych jest dostępny tylko po jego sprawdzeniu.
   * Nowe opakowanie dopisuje się obok istniejących; hasło i kod awaryjny działają dalej. Epoka się nie zmienia.
   */
  async function addPasskey(password: string, userName: string): Promise<void> {
    const m = meta();
    if (!m) throw new Error("Brak skarbca");
    const entries = m.passkeys?.entries ?? [];
    if (entries.length >= MAX_PASSKEYS) throw new Error("Osiągnięto limit odblokowań biometrią");
    // Przegląd V-4, H-1: dwa prompty WebAuthn trwają długo. Jeśli w tym czasie meta się zmieni (np. zmiana hasła
    // z innego urządzenia), zapis cofnąłby skarbiec do starego klucza — notatki nie dałyby się odblokować.
    // Zmiana samej epoki w dokumencie nie jest przyjmowana, także przy zapisie pinu (przegląd V-4).
    if (comparePin(readVaultPin(), m) === "epoch-only") {
      throw new VaultError("bad-format", "Skarbiec w dokumencie ma inny numer epoki niż ten, który zna to urządzenie. Nie dodano biometrii.");
    }
    const startJson = JSON.stringify(m);
    // Przegląd H-1: nowy nagłówek z `iter` potwierdzonym hasłem, nie z dokumentu — inaczej podmieniona wartość
    // trafiałaby do pinu i z powrotem do dokumentu.
    const verified = kdfMeta(m);
    const raw = await unwrapRawWithPassword(verified, password, minIterations);
    try {
      const salt = m.passkeys?.salt ?? toB64u(crypto.getRandomValues(new Uint8Array(32)));
      const { id, prf } = await registerPasskey(userName, fromB64u(salt));
      const wrapped = await wrapDataKeyForPasskey(raw, prf).finally(() => prf.fill(0));
      // Sprawdzenie i zapis bez await między nimi: zdalna zmiana meta nie wejdzie w środku.
      if (JSON.stringify(store.getVaultMeta()) !== startJson) {
        throw new Error("Skarbiec zmienił się w trakcie dodawania biometrii — spróbuj ponownie");
      }
      const next: VaultMeta = { ...verified, passkeys: { salt, entries: [...entries.filter((e) => e.id !== id), { id, wrapped }] } };
      store.setVaultMeta(next);
      writeVaultPin(next);
    } finally {
      raw.fill(0);
    }
  }

  /** Odblokowanie passkeyem (V-4): ten sam pin i migracja co przy haśle. */
  async function unlockWithPasskey(): Promise<void> {
    const m = meta();
    if (!m || !m.passkeys?.entries.length) throw new Error("Brak odblokowania biometrią");
    checkThrottle();
    const { id, prf } = await assertPasskey(m.passkeys.entries.map((e) => e.id), fromB64u(m.passkeys.salt));
    let k: CryptoKey;
    try {
      k = await unlockKeyWithPasskey(m, id, prf);
    } catch (err) {
      recordFailure("vault-unlock-failed");
      throw err;
    } finally {
      prf.fill(0);
    }
    recordSuccess();
    await adoptVerifiedMeta(k, m, false);
  }

  async function unlockWithRecoveryCode(code: string): Promise<void> {
    const m = meta();
    if (!m) throw new Error("Brak skarbca");
    checkThrottle();
    let k: CryptoKey;
    try {
      k = await unlockWithRecovery(m, code);
    } catch (err) {
      if (err instanceof VaultError && err.code === "bad-recovery") recordFailure("vault-recovery-failed");
      throw err;
    }
    recordSuccess();
    await adoptVerifiedMeta(k, m, true);
  }

  /**
   * 2.4: sprawdzenie kodu awaryjnego bez zmiany sesji — tylko przy odblokowanym skarbcu z kodem. Zły kod liczy się
   * do tego samego dławienia co odblokowanie (`recordFailure`); klucz z kodu nie jest nigdzie zachowywany.
   */
  async function verifyRecoveryCode(code: string): Promise<boolean> {
    const m = meta();
    if (!m?.recovery || !key || locking) return false;
    checkThrottle();
    try {
      await unlockWithRecovery(m, code);
    } catch (err) {
      if (err instanceof VaultError && err.code === "bad-recovery") { recordFailure("vault-recovery-failed"); return false; }
      throw err;
    }
    recordSuccess();
    return true;
  }

  /**
   * Blokada: najpierw UI przechodzi na kafle z kłódką (karty odmontowują się i
   * zatwierdzają szkice, póki klucz jeszcze jest), potem zapisujemy oczekujące
   * zmiany i dopiero wtedy klucz oraz jawna treść znikają z pamięci.
   */
  async function lock(): Promise<void> {
    if (!key || locking) return;
    lockGen++;
    locking = true;
    emit();
    await new Promise((r) => setTimeout(r, 40));
    try { await flush(); } catch (err) { logDiag("error", "privateNotes", "flush before lock failed", err); }
    // Przegląd K8 (L): blokada wymuszona obcym nagłówkiem (hasło zmienione na innym urządzeniu) — stary klucz nie może
    // już zapisać, a tekstu jawnego po blokadzie nie trzymamy. Utrata nie może być cicha: dziennik i komunikat.
    const lost = [...cache.values()].filter((e) => e.dirty).length;
    if (lost > 0) {
      logSecurity("vault-lost-edits", `${lost}`);
      toast.warning(`Skarbiec zablokowany — ${lost} ${pluralPl(lost, ["niezapisana zmiana przepadła", "niezapisane zmiany przepadły", "niezapisanych zmian przepadło"])}`, {
        description: "Hasło skarbca zmieniono na innym urządzeniu. Odblokuj nowym hasłem i wpisz zmiany jeszcze raz.",
        duration: 15000,
      });
    }
    key = null;
    locking = false;
    cache.clear();
    failed.clear();
    decrypting.clear();
    removedBlobs.clear();
    for (const [, t] of timers) clearTimeout(t);
    timers.clear();
    clearRetiredSession();
    emit();
  }

  /** Zamknięcie sesji bez `flush` — po zmianie klucza oczekujące zapisy starym kluczem byłyby nieczytelne. */
  function dropSession() {
    key = null;
    locking = false;
    cache.clear();
    failed.clear();
    decrypting.clear();
    for (const [, t] of timers) clearTimeout(t);
    timers.clear();
    clearRetiredSession();
    emit();
  }

  function clearRetiredSession() {
    retiredKeys = [];
    retiredView = new Map();
    seenRetired.clear();
    tokenTags.clear();
    retiredBudget = RETIRED_ATTEMPTS;
    retiredTries = 0;
    retiredLogged = false;
    budgetLogged = false;
    retiredMiss.clear();
  }

  // ── operacje na notatkach ───────────────────────────────────────────────────

  async function lockNote(id: string): Promise<LockNoteResult> {
    const k = key;
    if (!k || locking) return { ok: false, reason: "session-locked" };
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const plain = store.readPlainNote(id);
        if (!plain) return { ok: false, reason: "missing" };
        if (plain.images.length || plain.attachments?.length) return { ok: false, reason: "has-files" };
        const meta = writeFormatAllowed(METADATA_IN_CIPHERTEXT_SCHEMA) ? privateMetaOf(plain) : undefined;
        // Pola z przyszłości zachowane przy zdjęciu blokady wracają do szyfrogramu (znane pola mają pierwszeństwo).
        const future = parseFutureFields(store.getFutureContent(id));
        const content: PrivateContent = { ...future, title: plain.title, content: plain.content, checklist: plain.checklist, labels: plain.labels, ...(meta ? { meta } : {}) };
        const json = JSON.stringify(content);
        const print0 = sessionFingerprint;
        const token = await encryptNoteWrite(k, json, id, sessionEpoch);
        if (!sessionStill(k, print0) || rekeying) return { ok: false, reason: "changed" };
        // Edytor mógł zatwierdzić szkic w trakcie szyfrowania — wtedy powtarzamy.
        const again = store.readPlainNote(id);
        const againMeta = writeFormatAllowed(METADATA_IN_CIPHERTEXT_SCHEMA) && again ? privateMetaOf(again) : undefined;
        if (!again || JSON.stringify({ ...parseFutureFields(store.getFutureContent(id)), title: again.title, content: again.content, checklist: again.checklist, labels: again.labels, ...(againMeta ? { meta: againMeta } : {}) }) !== json) continue;
        if (!store.lockNote(id, token, writeFormatAllowed(METADATA_IN_CIPHERTEXT_SCHEMA))) return { ok: false, reason: "missing" };
        cache.set(id, { vault: token, content, dirty: false });
        listBlobs(id, content, token, false);
        versions.remove(id);
        scheduleCompaction();
        emit();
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
    if (!key || locking) return false;
    const entry = cache.get(id);
    // K3 (przegląd L-3): jawny tekst zgubiłby znacznik odzysku — najpierw „Sprawdzone”.
    if (!entry || entry.content.recovered) return false;
    // K6.2 (§4.6): pliki skarbca nie mają jawnej postaci — zdjęcie blokady zgubiłoby ich klucze (`has-files`).
    if (hasVaultFiles(entry.content.files)) return false;
    const t = timers.get(id);
    if (t) { clearTimeout(t); timers.delete(id); }
    // C-14: pola z przyszłości nie mieszczą się w jawnym modelu — idą do osobnego klucza dokumentu.
    const ok = store.unlockNote(id, { ...entry.content, ...(entry.content.meta ?? {}) }, futureFieldsJson(entry.content));
    cache.delete(id);
    emit();
    return ok;
  }

  /** Kopia notatki prywatnej — zaszyfrowana pod nowym id (AAD!). */
  async function duplicate(id: string): Promise<string | null> {
    const k = key;
    const entry = cache.get(id);
    const original = store.projectNotes().find((n) => n.id === id);
    if (!k || locking || rekeying || !entry || !original) return null;
    const newId = crypto.randomUUID();
    const content: PrivateContent = { ...entry.content, title: entry.content.title ? `${entry.content.title} (kopia)` : "" };
    const print0 = sessionFingerprint;
    const token = await encryptNoteWrite(k, JSON.stringify(content), newId, sessionEpoch);
    if (!sessionStill(k, print0) || rekeying) return null;
    const t = now();
    const { dailyDate: _daily, periodKey: _period, ...rest } = original;
    // §4.6: duplikat dzieli bloby z oryginałem (odśmiecanie liczy odwołania z obu manifestów). Żeton i `vaultBlobs`
    // w jednej transakcji (przegląd K6.3, N-4).
    store.doc.transact(() => {
      store.upsertNote({ ...rest, id: newId, locked: true, vault: token, pinned: false, createdAt: t, updatedAt: t });
      listBlobs(newId, content, token, false);
    });
    cache.set(newId, { vault: token, content, dirty: false });
    emit();
    return newId;
  }

  /**
   * Z-16.1B: szyfrogram notatki z kopii dziennej pod **nowy** id (AAD = id, więc sam szyfrogram nie nadaje się do
   * kopii). Wymaga odblokowanego skarbca z tym samym kluczem; inny klucz albo epoka — `null` (pozycja wyszarzona).
   * `folderId` trafia też do metadanych w szyfrogramie, żeby zdjęcie blokady nie przeniosło kopii do starego folderu.
   */
  async function reencryptCopy(oldId: string, token: string, newId: string, folderId: string): Promise<{ token: string; content: PrivateContent } | null> {
    const k = key;
    if (!k || locking || rekeying) return null;
    const epoch0 = sessionEpoch;
    try {
      const parsed = parseContent(await decryptNoteString(k, token, oldId, sessionEpoch));
      const content: PrivateContent = { ...parsed, meta: { ...parsed.meta, folderId } };
      const next = await encryptNoteWrite(k, JSON.stringify(content), newId, sessionEpoch);
      if (key !== k || sessionEpoch !== epoch0) return null;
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
    const k = key;
    const epoch0 = sessionEpoch;
    return () => !!k && key === k && sessionEpoch === epoch0 && !locking && !rekeying;
  }

  /**
   * Z-16.1B (M3): notatka jawna w kopii dziennej, a prywatna teraz — kopia wraca od razu zaszyfrowana (pod swój nowy id),
   * nigdy jawnie. Bez odblokowanego skarbca albo z plikami (jak `lockNote`) — `null`.
   */
  async function sealCopy(note: Note): Promise<{ token: string; content: PrivateContent } | null> {
    const k = key;
    if (!k || locking || rekeying || note.images.length || note.attachments?.length) return null;
    const epoch0 = sessionEpoch;
    try {
      const meta = writeFormatAllowed(METADATA_IN_CIPHERTEXT_SCHEMA) ? privateMetaOf(note) : undefined;
      const content: PrivateContent = { title: note.title, content: note.content, checklist: note.checklist, labels: note.labels, ...(meta ? { meta } : {}) };
      const token = await encryptNoteWrite(k, JSON.stringify(content), note.id, sessionEpoch);
      if (key !== k || sessionEpoch !== epoch0) return null;
      return { token, content };
    } catch {
      return null;
    }
  }

  /** Po wstawieniu kopii (`reencryptCopy`) — treść od razu w pamięci, bez ponownego odszyfrowania. */
  function adoptCopy(id: string, token: string, content: PrivateContent): void {
    cache.set(id, { vault: token, content, dirty: false });
    // K6.2: kopia ma swój żeton — bloby z manifestu dopisane do jej `vaultBlobs` (wstawiona już do dokumentu).
    listBlobs(id, content, token, false);
    emit();
  }

  /**
   * 2.2: nowa notatka prywatna od pierwszego znaku. Szyfrogram powstaje od razu; w dokumencie
   * leży tylko pusta, zablokowana notatka z tokenem. Dalsze zmiany idą przez `yjsStore.patchNote`
   * (sink zapisu), więc jawny tekst nigdy nie trafia do Yjs.
   */
  async function createNote(initial: Omit<PrivateContent, "meta">): Promise<string | null> {
    const k = key;
    if (!k || locking || rekeying) return null;
    const epoch0 = sessionEpoch;
    const id = crypto.randomUUID();
    const content: PrivateContent = { title: initial.title, content: initial.content, checklist: initial.checklist, labels: initial.labels };
    const token = await encryptNoteWrite(k, JSON.stringify(content), id, sessionEpoch);
    // Skarbiec zablokowany, zmiana hasła tu albo na innym urządzeniu w trakcie szyfrowania — token byłby pod nieaktualny klucz.
    const m = meta();
    if (key !== k || locking || rekeying || sessionEpoch !== epoch0 || !m || (sessionFingerprint !== "" && fingerprint(m) !== sessionFingerprint)) return null;
    const t = now();
    store.upsertNote({ id, title: "", content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null, labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, locked: true, vault: token, createdAt: t, updatedAt: t });
    cache.set(id, { vault: token, content, dirty: false });
    emit();
    return id;
  }

  /**
   * Nowe hasło = nowy klucz danych: wszystkie notatki prywatne są
   * przeszyfrowane i zapisane razem z nowymi metadanymi w jednej transakcji
   * dokumentu. Błąd na dowolnym etapie nie zapisuje niczego. Notatki, których
   * i tak nie dało się odszyfrować (obcy szyfrogram), są zgłaszane w `skipped`.
   */
  /** Treść żetonu odczytana którymś wycofanym kluczem, ze znacznikiem odzysku; `null`, gdy żaden nie pasuje. */
  async function decryptWithAny(keys: readonly OpenRetired[], token: string, id: string): Promise<string | null> {
    if (token.length > REMOTE_LIMITS.vault) return null;
    for (const r of keys) {
      let parsed: PrivateContent;
      try { parsed = parseContent(await decryptNoteString(r.key, token, id, r.epoch)); } catch { continue; }
      logSecurity("vault-late-write-recovered", `notatka ${id}`);
      return JSON.stringify({ ...parsed, recovered: { at: now(), epoch: r.epoch } });
    }
    return null;
  }

  async function rekey(oldKey: CryptoKey, newPassword: string, opts: RekeyOptions, from: VaultMeta, chain: ChainPolicy = { keepRekey: false }, gen0 = lockGen): Promise<{ recoveryCode: string | null; skipped: string[] }> {
    rekeying = true;
    try { return await rekeyInner(oldKey, newPassword, opts, from, chain, gen0); } finally { rekeying = false; }
  }

  async function rekeyInner(oldKey: CryptoKey, newPassword: string, { withRecovery = true, dropUnreadable = false }: RekeyOptions, from: VaultMeta, chain: ChainPolicy, lockGen0: number): Promise<{ recoveryCode: string | null; skipped: string[] }> {
    await flush();
    // Klucz wyprowadzono z `from`; nagłówek zmieniony w międzyczasie (synchronizacja) to nie „nieczytelne notatki”.
    const m = meta();
    if (!m || fingerprint(m) !== fingerprint(from)) throw new Error("Skarbiec zmienił się w trakcie zmiany hasła — spróbuj ponownie");
    const plain = new Map<string, { expected: string; json: string }>();
    const skipped: string[] = [];
    const unreadable = new Map<string, string>();
    // C-1: epoka z nagłówka, nie z sesji — przy resecie kodem awaryjnym sesja nie była odblokowana (`sessionEpoch` = 0).
    let unsafe = 0;
    // K2: łańcuch wycofanych kluczy czytany starym kluczem — przed notatkami, bo z niego czyta też zablokowana sesja.
    const retiredRaw = store.getRetiredEntries();
    const fromFp = await metaFingerprint(m);
    const cleaned = await readChain(oldKey, fromFp, retiredRaw);
    // Przegląd K7, M-1 i poprawek H-1: śmieci (także o poprawnym kształcie) odpadają, prawdziwe wpisy zostają; nowy
    // łańcuch zastępuje cały stary w transakcji, więc zmiana hasła przy okazji sprząta dokument.
    if (cleaned.bad.length) logSecurity("vault-retired-rejected", `pominięte wpisy łańcucha: ${cleaned.bad.length}`);
    // K3 (§3.3 pkt 2): wycofane klucze należą do tych samych metadanych — notatki z nich nie są „nieczytelne”. Sesja
    // zablokowana (reset kodem z ekranu blokady) otwiera je starym kluczem (przegląd K7, L-2).
    let late: OpenRetired[] = key && sessionFingerprint === fingerprint(m) ? retiredKeys : [];
    const ttlFrom = now() - RETIRED_TTL_FAILED_MS;
    if (!late.length && cleaned.valid.length) {
      late = [];
      // Przegląd poprawek K7, L-1: wpisy po terminie (180 dni) nie wracają do użycia, nawet gdy nikt ich nie sprzątnął.
      for (const e of cleaned.valid.filter((x) => x.retiredAt >= ttlFrom)) {
        try { late.push({ key: await openRetired(oldKey, e), epoch: e.epoch, mapKey: retiredMapKey(e.epoch, e.fp) }); } catch { /* sprawdzony w readChain */ }
      }
    }
    for (const id of store.lockedNoteIds()) {
      const token = store.getVault(id)!;
      try { plain.set(id, { expected: token, json: await decryptNoteString(oldKey, token, id, m.epoch) }); } catch {
        const rec = await decryptWithAny(late, token, id);
        if (rec) { plain.set(id, { expected: token, json: rec }); continue; }
        skipped.push(id);
        unreadable.set(id, token);
        // Pominąć wolno tylko obcy szyfrogram v1; v2 i wersja nieznana (C-28) to dane tego skarbca, które nowy klucz by odciął.
        if (!token.startsWith(`${VAULT_VERSION}.`)) unsafe++;
      }
    }
    // Z `dropUnreadable` nieczytelne idą do kosza w tej samej transakcji co nowy klucz (szyfrogram zostaje do pobrania).
    if (!dropUnreadable && (unsafe > 0 || (skipped.length > 0 && plain.size === 0))) throw new VaultUnreadableError(skipped);
    // Epoka ma górną granicę walidacji (K1) — nowy skarbiec ponad nią byłby odrzucony przy odczycie.
    if (m.epoch >= MAX_EPOCH) throw new Error("Osiągnięto limit zmian hasła tego skarbca");
    // K8: ten sam `vid` po zmianie hasła (skarbiec sprzed K8 dostaje nowy) — następca, nie „inny skarbiec”.
    const created = await createVault(newPassword, { iterations, withRecovery, epoch: m.epoch + 1, vid: vaultIdOf(m) });
    const next = new Map<string, { expected: string; vault: string }>();
    for (const [id, p] of plain) next.set(id, { expected: p.expected, vault: await encryptNoteWrite(created.dataKey, p.json, id, created.meta.epoch) });
    // K2: przepakowanie łańcucha nowym kluczem (te same klucze mapy, nowe `iv`). Przegląd K7, M-1: z kopii lokalnej
    // wracają wpisy tej epoki, które ktoś usunął z dokumentu — kopia jest jedyną obroną przed takim usunięciem.
    const docKeys = new Set(cleaned.valid.map((e) => retiredMapKey(e.epoch, e.fp)));
    const chainOld = [...cleaned.valid, ...(await localChain(oldKey, fromFp, docKeys))].filter((e) => e.retiredAt >= ttlFrom);
    const chainNext: RetiredKey[] = [];
    // Decyzja właściciela 2026-11-29 (przegląd K4, M-2): zwykła zmiana hasła nie zachowuje żadnego starego klucza —
    // także `foreign` (drugi skarbiec); reset kodem awaryjnym zachowuje wszystkie (KR-6).
    if (chain.keepRekey) for (const e of limitRetired(chainOld).kept) chainNext.push(await rewrapRetired(oldKey, created.dataKey, e));
    if (chain.keepRaw) {
      // Zegar spóźniony względem urządzenia, które pisało starsze wpisy, nie może wypchnąć właśnie wycofanego klucza z limitu.
      const retiredAt = Math.max(now(), ...chainNext.map((e) => e.retiredAt + 1));
      chainNext.push(await wrapRetired(created.dataKey, chain.keepRaw, { epoch: m.epoch, fp: fromFp, src: "rekey", retiredAt }));
    }
    const chainFinal = limitRetired(chainNext).kept;
    const retired = { expected: new Map(retiredRaw), entries: new Map<string, unknown>(chainFinal.map((e) => [retiredMapKey(e.epoch, e.fp), e])) };
    // Zmiana w trakcie (np. edycja z innego urządzenia albo nowy nagłówek) — przerywamy bez zapisu.
    const fromPrint = fingerprint(from);
    const metaUnchanged = (cur: unknown): boolean => isValidMeta(cur) && fingerprint(cur) === fromPrint;
    ownMetaWrite = true;
    let written: boolean;
    // Przegląd K7, M-3: notatka prywatna dodana w trakcie (druga karta, synchronizacja) nie może zostać pod starym kluczem.
    const known = new Set([...next.keys(), ...skipped]);
    try { written = store.rekeyVault(created.meta, next, metaUnchanged, dropUnreadable ? unreadable : undefined, retired, known); } finally { ownMetaWrite = false; }
    if (!written) throw new Error("Skarbiec lub notatki zmieniły się w trakcie zmiany hasła — spróbuj ponownie");
    writeVaultPin(created.meta);
    writeRetiredLocal(chainFinal);
    // Przegląd K7, L-1: blokada w trakcie (inna karta, auto-blokada) wygrywa — nowy klucz zapisany, sesja zostaje zamknięta.
    // Przegląd poprawek K7, M-1: także gdy w międzyczasie ktoś odblokował starym kluczem — taka sesja pisałaby żetony,
    // których nowy nagłówek nie otworzy; zamykamy ją bez zapisu oczekujących zmian (są pod starym kluczem).
    if (lockGen !== lockGen0) {
      dropSession();
      return { recoveryCode: created.recoveryCode, skipped };
    }
    key = created.dataKey;
    sessionEpoch = created.meta.epoch;
    sessionFingerprint = fingerprint(created.meta);
    locking = false;
    // K3: łańcuch jest już opakowany nowym kluczem — wycofane klucze sesji wczytane od nowa.
    clearRetiredSession();
    await loadRetired();
    for (const [id, n] of next) {
      const e = cache.get(id);
      if (e) cache.set(id, { ...e, vault: n.vault });
      // Odczytana wycofanym kluczem w trakcie zmiany — ma już nowy szyfrogram (ze znacznikiem), odszyfruje się zwykłą drogą.
      else failed.delete(id);
    }
    emit();
    scheduleCompaction();
    return { recoveryCode: created.recoveryCode, skipped };
  }

  // Z-7.1: zmiana klucza pod blokadą wyłączną — dwie karty nie wygenerują dwóch różnych kluczy danych. Nagłówek
  // skarbca (`meta()`) czytany dopiero w blokadzie: druga karta mogła go właśnie zmienić.
  function changePassword(oldPassword: string, newPassword: string, opts: RekeyOptions = {}) {
    // Licznik blokad z chwili wywołania: blokada w czasie czekania na zamek kart i KDF też się liczy (K7, L-1).
    const gen0 = lockGen;
    return withExclusiveLock(VAULT_LOCK, () => changePasswordLocked(oldPassword, newPassword, opts, gen0));
  }

  async function changePasswordLocked(oldPassword: string, newPassword: string, opts: RekeyOptions = {}, gen0 = lockGen) {
    const m = meta();
    if (!m) throw new Error("Brak skarbca");
    checkThrottle();
    let oldKey: CryptoKey;
    refuseEpochOnly(m);
    try { oldKey = await unlockWithPassword(kdfMeta(m), oldPassword, minIterations); } catch (err) {
      if (err instanceof VaultError && err.code === "bad-password") recordFailure();
      throw err;
    }
    recordSuccess();
    keepPrevHeader(m);
    return rekey(oldKey, newPassword, opts, m, { keepRekey: false }, gen0);
  }

  /**
   * Przegląd K7, M-4: zmiana hasła albo reset kodem bez wcześniejszego odblokowania, gdy pin różni się od dokumentu
   * (drugi skarbiec offline), nadpisałaby pin — a z nim nagłówek, z którego K4 odzyskuje notatki przegranego skarbca.
   */
  function keepPrevHeader(m: VaultMeta): void {
    const pin = readVaultPin();
    if (comparePin(pin, kdfMeta(m)) !== "changed") return;
    if (!rememberPrevHeader(pin, kdfMeta(m))) logDiag("warn", "vault", "poprzednie nagłówki skarbca: limit, nowy pominięty");
  }

  /** Nowe hasło za pomocą kodu awaryjnego (zapomniane hasło). */
  function resetPasswordWithRecovery(recoveryCode: string, newPassword: string, opts: RekeyOptions = {}) {
    const gen0 = lockGen;
    return withExclusiveLock(VAULT_LOCK, () => resetPasswordLocked(recoveryCode, newPassword, opts, gen0));
  }

  async function resetPasswordLocked(recoveryCode: string, newPassword: string, opts: RekeyOptions = {}, gen0 = lockGen) {
    const m = meta();
    if (!m) throw new Error("Brak skarbca");
    refuseEpochOnly(m);
    checkThrottle();
    // K2 (KR-6): reset kodem zachowuje stary klucz w łańcuchu — potrzebne surowe bajty, zerowane w `finally`.
    let raw: Uint8Array;
    try { raw = await unwrapRawWithRecovery(m, recoveryCode); } catch (err) {
      if (err instanceof VaultError && err.code === "bad-recovery") recordFailure();
      throw err;
    }
    let result: Awaited<ReturnType<typeof rekey>>;
    try {
      const oldKey = await importDataKey(raw);
      recordSuccess();
      keepPrevHeader(m);
      result = await rekey(oldKey, newPassword, opts, m, { keepRekey: true, keepRaw: raw }, gen0);
    } finally {
      raw.fill(0);
    }
    failed.clear();
    if (key) await decryptAll();
    emit();
    return result;
  }

  /**
   * K6.2 (§4.2): stan dla odśmiecania blobów skarbca. Kasować wolno tylko, gdy skarbiec jest odblokowany (bez
   * blokady i zmiany hasła w toku), `failed` jest puste, a każda notatka prywatna (też w koszu) ma w pamięci
   * odszyfrowany bieżący żeton albo niezapisaną edycję — inaczej manifest jakiejś notatki jest nieznany.
   */
  // ── K6.3: pliki skarbca (§4.2–§4.6) ─────────────────────────────────────────

  /**
   * Dodaje pliki do notatki prywatnej: każdy szyfrowany własnym CEK, blob `NV1` do `imageStore`, wpis do manifestu
   * w szyfrogramie. Bramki (§4.5): wszystkie widziane urządzenia znają format 3 i dokument nie wymaga nowszego.
   * Bloby zapisane przed nieudanym dokończeniem (blokada w trakcie) sprząta odśmiecanie po karencji.
   */
  async function addVaultFiles(id: string, inputs: readonly VaultFileInput[]): Promise<AddVaultFilesResult> {
    const k = key;
    if (!k || locking || rekeying) return { ok: false, reason: "session-locked" };
    const entry = cache.get(id);
    if (!entry || !store.isLocked(id)) return { ok: false, reason: "missing" };
    if (!writeFormatAllowed(VAULT_FILES_SCHEMA)) return { ok: false, reason: "old-devices" };
    if (!docWritable(store.doc, VAULT_FILES_FEATURE)) return { ok: false, reason: "doc-format" };
    // Manifest w nieznanym (nowszym) kształcie — dopisanie tablicy zgubiłoby jego klucze.
    if (entry.content.files !== undefined && !Array.isArray(entry.content.files)) return { ok: false, reason: "unknown-manifest" };
    const [vf, { MAX_ATTACHMENTS_TOTAL_BYTES }] = await Promise.all([import("@/lib/vaultFiles"), import("@/lib/attachments")]);
    // Przegląd K6.3, M-2: wspólny limit z jawnymi załącznikami, liczony po wszystkich notatkach.
    const used = usedFileBytes(vf);
    if (used === null) return { ok: false, reason: "vault-incomplete" };
    const parsed = vf.parseVaultManifest(entry.content.files);
    // N-5: wpisy za `RAW_MAX` surowymi są poza ochroną odśmiecania — nie dopisujemy ponad tę granicę.
    let count = Math.max(parsed.files.length, Array.isArray(entry.content.files) && entry.content.files.length >= RAW_MAX ? MAX_VAULT_FILES_PER_NOTE : 0);
    let total = used;
    const added: Record<string, unknown>[] = [];
    const rejected: VaultFileReject[] = [];
    for (const input of inputs) {
      const name = vf.cleanVaultFileName(input.name) ?? "plik";
      const size = input.bytes ? input.bytes.length : input.size;
      if (count >= MAX_VAULT_FILES_PER_NOTE) { rejected.push({ name, reason: "too-many" }); continue; }
      if (!size) { rejected.push({ name, reason: "empty" }); continue; }
      if (size > vf.MAX_VAULT_FILE_BYTES) { rejected.push({ name, reason: "too-big" }); continue; }
      if (total + size > MAX_ATTACHMENTS_TOTAL_BYTES) { rejected.push({ name, reason: "total-limit" }); continue; }
      if (!input.bytes) { rejected.push({ name, reason: "storage" }); continue; }
      try {
        const file = await vf.encryptVaultFile(input.bytes);
        await store.images.putBytes(file.bytes, VAULT_BLOB_MIME, file.ref);
        const e: Record<string, unknown> = { blob: file.ref, cek: file.cek, name, mime: safeMime(input.type), size: input.bytes.length };
        if (input.thumb?.length) {
          try {
            const t = await vf.encryptVaultFile(input.thumb);
            await store.images.putBytes(t.bytes, VAULT_BLOB_MIME, t.ref);
            e.thumb = { blob: t.ref, cek: t.cek };
          } catch { /* plik bez miniatury */ }
        }
        added.push(e);
        count++;
        total += input.bytes.length;
      } catch (err) {
        logDiag("warn", "privateNotes", `vault file not stored: ${err instanceof Error ? err.name : "error"}`);
        rejected.push({ name, reason: "storage" });
      }
    }
    if (!added.length) return { ok: true, added: 0, rejected };
    const current = cache.get(id);
    if (key !== k || locking || rekeying || !current || !store.isLocked(id)) return { ok: false, reason: "changed" };
    const base = current.content.files;
    if (base !== undefined && !Array.isArray(base)) return { ok: false, reason: "unknown-manifest" };
    requireFeature(store.doc, VAULT_FILES_FEATURE, VAULT_FILES_SCHEMA);
    cache.set(id, { ...current, content: { ...current.content, files: [...(base ?? []), ...added] }, dirty: true });
    emit();
    await writeNow(id);
    return { ok: true, added: added.length, rejected };
  }

  /**
   * Usuwa plik z manifestu (§4.6). Blobu nie kasuje — robi to odśmiecanie (ten sam blob może być w duplikacie);
   * z jawnego `vaultBlobs` wypada przy zapisie. Usuwa wszystkie surowe wpisy z tym `blob`, także pominięte w widoku.
   */
  async function removeVaultFile(id: string, blob: string): Promise<boolean> {
    if (!key || locking || rekeying) return false;
    const entry = cache.get(id);
    const files = entry?.content.files;
    if (!entry || !store.isLocked(id) || !Array.isArray(files)) return false;
    if (!docWritable(store.doc, VAULT_FILES_FEATURE)) return false;
    const keep = files.filter((x) => !(x && typeof x === "object" && (x as Record<string, unknown>).blob === blob));
    if (keep.length === files.length) return false;
    const left = new Set(manifestRawRefs(keep));
    const gone = removedBlobs.get(id) ?? new Set<string>();
    for (const r of manifestRawRefs(files)) if (!left.has(r)) gone.add(r);
    removedBlobs.set(id, gone);
    cache.set(id, { ...entry, content: { ...entry.content, files: keep }, dirty: true });
    emit();
    await writeNow(id);
    return true;
  }

  /**
   * „Cofnij” po usunięciu pliku: wpis wraca do manifestu z pamięci interfejsu (CEK jest tylko tam). Blob został
   * w `imageStore` — odśmiecanie kasuje go dopiero po karencji. Nic nie robi, gdy wpis z tym `blob` już jest.
   */
  async function restoreVaultFile(id: string, entry: unknown): Promise<boolean> {
    if (!key || locking || rekeying || !entry || typeof entry !== "object" || Array.isArray(entry)) return false;
    const current = cache.get(id);
    const files = current?.content.files;
    if (!current || !store.isLocked(id) || (files !== undefined && !Array.isArray(files))) return false;
    if (!docWritable(store.doc, VAULT_FILES_FEATURE)) return false;
    // Przegląd K6.3, L-5: te same reguły co przy dodaniu — poprawny wpis, limit liczby i łączny limit.
    const vf = await import("@/lib/vaultFiles");
    const [restored] = vf.parseVaultManifest([entry]).files;
    if (!restored) return false;
    if (vf.parseVaultManifest(files).files.length >= MAX_VAULT_FILES_PER_NOTE || (files?.length ?? 0) >= RAW_MAX) return false;
    const used = usedFileBytes(vf);
    const { MAX_ATTACHMENTS_TOTAL_BYTES } = await import("@/lib/attachments");
    if (used === null || used + (restored.size ?? vf.MAX_VAULT_FILE_BYTES) > MAX_ATTACHMENTS_TOTAL_BYTES) return false;
    if (cache.get(id) !== current || key === null) return false;
    const refs = manifestRawRefs([entry]);
    if (!refs.length || manifestRawRefs(files).includes(refs[0])) return false;
    const gone = removedBlobs.get(id);
    if (gone) for (const r of refs) gone.delete(r);
    cache.set(id, { ...current, content: { ...current.content, files: [...(files ?? []), entry] }, dirty: true });
    emit();
    await writeNow(id);
    return true;
  }

  /**
   * Odszyfrowany plik albo miniatura jako `Blob` — wyłącznie przez `vaultFileToBlob`/`vaultThumbToBlob` (typ z listy
   * dozwolonej i zgodny z sygnaturą, §4.3). `null`: skarbiec zablokowany, brak wpisu, blob jeszcze nie dotarł
   * z innego urządzenia albo się nie odszyfrował. Treść nie trafia do żadnego magazynu.
   */
  async function readVaultFile(id: string, blob: string, part: "file" | "thumb" = "file"): Promise<Blob | null> {
    const k = key;
    const entry = cache.get(id);
    if (!k || locking || !entry) return null;
    const vf = await import("@/lib/vaultFiles");
    const f = vf.parseVaultManifest(entry.content.files).files.find((x) => x.blob === blob);
    const target = part === "thumb" ? f?.thumb : f;
    if (!f || !target) return null;
    const rec = await store.images.get(target.blob);
    if (!rec || !isVaultRecord(rec)) return null;
    try {
      const plain = await vf.decryptVaultFile(new Uint8Array(rec.bytes), target.cek, { ref: target.blob, size: part === "file" ? f.size : undefined });
      if (key !== k || locking) return null;
      return part === "thumb" ? vf.vaultThumbToBlob(plain) : vf.vaultFileToBlob(f, plain);
    } catch (err) {
      logDiag("warn", "privateNotes", `vault file unreadable: ${err instanceof Error ? err.name : "error"}`);
      return null;
    }
  }

  /**
   * Bloby z jawnego `vaultBlobs` notatki, których nie ma w jej manifeście („plik bez opisu”, §4.2) — tylko do
   * informacji; usuwa je wyłącznie reguła odśmiecania (przegląd K6.2, L-7). Interfejs liczy tylko rekordy skarbca.
   */
  async function vaultOrphans(id: string): Promise<string[]> {
    const entry = cache.get(id);
    if (!key || locking || !entry || entry.vault !== store.getVault(id)) return [];
    const inManifest = new Set(manifestRawRefs(entry.content.files));
    const out: string[] = [];
    // Przegląd K6.3, L-3: tylko lokalne rekordy skarbca — jawne `vaultBlobs` nie może podsunąć komunikatu o cudzym pliku.
    for (const r of store.getVaultBlobs(id)) {
      if (inManifest.has(r)) continue;
      const rec = await store.images.get(r);
      if (rec && isVaultRecord(rec)) out.push(r);
    }
    return out;
  }

  /**
   * Bajty plików do łącznego limitu (przegląd K6.3, M-2): jawne załączniki wszystkich notatek i wpisy manifestów
   * wszystkich notatek prywatnych. `null`, gdy któraś notatka prywatna jest nieodszyfrowana — sumy nie da się policzyć.
   */
  function usedFileBytes(vf: typeof import("@/lib/vaultFiles")): number | null {
    if (failed.size || decrypting.size) return null;
    let sum = 0;
    store.referencedAttachments().forEach((a) => { sum += a.size; });
    for (const id of store.lockedNoteIds()) {
      const e = cache.get(id);
      if (!e) return null;
      sum += vf.vaultFilesTotalBytes(vf.parseVaultManifest(e.content.files).files);
    }
    return sum;
  }

  /** Przegląd K6.2, L-5: ile plików skarbca czeka z odśmiecaniem, bo część notatek jest nieczytelna. */
  function vaultFilesWaiting(): { files: number; notes: number } | null {
    if (!key || locking || !failed.size) return null;
    const refs = new Set<string>();
    for (const id of failed) for (const r of store.getVaultBlobs(id)) refs.add(r);
    return refs.size ? { files: refs.size, notes: failed.size } : null;
  }

  function vaultGcView(): VaultGcView {
    const manifestRefs = new Set<string>();
    const listedRefs = new Set<string>();
    let complete = Boolean(key) && !locking && !rekeying && failed.size === 0 && decrypting.size === 0;
    for (const id of store.lockedNoteIds()) {
      for (const r of store.getVaultBlobs(id)) listedRefs.add(r);
      const e = cache.get(id);
      // Inny żeton w dokumencie niż w pamięci = jego manifest nieznany (także przy niezapisanej edycji, M-3); notatka
      // „sprawdź treść” (K3) mogła stracić manifest przez kogoś ze starym kluczem — do potwierdzenia nic nie kasujemy.
      if (!e || e.vault !== store.getVault(id) || e.content.recovered) { complete = false; continue; }
      for (const r of manifestRawRefs(e.content.files)) manifestRefs.add(r);
    }
    // Niezapisane edycje i notatki usunięte z dokumentu, a wciąż w pamięci (zapis w drodze) — też używane.
    for (const e of cache.values()) for (const r of manifestRawRefs(e.content.files)) manifestRefs.add(r);
    return { mayDelete: complete, manifestRefs, listedRefs };
  }

  /**
   * Przegląd K7, L-7: łańcuch do kopii JSON. Przy odblokowanym skarbcu z tym nagłówkiem — tylko wpisy, które odpakowuje
   * bieżący klucz (śmieci o poprawnym kształcie nie wypchną prawdziwych); inaczej sam kształt (`retiredForBackup`).
   */
  async function backupRetired(m: unknown, entries: readonly (readonly [string, unknown])[]): Promise<Record<string, RetiredKey> | undefined> {
    const k = key;
    if (!k || locking || !isValidMeta(m) || fingerprint(m) !== sessionFingerprint) return retiredForBackup(m, entries);
    const c = await readChain(k, await metaFingerprint(m), entries);
    if (!c.valid.length) return undefined;
    return Object.fromEntries(c.valid.map((e) => [retiredMapKey(e.epoch, e.fp), e]));
  }

  function scheduleCompaction() {
    if (compactTimer) clearTimeout(compactTimer);
    compactTimer = setTimeout(() => { compactTimer = null; void store.compactPersistence(); }, 1500);
  }

  return {
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
    getSnapshot: () => snapshot,
    phase,
    hasVault: () => meta() !== null,
    isUnlocked: () => key !== null && !locking,
    /** Odszyfrowana treść notatki prywatnej (albo `undefined`, gdy zablokowane / nieodszyfrowane). */
    peek: (id: string): PrivateContent | undefined => (key && !locking ? knownContent(cache.get(id)?.content) : undefined),
    peekToken: (id: string): string | undefined => (key && !locking ? cache.get(id)?.vault : undefined),
    isUndecryptable: (id: string) => failed.has(id),
    /** 2.5: liczba notatek prywatnych w dokumencie i tych, których nie da się odszyfrować w tej sesji. */
    stats: () => ({ locked: store.lockedNoteIds().length, undecryptable: failed.size }),
    verifyRecoveryCode,
    /**
     * 1.2: szyfrogram notatki, której nie da się odszyfrować tym kluczem — do pobrania i ręcznego odzysku.
     * Tylko dla takich notatek; to te same bajty, które są w dokumencie i w pełnej kopii (nic jawnego).
     */
    undecryptableToken: (id: string): string | undefined => (failed.has(id) ? store.getVault(id) ?? undefined : undefined),
    hasRecovery: () => Boolean(meta()?.recovery),
    ensureDecrypted,
    /** K6.2: czy notatka ma pliki skarbca (także nieczytelne wpisy manifestu) — wtedy zdjęcie blokady odmawia. */
    hasVaultFiles: (id: string): boolean => (key && !locking ? hasVaultFiles(cache.get(id)?.content.files) : false),
    /**
     * K6.3: surowy manifest plików (niezaufany — czyta go `parseVaultManifest`); notatka bez plików — `[]`;
     * `undefined` — skarbiec zablokowany albo notatka jeszcze nieodszyfrowana.
     */
    vaultFilesOf: (id: string): unknown => {
      const entry = key && !locking ? cache.get(id) : undefined;
      return entry ? (entry.content.files ?? []) : undefined;
    },
    canAddVaultFiles: (): boolean => writeFormatAllowed(VAULT_FILES_SCHEMA) && docWritable(store.doc, VAULT_FILES_FEATURE),
    addVaultFiles, removeVaultFile, restoreVaultFile, readVaultFile, vaultOrphans, vaultFilesWaiting,
    vaultGcView, backupRetired,
    recoveredInfo, confirmRecovered, foreignOffer, recoverForeign,
    setup, unlock, unlockWithRecoveryCode, unlockWithPasskey, addPasskey, hasPasskeys, lock, flush,
    lockNote, removeLock, duplicate, reencryptCopy, sealCopy, copySession, adoptCopy, createNote, changePassword, resetPasswordWithRecovery,
    retryInMs,
  };
}

export type PrivateNotes = ReturnType<typeof createPrivateNotes>;

export const privateNotes = createPrivateNotes(defaultStore);

// Schowanie strony (przełączenie aplikacji na telefonie, zamknięcie karty): edycja notatki prywatnej czeka w pamięci
// `writeDelayMs` i na szyfrowanie, a zwykłe notatki są w dokumencie od razu. Zapisujemy ją przy schowaniu, zanim
// przeglądarka zamrozi albo zamknie stronę. Zablokowany skarbiec — `flush` nic nie robi.
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void privateNotes.flush();
  });
  window.addEventListener("pagehide", () => { void privateNotes.flush(); });
}
