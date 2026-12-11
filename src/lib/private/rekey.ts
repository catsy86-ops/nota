import type { YjsStore } from "@/lib/yjsStore";
import { VAULT_LOCK, withExclusiveLock } from "@/lib/tabLock";
import { logSecurity } from "@/lib/diagnostics";
import { encryptNoteWrite } from "@/lib/private/noteCipher";
import { writeVaultPin } from "@/lib/vaultPin";
import {
  VaultError, createVault, decryptNoteString, isValidMeta, unlockWithPassword, VAULT_VERSION, MAX_EPOCH, type VaultMeta,
  importDataKey, metaFingerprint, retiredMapKey, rewrapRetired, unwrapRawWithRecovery, wrapRetired,
  limitRetired, openRetired, vaultIdOf, RETIRED_TTL_FAILED_MS, retiredForBackup, type RetiredKey,
} from "@/lib/vault";
import { decryptWithAnyOf, kdfMeta, keepPrevHeader, refuseEpochOnly, writeRetiredLocal, type ChainRead, type OpenRetired } from "@/lib/private/keyChain";
import type { VaultSession } from "@/lib/private/session";
import { VaultUnreadableError, type ChainPolicy, type RekeyOptions } from "@/lib/private/types";

export interface RekeyDeps {
  iterations: number;
  minIterations: number;
  now: () => number;
  flush: () => Promise<void>;
  decryptAll: () => Promise<void>;
  scheduleCompaction: () => void;
  readChain: (k: CryptoKey, fp: string, raw?: readonly (readonly [string, unknown])[]) => Promise<ChainRead>;
  localChain: (k: CryptoKey, fp: string, have: ReadonlySet<string>) => Promise<RetiredKey[]>;
  /** Otwarte wycofane klucze sesji czytane w chwili wywołania (`recovery.openKeys`). */
  openKeys: () => readonly OpenRetired[];
  loadRetired: () => Promise<void>;
  clearRetiredSession: () => void;
  dropSession: () => void;
  checkThrottle: () => void;
  recordFailure: () => void;
  recordSuccess: () => void;
}

