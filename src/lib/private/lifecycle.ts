import type { YjsStore } from "@/lib/yjsStore";
import { logDiag, logSecurity } from "@/lib/diagnostics";
import { readThrottle, throttleDelayMs, writeThrottle } from "@/lib/private/throttle";
import { comparePin, readVaultPin, rememberPrevHeader, trimPrevHeaders, writeVaultPin } from "@/lib/vaultPin";
import { assertPasskey, registerPasskey } from "@/lib/passkey";
import {
  MAX_PASSKEYS, unlockWithPasskey as unlockKeyWithPasskey, unwrapRawWithPassword, wrapDataKeyForPasskey, fromB64u, toB64u,
  VaultError, createVault, unlockWithPassword, unlockWithRecovery, type VaultMeta,
} from "@/lib/vault";
import { toast } from "@/lib/notify";
import { pluralPl } from "@/lib/plural";
import { kdfMeta, refuseEpochOnly } from "@/lib/private/keyChain";
import { setWritePending, type VaultSession } from "@/lib/private/session";
import { VaultThrottledError } from "@/lib/private/types";

export interface LifecycleDeps {
  iterations: number;
  minIterations: number;
  now: () => number;
  loadRetired: () => Promise<void>;
  decryptAll: () => Promise<void>;
  migrateToV2: () => Promise<void>;
  sealLeftoverFields: () => Promise<void>;
  sealLeftoverFiles: () => Promise<void>;
  maintainRetired: () => Promise<void>;
  flush: () => Promise<void>;
  clearRetiredSession: () => void;
  foreignOffer: () => Promise<{ notes: number; withRecovery: boolean; fps: string[] } | null>;
  offeredFps: Set<string>;
}

/**
 * Cykl życia sesji skarbca (O-1, krok 9): limit prób, założenie, odblokowanie (hasło, biometria, kod awaryjny),
 * blokada. `lock` i `dropSession` celowo różne — tylko `lock` zapisuje oczekujące zmiany i czyści `removedBlobs`.
 */
