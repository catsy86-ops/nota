import type { SnapshotEnv } from "@/lib/dailySnapshot";
import { pluralPl } from "@/lib/plural";
import type { VersionsStore } from "@/lib/versionsStore";
import type { PrivateContent } from "@/lib/private/content";

/** Typy i błędy sesji skarbca (O-1, krok 1) — wspólne dla modułów `src/lib/private/` i fasady `privateNotes.ts`. */

export type VaultPhase = "none" | "locked" | "unlocked" | "locking";

export interface VaultSnapshot {
  phase: VaultPhase;
  /** Pod kluczem `meta` leży coś, co nie jest poprawnym skarbcem: nie zakładamy nowego, żeby go nie nadpisać. */
  corrupt: boolean;
  /** Rośnie przy każdej zmianie widocznej dla UI (stan, treść w pamięci). */
  version: number;
}

export type LockNoteResult =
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

export interface RekeyOptions {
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
export interface ChainPolicy {
  keepRekey: boolean;
  /** Surowy stary klucz danych do dopisania; zeruje go wołający. */
  keepRaw?: Uint8Array;
}

export interface Entry {
  /** Szyfrogram, z którego (albo do którego) ta treść pochodzi. */
  vault: string;
  content: PrivateContent;
  /** Są zmiany jeszcze nieszyfrowane do dokumentu. */
  dirty: boolean;
}

export interface PrivateNotesOptions {
  /** Liczba iteracji PBKDF2 przy zakładaniu skarbca (testy używają mało). */
  iterations?: number;
  /** Najniższa akceptowana liczba iteracji w metadanych z dokumentu. */
  minIterations?: number;
  /** Opóźnienie zapisu szyfrogramu po edycji. */
  writeDelayMs?: number;
  versions?: VersionsStore;
  now?: () => number;
  /** SK2: katalog kopii dziennych (testy — atrapa OPFS); domyślnie przeglądarka. */
  snapshotEnv?: SnapshotEnv;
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
  /** Klucz jawnego pliku, z którego powstał wpis (`sealLeftoverFiles`). */
  src?: string;
}

export interface VaultFileReject {
  name: string;
  reason: "too-many" | "empty" | "too-big" | "total-limit" | "storage";
}

export type AddVaultFilesResult =
  | { ok: true; added: number; rejected: VaultFileReject[] }
  | { ok: false; reason: "session-locked" | "missing" | "old-devices" | "doc-format" | "unknown-manifest" | "changed" | "vault-incomplete" };