/** Zmiana hasła i reset kodem awaryjnym (nowy klucz danych) oraz łańcuch kluczy do kopii JSON (O-1, krok 10). */
export function createRekey(s: VaultSession, store: YjsStore, deps: RekeyDeps) {
  const {
    iterations, minIterations, now, flush, decryptAll, scheduleCompaction, readChain, localChain, openKeys, loadRetired,
    clearRetiredSession, dropSession, checkThrottle, recordFailure, recordSuccess,
  } = deps;

  /**
   * Nowe hasło = nowy klucz danych: wszystkie notatki prywatne są
   * przeszyfrowane i zapisane razem z nowymi metadanymi w jednej transakcji
   * dokumentu. Błąd na dowolnym etapie nie zapisuje niczego. Notatki, których
   * i tak nie dało się odszyfrować (obcy szyfrogram), są zgłaszane w `skipped`.
   */
  /** Treść żetonu odczytana którymś wycofanym kluczem, ze znacznikiem odzysku; `null`, gdy żaden nie pasuje. */
  function decryptWithAny(keys: readonly OpenRetired[], token: string, id: string): Promise<string | null> {
    return decryptWithAnyOf(now, keys, token, id);
  }


  async function rekey(oldKey: CryptoKey, newPassword: string, opts: RekeyOptions, from: VaultMeta, chain: ChainPolicy = { keepRekey: false }, gen0 = s.lockGen): Promise<{ recoveryCode: string | null; skipped: string[] }> {
    s.rekeying = true;
    try { return await rekeyInner(oldKey, newPassword, opts, from, chain, gen0); } finally { s.rekeying = false; }
  }

  async function rekeyInner(oldKey: CryptoKey, newPassword: string, { withRecovery = true, dropUnreadable = false }: RekeyOptions, from: VaultMeta, chain: ChainPolicy, lockGen0: number): Promise<{ recoveryCode: string | null; skipped: string[] }> {
    await flush();
    // Klucz wyprowadzono z `from`; nagłówek zmieniony w międzyczasie (synchronizacja) to nie „nieczytelne notatki”.
    const m = s.meta();
    if (!m || s.fingerprint(m) !== s.fingerprint(from)) throw new Error("Skarbiec zmienił się w trakcie zmiany hasła — spróbuj ponownie");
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
    let late: readonly OpenRetired[] = s.key && s.sessionFingerprint === s.fingerprint(m) ? openKeys() : [];
    const ttlFrom = now() - RETIRED_TTL_FAILED_MS;
    if (!late.length && cleaned.valid.length) {
      const opened: OpenRetired[] = [];
      // Przegląd poprawek K7, L-1: wpisy po terminie (180 dni) nie wracają do użycia, nawet gdy nikt ich nie sprzątnął.
      for (const e of cleaned.valid.filter((x) => x.retiredAt >= ttlFrom)) {
        try { opened.push({ key: await openRetired(oldKey, e), epoch: e.epoch, mapKey: retiredMapKey(e.epoch, e.fp) }); } catch { /* sprawdzony w readChain */ }
      }
      late = opened;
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
    const fromPrint = s.fingerprint(from);
    const metaUnchanged = (cur: unknown): boolean => isValidMeta(cur) && s.fingerprint(cur) === fromPrint;
    s.ownMetaWrite = true;
    let written: boolean;
    // Przegląd K7, M-3: notatka prywatna dodana w trakcie (druga karta, synchronizacja) nie może zostać pod starym kluczem.
    const known = new Set([...next.keys(), ...skipped]);
    try { written = store.rekeyVault(created.meta, next, metaUnchanged, dropUnreadable ? unreadable : undefined, retired, known); } finally { s.ownMetaWrite = false; }
    if (!written) throw new Error("Skarbiec lub notatki zmieniły się w trakcie zmiany hasła — spróbuj ponownie");
    writeVaultPin(created.meta);
    writeRetiredLocal(chainFinal);
    // Przegląd K7, L-1: blokada w trakcie (inna karta, auto-blokada) wygrywa — nowy klucz zapisany, sesja zostaje zamknięta.
    // Przegląd poprawek K7, M-1: także gdy w międzyczasie ktoś odblokował starym kluczem — taka sesja pisałaby żetony,
    // których nowy nagłówek nie otworzy; zamykamy ją bez zapisu oczekujących zmian (są pod starym kluczem).
    if (s.lockGen !== lockGen0) {
      dropSession();
      return { recoveryCode: created.recoveryCode, skipped };
    }
    s.key = created.dataKey;
    s.sessionEpoch = created.meta.epoch;
    s.sessionFingerprint = s.fingerprint(created.meta);
    s.locking = false;
    // K3: łańcuch jest już opakowany nowym kluczem — wycofane klucze sesji wczytane od nowa.
    clearRetiredSession();
    await loadRetired();
    for (const [id, n] of next) {
      const e = s.cache.get(id);
      if (e) s.cache.set(id, { ...e, vault: n.vault });
      // Odczytana wycofanym kluczem w trakcie zmiany — ma już nowy szyfrogram (ze znacznikiem), odszyfruje się zwykłą drogą.
      else s.failed.delete(id);
    }
    s.emit();
    scheduleCompaction();
    return { recoveryCode: created.recoveryCode, skipped };
  }

  // Z-7.1: zmiana klucza pod blokadą wyłączną — dwie karty nie wygenerują dwóch różnych kluczy danych. Nagłówek
  // skarbca (`meta()`) czytany dopiero w blokadzie: druga karta mogła go właśnie zmienić.
  function changePassword(oldPassword: string, newPassword: string, opts: RekeyOptions = {}) {
    // Licznik blokad z chwili wywołania: blokada w czasie czekania na zamek kart i KDF też się liczy (K7, L-1).
    const gen0 = s.lockGen;
    return withExclusiveLock(VAULT_LOCK, () => changePasswordLocked(oldPassword, newPassword, opts, gen0));
  }

  async function changePasswordLocked(oldPassword: string, newPassword: string, opts: RekeyOptions = {}, gen0 = s.lockGen) {
    const m = s.meta();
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

  /** Nowe hasło za pomocą kodu awaryjnego (zapomniane hasło). */
  function resetPasswordWithRecovery(recoveryCode: string, newPassword: string, opts: RekeyOptions = {}) {
    const gen0 = s.lockGen;
    return withExclusiveLock(VAULT_LOCK, () => resetPasswordLocked(recoveryCode, newPassword, opts, gen0));
  }

  async function resetPasswordLocked(recoveryCode: string, newPassword: string, opts: RekeyOptions = {}, gen0 = s.lockGen) {
    const m = s.meta();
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
    s.failed.clear();
    if (s.key) await decryptAll();
    s.emit();
    return result;
  }

  /**
   * Przegląd K7, L-7: łańcuch do kopii JSON. Przy odblokowanym skarbcu z tym nagłówkiem — tylko wpisy, które odpakowuje
   * bieżący klucz (śmieci o poprawnym kształcie nie wypchną prawdziwych); inaczej sam kształt (`retiredForBackup`).
   */
  async function backupRetired(m: unknown, entries: readonly (readonly [string, unknown])[]): Promise<Record<string, RetiredKey> | undefined> {
    const k = s.key;
    if (!k || s.locking || !isValidMeta(m) || s.fingerprint(m) !== s.sessionFingerprint) return retiredForBackup(m, entries);
    const c = await readChain(k, await metaFingerprint(m), entries);
    if (!c.valid.length) return undefined;
    return Object.fromEntries(c.valid.map((e) => [retiredMapKey(e.epoch, e.fp), e]));
  }

  return { changePassword, resetPasswordWithRecovery, backupRetired };
}
