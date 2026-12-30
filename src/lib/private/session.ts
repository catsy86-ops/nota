import type { YjsStore } from "@/lib/yjsStore";
import { logSecurity } from "@/lib/diagnostics";
import { isValidMeta, type VaultMeta } from "@/lib/vault";
import { setDraftDirty } from "@/lib/saveStatus";
import type { Entry, VaultPhase, VaultSnapshot } from "@/lib/private/types";

/** Zapis notatek prywatnych w toku: zamknięcie karty pyta, a aktualizacja aplikacji czeka (`saveStatus.ts`). */
export const setWritePending = (on: boolean) => setDraftDirty("private-notes", on);

/**
 * Stan sesji skarbca wspólny dla modułów `privateNotes` (O-1, krok 3).
 *
 * Jeden zmienny obiekt: `s.key` czyta bieżącą wartość, tak jak wcześniej domknięcie czytało `let key`.
 * Nie destrukturyzować pól prostych — `const { key } = s` zamraża wartość z chwili przypisania.
 */
export interface VaultSession {
  key: CryptoKey | null;
  sessionEpoch: number;
  /** Odcisk metadanych, z którymi odblokowano sesję. Sam `epoch` nie wystarcza: dwa urządzenia zakładające skarbiec offline mają oba epoch 1. */
  sessionFingerprint: string;
  locking: boolean;
  /** Trwa zmiana hasła: nowa notatka dostałaby szyfrogram pod klucz, który zaraz zniknie. */
  rekeying: boolean;
  /** Trwa własny, synchroniczny zapis nowych metadanych w `rekeyInner` — obserwator nie blokuje wtedy sesji (K0 cz. 4). */
  ownMetaWrite: boolean;
  /** Rośnie przy każdej blokadzie — zmiana hasła, w trakcie której zablokowano skarbiec, nie otwiera go z powrotem (K7, L-1). */
  lockGen: number;
  version: number;
  snapshot: VaultSnapshot;
  rejectedMetaLogged: boolean;
  readonly listeners: Set<() => void>;
  readonly cache: Map<string, Entry>;
  /** Id notatek, których szyfrogramu nie da się odszyfrować tym kluczem. */
  readonly failed: Set<string>;
  readonly timers: Map<string, ReturnType<typeof setTimeout>>;
  /** K6.3 (§4.6): bloby usuniętych plików — przy najbliższym zapisie wypadają też z jawnego `vaultBlobs`. */
  readonly removedBlobs: Map<string, Set<string>>;
  readonly decrypting: Map<string, Promise<void>>;
  fingerprint(m: VaultMeta): string;
  meta(): VaultMeta | null;
  phase(): VaultPhase;
  isCorrupt(): boolean;
  emit(): void;
  /**
   * Ta sama sesja co przed `await`: klucz, brak blokady, nagłówek w dokumencie wciąż ten, z którym odblokowano.
   * `duringLock`: zapis oczekujących zmian w trakcie blokady (`lock()` ustawia `locking` i dopiero robi `flush`) — klucz
   * jeszcze jest ważny, więc zapis ma przejść; bez tego blokada skarbca gubiła niezapisane zmiany (e2e „2.2”).
   */
  sessionStill(k: CryptoKey, print0: string, duringLock?: boolean): boolean;
}

export function createVaultSession(store: YjsStore): VaultSession {
  const s: VaultSession = {
    key: null,
    sessionEpoch: 0,
    sessionFingerprint: "",
    locking: false,
    rekeying: false,
    ownMetaWrite: false,
    lockGen: 0,
    version: 0,
    snapshot: { phase: "none", corrupt: false, version: 0 },
    rejectedMetaLogged: false,
    listeners: new Set(),
    cache: new Map(),
    failed: new Set(),
    timers: new Map(),
    removedBlobs: new Map(),
    decrypting: new Map(),
    fingerprint: (m) => [m.epoch, m.salt, m.wrapped, m.check].join("|"),
    meta() {
      const m = store.getVaultMeta();
      if (isValidMeta(m)) { s.rejectedMetaLogged = false; return m; }
      // Coś jest pod kluczem skarbca, ale to nie są poprawne metadane (peer/plik/uszkodzenie).
      if (m !== undefined && m !== null && !s.rejectedMetaLogged) {
        s.rejectedMetaLogged = true;
        logSecurity("vault-meta-rejected", "metadane skarbca z dokumentu mają zły kształt lub parametry KDF");
      }
      return null;
    },
    phase() {
      if (s.key) return s.locking ? "locking" : "unlocked";
      return s.meta() ? "locked" : "none";
    },
    isCorrupt() {
      const raw = store.getVaultMeta();
      return raw !== undefined && raw !== null && !isValidMeta(raw);
    },
    emit() {
      s.version++;
      s.snapshot = { phase: s.phase(), corrupt: s.isCorrupt(), version: s.version };
      s.listeners.forEach((l) => l());
    },
    sessionStill(k, print0, duringLock = false) {
      const m = s.meta();
      return s.key === k && (duringLock || !s.locking) && s.sessionFingerprint === print0 && !!m && s.fingerprint(m) === print0;
    },
  };
  return s;
}