export function createLifecycle(s: VaultSession, store: YjsStore, deps: LifecycleDeps) {
  const { iterations, minIterations, now, loadRetired, decryptAll, migrateToV2, sealLeftoverFields, sealLeftoverFiles, maintainRetired, flush, clearRetiredSession, foreignOffer, offeredFps } = deps;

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
    s.key = newKey;
    s.sessionEpoch = epoch;
    const current = s.meta();
    s.sessionFingerprint = current ? s.fingerprint(current) : "";
    s.locking = false;
    s.failed.clear();
    await loadRetired();
    await decryptAll();
    await migrateToV2();
    await sealLeftoverFields();
    await maintainRetired();
    s.emit();
    // W tle: szyfrowanie dużych plików nie może trzymać okna z hasłem.
    void sealLeftoverFiles().catch((err) => logDiag("warn", "privateNotes", "leftover files not sealed", err));
  }


  // ── cykl życia ──────────────────────────────────────────────────────────────

  /** Pierwsze użycie: zakłada skarbiec. Zwraca kod awaryjny (pokazać raz) albo `null`. */
  async function setup(password: string, { withRecovery = true }: { withRecovery?: boolean } = {}): Promise<{ recoveryCode: string | null }> {
    // Surowa wartość pod kluczem (także zepsuta) blokuje zapis. Inaczej uszkodzone meta zostałyby nadpisane
    // i notatki prywatne straciłyby klucz (przegląd V-4, M-3).
    if (store.getVaultMeta() !== undefined && store.getVaultMeta() !== null) {
      throw new Error(s.meta() ? "Skarbiec już istnieje — odblokuj go" : "Skarbiec w dokumencie jest uszkodzony — nie nadpisano go");
    }
    const created = await createVault(password, { iterations, withRecovery });
    store.setVaultMeta(created.meta);
    writeVaultPin(created.meta);
    await adoptKey(created.dataKey, created.meta.epoch);
    return { recoveryCode: created.recoveryCode };
  }

  async function unlock(password: string): Promise<void> {
    const m0 = s.meta();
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
    if (s.rekeying) throw new Error("Trwa zmiana hasła skarbca — spróbuj za chwilę");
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
    if (s.key === k && !s.locking) trimPrevHeaders(s.failed.size === 0);
    // K4: podpowiedź, gdzie odzyskać notatki drugiego skarbca (formularz w Ustawieniach).
    if (s.key === k && s.failed.size) {
      void foreignOffer().then((o) => {
        // Raz na nagłówek w tej karcie — komunikat nie wraca przy każdym odblokowaniu.
        if (!o || o.fps.every((fp) => offeredFps.has(fp))) return;
        for (const fp of o.fps) offeredFps.add(fp);
        toast.info(`Na tym urządzeniu był inny skarbiec — ${o.notes} ${pluralPl(o.notes, ["notatka czeka", "notatki czekają", "notatek czeka"])} na jego hasło`, { description: "Ustawienia → Prywatne notatki → „Odzyskaj notatki”." });
      });
    }
  }

  /** Ile odblokowań biometrią (passkeyów) jest zapisanych w skarbcu (V-4). */
  function passkeyCount(): number {
    return s.meta()?.passkeys?.entries.length ?? 0;
  }
  const hasPasskeys = () => passkeyCount() > 0;

  /**
   * SK1: usuwa wszystkie odblokowania biometrią ze skarbca — wpisy nie mają nazw, więc nie wiadomo, który jest z którego
   * telefonu. Klucz danych się nie zmienia: kto ma starszą kopię dokumentu i passkey, otworzy ją dalej (pełne odcięcie
   * daje zmiana hasła). Wymaga odblokowanej sesji i nagłówka zgodnego z pinem — zapis pinu przyjąłby inaczej
   * niepotwierdzoną hasłem zmianę z dokumentu (np. podmieniony kod awaryjny).
   */
  function removePasskeys(): void {
    const m = s.meta();
    if (!m?.passkeys) return;
    if (!s.key || !s.sessionStill(s.key, s.sessionFingerprint) || s.rekeying) throw new Error("Odblokuj skarbiec, żeby usunąć biometrię");
    const verdict = comparePin(readVaultPin(), m);
    if (verdict === "changed" || verdict === "epoch-only") {
      throw new VaultError("bad-format", "Skarbiec zmienił się na innym urządzeniu. Zablokuj go, odblokuj hasłem i spróbuj ponownie.");
    }
    const next: VaultMeta = { ...kdfMeta(m) };
    delete next.passkeys;
    store.setVaultMeta(next);
    writeVaultPin(next, { iterVerified: false });
    s.emit();
  }

  /**
   * Dodaje odblokowanie biometrią (V-4). Wymaga hasła, bo surowy klucz danych jest dostępny tylko po jego sprawdzeniu.
   * Nowe opakowanie dopisuje się obok istniejących; hasło i kod awaryjny działają dalej. Epoka się nie zmienia.
   */
  async function addPasskey(password: string, userName: string): Promise<void> {
    const m = s.meta();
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
    const m = s.meta();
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
    const m = s.meta();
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
    const m = s.meta();
    if (!m?.recovery || !s.key || s.locking) return false;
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
    if (!s.key || s.locking) return;
    s.lockGen++;
    s.locking = true;
    s.emit();
    await new Promise((r) => setTimeout(r, 40));
    try { await flush(); } catch (err) { logDiag("error", "privateNotes", "flush before lock failed", err); }
    // Przegląd K8 (L): blokada wymuszona obcym nagłówkiem (hasło zmienione na innym urządzeniu) — stary klucz nie może
    // już zapisać, a tekstu jawnego po blokadzie nie trzymamy. Utrata nie może być cicha: dziennik i komunikat.
    const lost = [...s.cache.values()].filter((e) => e.dirty).length;
    if (lost > 0) {
      logSecurity("vault-lost-edits", `${lost}`);
      toast.warning(`Skarbiec zablokowany — ${lost} ${pluralPl(lost, ["niezapisana zmiana przepadła", "niezapisane zmiany przepadły", "niezapisanych zmian przepadło"])}`, {
        description: "Hasło skarbca zmieniono na innym urządzeniu. Odblokuj nowym hasłem i wpisz zmiany jeszcze raz.",
        duration: 15000,
      });
    }
    s.key = null;
    s.locking = false;
    s.cache.clear();
    s.failed.clear();
    s.decrypting.clear();
    s.removedBlobs.clear();
    for (const [, t] of s.timers) clearTimeout(t);
    s.timers.clear();
    setWritePending(false);
    clearRetiredSession();
    s.emit();
  }

  /** Zamknięcie sesji bez `flush` — po zmianie klucza oczekujące zapisy starym kluczem byłyby nieczytelne. */
  function dropSession() {
    s.key = null;
    s.locking = false;
    s.cache.clear();
    s.failed.clear();
    s.decrypting.clear();
    for (const [, t] of s.timers) clearTimeout(t);
    s.timers.clear();
    setWritePending(false);
    clearRetiredSession();
    s.emit();
  }

  return {
    checkThrottle, recordFailure, recordSuccess, retryInMs, setup, unlock, hasPasskeys, passkeyCount, addPasskey, removePasskeys, unlockWithPasskey,
    unlockWithRecoveryCode, verifyRecoveryCode, lock, dropSession,
  };
}
