import type { YjsStore } from "@/lib/yjsStore";
import { VAULT_LOCK, withExclusiveLock } from "@/lib/tabLock";
import { logDiag, logSecurity } from "@/lib/diagnostics";
import { readThrottle, throttleDelayMs, writeThrottle } from "@/lib/private/throttle";
import { prevHeaderMeta, readPrevHeaders, trimPrevHeaders } from "@/lib/vaultPin";
import {
  VaultError, decryptNoteString, importDataKey, limitRetired, metaFingerprint, retiredMapKey, unwrapRawWithPasswordChecked,
  unwrapRawWithRecovery, wrapRetired, type RetiredKey, type VaultMeta,
} from "@/lib/vault";
import { REMOTE_LIMITS } from "@/lib/safeProjection";
import { FOREIGN_THROTTLE, writeRetiredLocal, type ChainRead } from "@/lib/private/keyChain";
import type { VaultSession } from "@/lib/private/session";
import { VaultThrottledError } from "@/lib/private/types";

export interface ForeignDeps {
  now: () => number;
  minIterations: number;
  readChain: (k: CryptoKey, fp: string) => Promise<ChainRead>;
  localChain: (k: CryptoKey, fp: string, have: ReadonlySet<string>) => Promise<RetiredKey[]>;
  retrying: () => Promise<void> | null;
  forgetSeen: (mapKey: string) => void;
  reloadRetiredAndRetry: () => Promise<void>;
}

/** K4 (§3.5 pkt 3): drugi skarbiec założony offline na tym urządzeniu — oferta i odzysk jego notatek (O-1, krok 8). */
export function createForeign(s: VaultSession, store: YjsStore, deps: ForeignDeps) {
  const { now, minIterations, readChain, localChain, retrying, forgetSeen, reloadRetiredAndRetry } = deps;
  /** K4: nagłówki, o których komunikat „był inny skarbiec” już się pokazał w tej karcie. Nie czyści go żadna blokada. */
  const offeredFps = new Set<string>();

  /**
   * Czy pokazać „Na tym urządzeniu był inny skarbiec”: odblokowane, są notatki w `failed` (po zakończonym ponowieniu
   * z K3) i jest poprzedni nagłówek z tego urządzenia, inny niż bieżący i niebędący już w łańcuchu (przegląd K4, L-4).
   * `withRecovery` — czy któryś z nich da się otworzyć kodem awaryjnym.
   */
  async function foreignOffer(): Promise<{ notes: number; withRecovery: boolean; fps: string[] } | null> {
    const run = retrying();
    if (run) await run;
    const m = s.meta();
    const k = s.key;
    if (!k || s.locking || s.rekeying || !m || !s.failed.size) return null;
    const headers = await foreignHeaders(k, m);
    if (!headers.length || !s.failed.size) return null;
    return { notes: s.failed.size, withRecovery: headers.some((h) => Boolean(h.meta.recovery)), fps: headers.map((h) => h.fp) };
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
    for (const id of s.failed) {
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
    const k = s.key;
    const m = s.meta();
    if (!k || s.locking || s.rekeying || !m) throw new Error("Odblokuj skarbiec");
    const t = readThrottle(FOREIGN_THROTTLE);
    if (t.until > now()) {
      logSecurity("vault-throttled", `drugi skarbiec: blokada prób do ${new Date(t.until).toISOString()}`);
      throw new VaultThrottledError(t.until);
    }
    const print0 = s.fingerprint(m);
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
    const before = s.failed.size;
    // Przegląd K4, L-1: sprawdzenie i zapis bez `await` między nimi.
    const cur = s.meta();
    if (s.key !== k || s.locking || s.rekeying || !cur || s.fingerprint(cur) !== print0) throw new Error("Skarbiec zmienił się w trakcie — spróbuj ponownie");
    let written: boolean;
    s.ownMetaWrite = true;
    try { written = store.updateRetired(remove, new Map([[mk, entry]])); } finally { s.ownMetaWrite = false; }
    if (!written) throw new Error("Łańcuch kluczy zmienił się w trakcie — spróbuj ponownie");
    // Kopia lokalna: dotychczasowe wpisy tej epoki zostają (przegląd K7, M-1), ustępuje tylko poprzedni `foreign`.
    const keptDoc = cleaned.valid.filter((e) => !remove.has(retiredMapKey(e.epoch, e.fp)));
    const extraLocal = (await localChain(k, currentFp, new Set([...keptDoc.map((e) => retiredMapKey(e.epoch, e.fp)), mk]))).filter((e) => e.src !== "foreign");
    writeRetiredLocal(limitRetired([...keptDoc, ...extraLocal, entry]).kept);
    // Klucz podany przez użytkownika dostaje pełny limit prób, także gdy ten sam wpis był już w tej sesji (L-5: celowo,
    // za dowodem hasła i licznikiem prób).
    forgetSeen(mk);
    await reloadRetiredAndRetry();
    if (s.key === k && !s.locking) trimPrevHeaders(s.failed.size === 0);
    return { recovered: Math.max(0, before - s.failed.size) };
  }

  return { offeredFps, foreignOffer, recoverForeign };
}
