import type { YjsStore } from "@/lib/yjsStore";
import { yjsStore as defaultStore } from "@/lib/yjsStore";
import { versionsStore as defaultVersions } from "@/lib/versionsStore";
import { knownContent, type PrivateContent } from "@/lib/private/content";
import { othersSeenSince, VAULT_FILES_SCHEMA, writeFormatAllowed } from "@/lib/formatSchema";
import { docWritable, VAULT_FILES_FEATURE } from "@/lib/docFormat";
import { KDF_ITERATIONS } from "@/lib/vault";
import { isVaultRecord, hasVaultFiles } from "@/lib/vaultBlobRefs";
import { createVaultSession } from "@/lib/private/session";
import { createVaultFileOps, srcOf } from "@/lib/private/vaultFileOps";
import { createNoteOps } from "@/lib/private/noteOps";
import { createContentIO } from "@/lib/private/contentIO";
import { createRecovery } from "@/lib/private/recovery";
import { createForeign } from "@/lib/private/foreign";
import { createLifecycle } from "@/lib/private/lifecycle";
import { createRekey } from "@/lib/private/rekey";
import { storeHeaderState } from "@/lib/private/headerState";
import type { RepairCandidate, RepairPlan, RepairSecret } from "@/lib/private/repairPlan";
import type { PrivateNotesOptions } from "@/lib/private/types";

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

export type { PrivateContent } from "@/lib/private/content";
export { throttleDelayMs } from "@/lib/private/throttle";
export { VaultThrottledError, VaultUnreadableError } from "@/lib/private/types";
export type { RepairCandidate, RepairPlan, RepairSecret } from "@/lib/private/repairPlan";
export type { RepairPreview, RepairResult } from "@/lib/private/repair";
export type { VaultFileReject, VaultPhase, VaultSnapshot } from "@/lib/private/types";


