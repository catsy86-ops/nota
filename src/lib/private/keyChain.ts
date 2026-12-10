import type { YjsStore } from "@/lib/yjsStore";
import { logDiag, logSecurity } from "@/lib/diagnostics";
import { parseContent, type PrivateContent } from "@/lib/private/content";
import { comparePin, readVaultPin, rememberPrevHeader, withPinnedIter } from "@/lib/vaultPin";
import { decryptNoteString, limitRetired, parseRetired, retiredMapKey, RETIRED_TTL_FAILED_MS, unwrapRetired, VaultError, type RetiredKey, type VaultMeta } from "@/lib/vault";
import { SKARBIEC } from "@/lib/storage/names";
import { REMOTE_LIMITS } from "@/lib/safeProjection";

/**
 * Łańcuch wycofanych kluczy i nagłówki skarbca — funkcje bez stanu sesji (O-1, krok 2). `store` i `now` przychodzą
 * jako argumenty; wartości domyślne (`raw`, `deadline`) liczą się przy wywołaniu, jak dawniej w domknięciu.
 */

export const RETIRED_LOCAL_KEY = SKARBIEC.retired;

/** Kopia lokalna łańcucha (§3.1): opakowana bieżącym kluczem, więc po zmianie hasła na innym urządzeniu bezużyteczna. */
export function writeRetiredLocal(entries: readonly RetiredKey[]): void {
  try {
    if (entries.length) localStorage.setItem(RETIRED_LOCAL_KEY, JSON.stringify(entries));
    else localStorage.removeItem(RETIRED_LOCAL_KEY);
  } catch { /* bez kopii lokalnej łańcuch żyje tylko w dokumencie */ }
}

export const RETIRED_LOCAL_MAX = 8;
export const FOREIGN_THROTTLE = SKARBIEC.foreignAttempts;
/** K3 (§3.4): stały limit prób wycofanymi kluczami na odblokowanie, z oddaniem sterowania co 20. */
export const RETIRED_ATTEMPTS = 200;
export const RETIRED_YIELD_EVERY = 20;
/** Sprzątanie (§3.6): ile surowych wpisów oglądać i ile najwyżej usunąć na odblokowanie. */
export const RETIRED_SCAN_MAX = 64;
/**
 * Przegląd poprawek K7, H-1: tyle wpisów o poprawnym kształcie odpakowujemy (z oddawaniem sterowania co 20); dalsze
 * liczą się jako śmieci do sprzątnięcia. Przepełnienia, które blokuje zmianę hasła, już nie ma — o łańcuchu decyduje
 * to, co odpakowuje klucz (najwyżej 3 + 1), a nie liczba podrzuconych wpisów.
 */
export const RETIRED_SHAPED_MAX = 4096;
/** Sprzątanie po odblokowaniu: wszystko, co dowodnie nie należy do łańcucha (zły kształt, obcy klucz, nadmiar), w jednej transakcji. */
export const RETIRED_CLEAN_MAX = RETIRED_SHAPED_MAX + RETIRED_SCAN_MAX;
/** Wynik `readChain`: łańcuch w limitach (od najnowszego) i klucze mapy do sprzątnięcia. */
export type ChainRead = { valid: RetiredKey[]; bad: string[] };

/** Kopia lokalna jako surowa lista (niezaufana — waliduje `parseRetired` i odpakowanie bieżącym kluczem). */
export function readRetiredLocal(): unknown[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RETIRED_LOCAL_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.slice(0, RETIRED_LOCAL_MAX) : [];
  } catch { return []; }
}

/** Wycofany klucz otwarty w sesji — tylko w pamięci, czyszczony w `lock()`. */
export interface OpenRetired { key: CryptoKey; epoch: number; mapKey: string }

export async function sha256Hex(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function readChainOf(store: YjsStore, k: CryptoKey, fp: string, raw: readonly (readonly [string, unknown])[] = store.getRetiredEntries()): Promise<ChainRead> {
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

export async function localChainOf(now: () => number, k: CryptoKey, fp: string, have: ReadonlySet<string>, deadline = now() - RETIRED_TTL_FAILED_MS): Promise<RetiredKey[]> {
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

export async function decryptWithAnyOf(now: () => number, keys: readonly OpenRetired[], token: string, id: string): Promise<string | null> {
  if (token.length > REMOTE_LIMITS.vault) return null;
  for (const r of keys) {
    let parsed: PrivateContent;
    try { parsed = parseContent(await decryptNoteString(r.key, token, id, r.epoch)); } catch { continue; }
    logSecurity("vault-late-write-recovered", `notatka ${id}`);
    return JSON.stringify({ ...parsed, recovered: { at: now(), epoch: r.epoch } });
  }
  return null;
}

/**
 * K1: metadane do KDF — przy `iter` podmienionym w dokumencie (klucz zgodny z pinem) `iter` z pinu i wpis
 * bezpieczeństwa. Bez tego podmiana dawała fałszywe „złe hasło” i dławienie (P4).
 */
export function kdfMeta(m: VaultMeta): VaultMeta {
  const { meta: fixed, rejected } = withPinnedIter(m);
  if (rejected) logSecurity("vault-meta-rejected", "iter changed in the document without a key change — pinned value used");
  return fixed;
}

/** Sama epoka zmieniona przy kluczu z pinu: odmowa przed KDF i bez nabijania licznika prób (K1, przegląd M-1). */
export function refuseEpochOnly(m: VaultMeta): void {
  if (comparePin(readVaultPin(), m) !== "epoch-only") return;
  logSecurity("vault-meta-rejected", "epoch changed in the document without a key change — refused");
  throw new VaultError("bad-format", "Skarbiec w dokumencie ma inny numer epoki niż ten, który zna to urządzenie. Nie odblokowano.");
}

/**
 * Przegląd K7, M-4: zmiana hasła albo reset kodem bez wcześniejszego odblokowania, gdy pin różni się od dokumentu
 * (drugi skarbiec offline), nadpisałaby pin — a z nim nagłówek, z którego K4 odzyskuje notatki przegranego skarbca.
 */
export function keepPrevHeader(m: VaultMeta): void {
  const pin = readVaultPin();
  if (comparePin(pin, kdfMeta(m)) !== "changed") return;
  if (!rememberPrevHeader(pin, kdfMeta(m))) logDiag("warn", "vault", "poprzednie nagłówki skarbca: limit, nowy pominięty");
}