export function createPrivateNotes(store: YjsStore, opts: PrivateNotesOptions = {}) {
  const iterations = opts.iterations ?? KDF_ITERATIONS;
  const minIterations = opts.minIterations ?? KDF_ITERATIONS;
  const writeDelayMs = opts.writeDelayMs ?? 400;
  const versions = opts.versions ?? defaultVersions;
  const now = opts.now ?? (() => Date.now());

  const s = createVaultSession(store);

  s.snapshot = { phase: s.phase(), corrupt: s.isCorrupt(), version: s.version };

  // Metadane zmienione z zewnątrz (sync): pojawił się skarbiec albo hasło zmieniono na innym urządzeniu.
  // Porównujemy cały odcisk (sól, klucz opakowany, kod sprawdzający), nie tylko epoch — przy równoległym
  // zakładaniu skarbca offline oba urządzenia mają epoch 1, a klucz tego przegranego przestałby pasować.
  // `lock`, `retrying` i reszta powstają niżej (fabryki) — wolno, bo `observe` nie wywołuje obserwatora od razu.
  store.observeVaultMeta(() => {
    if (s.ownMetaWrite) return;
    const m = s.meta();
    if (s.key && (!m || m.epoch !== s.sessionEpoch || (s.sessionFingerprint !== "" && s.fingerprint(m) !== s.sessionFingerprint))) void lock();
    else {
      s.emit();
      // K3 (§3.4 pkt 5): nowy albo zmieniony wpis `retired:*` przy tych samych metadanych — ponów odczyt `failed`.
      // W trakcie wczytywania każda zmiana daje kolejny obieg: `retiredView` jest jeszcze sprzed niej, a wpis
      // usunięty i dopisany z tą samą wartością wyglądałby na niezmieniony.
      if (s.key && !s.locking && (retrying() || retiredChanged())) void reloadRetiredAndRetry();
    }
  });

  // Historia wersji trzyma jawny tekst, więc dla notatek prywatnych jej po prostu nie ma.
  versions.setBlocker((id) => store.isLocked(id));
  // Moduły nie importują się nawzajem: zależność w obie strony (zapis ↔ odzysk) idzie przez leniwe strzałki.
  const { schedule, enqueue, listBlobs, writeNow, flush, decryptOne, ensureDecrypted, decryptAll, migrateToV2, sealLeftoverFields, scheduleCompaction } = createContentIO(s, store, {
    writeDelayMs,
    now,
    tryRetired: (id, token, k) => tryRetired(id, token, k),
    adoptRecovered: (id, token, late, k) => adoptRecovered(id, token, late, k),
  });
  const {
    openKeys, retrying, forgetSeen, tryRetired, adoptRecovered, retiredChanged, readChain, localChain, loadRetired,
    reloadRetiredAndRetry, maintainRetired, clearRetiredSession, recoveredInfo, confirmRecovered,
  } = createRecovery(s, store, { now, enqueue, listBlobs, decryptOne, schedule });

  const { offeredFps, foreignOffer, recoverForeign } = createForeign(s, store, { now, minIterations, readChain, localChain, retrying, forgetSeen, reloadRetiredAndRetry });

  const {
    checkThrottle, recordFailure, recordSuccess, retryInMs, setup, unlock, hasPasskeys, passkeyCount, addPasskey, removePasskeys, unlockWithPasskey,
    unlockWithRecoveryCode, verifyRecoveryCode, lock, dropSession,
  } = createLifecycle(s, store, {
    iterations, minIterations, now, loadRetired, decryptAll, migrateToV2, sealLeftoverFields, sealLeftoverFiles: () => sealLeftoverFiles(), maintainRetired, flush, clearRetiredSession, foreignOffer, offeredFps,
  });

  const { lockNote, removeLock, duplicate, reencryptCopy, copySession, sealCopy, adoptCopy, createNote } = createNoteOps(s, store, { versions, now, listBlobs, scheduleCompaction });

  const { changePassword, resetPasswordWithRecovery, backupRetired } = createRekey(s, store, {
    iterations, minIterations, now, flush, decryptAll, scheduleCompaction, readChain, localChain, openKeys, loadRetired,
    clearRetiredSession, dropSession, checkThrottle, recordFailure, recordSuccess,
  });

  // SK2: naprawa zdarza się raz na nigdy, więc jej kod dochodzi dopiero przy użyciu (budżet startowego JS).
  const repair = () => import("@/lib/private/repair").then((m) => m.createRepair(s, store, { minIterations, snapshotEnv: opts.snapshotEnv, checkThrottle, recordFailure }));

  const { addVaultFiles, removeVaultFile, restoreVaultFile, readVaultFile, vaultOrphans, vaultFilesWaiting, vaultGcView } =
    createVaultFileOps(s, store, { writeNow, scheduleCompaction });
  const canAddVaultFiles = (): boolean => writeFormatAllowed(VAULT_FILES_SCHEMA) && docWritable(store.doc, VAULT_FILES_FEATURE);
  // 2.4a: zdarza się raz na nigdy, więc kod dochodzi dopiero, gdy są jawne pliki (budżet startowego JS).
  const sealLeftoverFiles = async () => {
    if (!store.lockedNoteIds().some((id) => store.leftoverFiles(id))) return;
    await (await import("@/lib/private/leftoverFiles")).sealLeftoverFiles(s, store, { addVaultFiles, canAddVaultFiles, scheduleCompaction, othersSeenSince, isVaultRecord, srcOf });
  };

  return {
    subscribe(l: () => void) { s.listeners.add(l); return () => { s.listeners.delete(l); }; },
    getSnapshot: () => s.snapshot,
    phase: s.phase,
    hasVault: () => s.meta() !== null,
    isUnlocked: () => s.key !== null && !s.locking,
    /** Odszyfrowana treść notatki prywatnej (albo `undefined`, gdy zablokowane / nieodszyfrowane). */
    peek: (id: string): PrivateContent | undefined => (s.key && !s.locking ? knownContent(s.cache.get(id)?.content) : undefined),
    peekToken: (id: string): string | undefined => (s.key && !s.locking ? s.cache.get(id)?.vault : undefined),
    isUndecryptable: (id: string) => s.failed.has(id),
    /** 2.5: liczba notatek prywatnych w dokumencie i tych, których nie da się odszyfrować w tej sesji. */
    stats: () => ({ locked: store.lockedNoteIds().length, undecryptable: s.failed.size }),
    verifyRecoveryCode,
    /**
     * 1.2: szyfrogram notatki, której nie da się odszyfrować tym kluczem — do pobrania i ręcznego odzysku.
     * Tylko dla takich notatek; to te same bajty, które są w dokumencie i w pełnej kopii (nic jawnego).
     */
    undecryptableToken: (id: string): string | undefined => (s.failed.has(id) ? store.getVault(id) ?? undefined : undefined),
    hasRecovery: () => Boolean(s.meta()?.recovery),
    ensureDecrypted,
    /** K6.2: czy notatka ma pliki skarbca (także nieczytelne wpisy manifestu) — wtedy zdjęcie blokady odmawia. */
    hasVaultFiles: (id: string): boolean => (s.key && !s.locking ? hasVaultFiles(s.cache.get(id)?.content.files) : false),
    /**
     * K6.3: surowy manifest plików (niezaufany — czyta go `parseVaultManifest`); notatka bez plików — `[]`;
     * `undefined` — skarbiec zablokowany albo notatka jeszcze nieodszyfrowana.
     */
    vaultFilesOf: (id: string): unknown => {
      const entry = s.key && !s.locking ? s.cache.get(id) : undefined;
      return entry ? (entry.content.files ?? []) : undefined;
    },
    canAddVaultFiles, addVaultFiles, removeVaultFile, restoreVaultFile, readVaultFile, vaultOrphans, vaultFilesWaiting,
    vaultGcView, backupRetired,
    recoveredInfo, confirmRecovered, foreignOffer, recoverForeign,
    setup, unlock, unlockWithRecoveryCode, unlockWithPasskey, addPasskey, removePasskeys, hasPasskeys, passkeyCount, lock, flush,
    lockNote, removeLock, duplicate, reencryptCopy, sealCopy, copySession, adoptCopy, createNote, changePassword, resetPasswordWithRecovery,
    retryInMs,
    headerState: () => storeHeaderState(store),
    repairCandidates: async () => (await repair()).repairCandidates(),
    previewRepair: async (candidates: readonly RepairCandidate[], secret: RepairSecret) => (await repair()).previewRepair(candidates, secret),
    applyRepair: async (plan: RepairPlan) => (await repair()).applyRepair(plan),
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
