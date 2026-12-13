import type { YjsStore } from "@/lib/yjsStore";
import { logDiag, logSecurity } from "@/lib/diagnostics";
import { parseContent, type PrivateContent, type RecoveredMark } from "@/lib/private/content";
import { encryptNoteWrite } from "@/lib/private/noteCipher";
import { toast } from "@/lib/notify";
import { pluralPl } from "@/lib/plural";
import { decryptNoteString, limitRetired, metaFingerprint, openRetired, retiredMapKey, RETIRED_TTL_FAILED_MS, RETIRED_TTL_MS, type RetiredKey } from "@/lib/vault";
import { REMOTE_LIMITS } from "@/lib/safeProjection";
import { sha256Hex } from "@/lib/sha256";
import { localChainOf, readChainOf, RETIRED_ATTEMPTS, RETIRED_CLEAN_MAX, RETIRED_YIELD_EVERY, writeRetiredLocal, type ChainRead, type OpenRetired } from "@/lib/private/keyChain";
import type { VaultSession } from "@/lib/private/session";

export interface RecoveryDeps {
  now: () => number;
  /** Wspólna kolejka zapisu z `contentIO` — własna rozbiłaby szeregowanie z `writeNow` i `flush`. */
  enqueue: <T>(fn: () => Promise<T>) => Promise<T>;
  listBlobs: (id: string, content: PrivateContent, token: string, restored: boolean) => void;
  decryptOne: (id: string, token: string) => Promise<void>;
  schedule: (id: string) => void;
}

/**
 * K3 (§3.4): odzysk spóźnionego zapisu wycofanym kluczem i utrzymanie łańcucha (O-1, krok 7).
 * Stan podmieniany (`retiredKeys`, `retryRun`) wychodzi tylko przez gettery `openKeys()` i `retrying()`.
 */
export function createRecovery(s: VaultSession, store: YjsStore, deps: RecoveryDeps) {
  const { now, enqueue, listBlobs, decryptOne, schedule } = deps;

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
  let retryAgain = false;
  let retiredChain: Promise<unknown> = Promise.resolve();
  let recoveredCount = 0;
  let recoveredTimer: ReturnType<typeof setTimeout> | null = null;


  /**
   * Treść żetonu odczytana wycofanym kluczem albo `null`. Próby po kolei (osobny łańcuch), najwyżej
   * `RETIRED_ATTEMPTS` na odblokowanie — liczbę notatek kontroluje każdy, kto zna kod synchronizacji.
   */
  function tryRetired(id: string, token: string, k: CryptoKey): Promise<{ json: string; epoch: number } | null> {
    if (!retiredKeys.length || token.length > REMOTE_LIMITS.vault) return Promise.resolve(null);
    const run = retiredChain.then(async () => {
      if (s.key !== k || !retiredKeys.length) return null;
      // Przegląd K3, L-6: najpierw limit, potem praca (skrót żetonu do 5 MB też kosztuje).
      if (retiredBudget <= 0) { logBudget(); return null; }
      const tag = await tokenTag(id, token);
      for (const r of retiredKeys) {
        const miss = `${tag}:${r.mapKey}`;
        if (retiredMiss.has(miss)) continue;
        if (retiredBudget <= 0) { logBudget(); return null; }
        retiredBudget--;
        if (++retiredTries % RETIRED_YIELD_EVERY === 0) await new Promise((res) => setTimeout(res, 0));
        if (s.key !== k) return null;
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
    if (s.cache.get(id)?.dirty) return true;
    const content: PrivateContent = { ...parsed, recovered: { at: now(), epoch: late.epoch } };
    s.cache.set(id, { vault: token, content, dirty: false });
    s.failed.delete(id);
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
      const epoch0 = s.sessionEpoch;
      const print0 = s.sessionFingerprint;
      const cur = s.cache.get(id);
      if (s.key !== k || s.locking || s.rekeying || !cur || cur.content !== content || cur.dirty) return;
      const next = await encryptNoteWrite(k, JSON.stringify(content), id, epoch0);
      if (s.key !== k || s.locking || s.rekeying || s.sessionEpoch !== epoch0 || s.sessionFingerprint !== print0) return;
      if (s.cache.get(id) !== cur || store.getVault(id) !== token || !store.isLocked(id)) return;
      if (store.setVault(id, next, false)) s.cache.set(id, { ...cur, vault: next });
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
  function readChain(k: CryptoKey, fp: string, raw?: readonly (readonly [string, unknown])[]): Promise<ChainRead> {
    return readChainOf(store, k, fp, raw);
  }


  /**
   * Wpisy z kopii lokalnej o poprawnym kształcie, które odpakowuje `k` — bez tych już obecnych w `have` i starszych niż
   * `deadline` (domyślnie 180 dni: inne urządzenie mogło je świadomie usunąć — przegląd poprawek K7, L-1).
   */
  function localChain(k: CryptoKey, fp: string, have: ReadonlySet<string>, deadline?: number): Promise<RetiredKey[]> {
    return localChainOf(now, k, fp, have, deadline);
  }


  async function loadRetired(): Promise<void> {
    const k = s.key;
    const m = s.meta();
    if (!k || !m) return;
    const raw = store.getRetiredEntries();
    const cleaned = await readChain(k, await metaFingerprint(m), raw);
    const ttlFrom = now() - RETIRED_TTL_FAILED_MS;
    const open: OpenRetired[] = [];
    for (const e of cleaned.valid) {
      if (e.retiredAt < ttlFrom) continue;
      try { open.push({ key: await openRetired(k, e), epoch: e.epoch, mapKey: retiredMapKey(e.epoch, e.fp) }); } catch { /* sprawdzony w readChain */ }
    }
    if (s.key !== k) return;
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
        const k = s.key;
        await loadRetired();
        if (s.key !== k || !retiredKeys.length || !s.failed.size) continue;
        for (const id of [...s.failed]) {
          const token = store.getVault(id);
          if (token && s.key === k) await decryptOne(id, token);
        }
        s.emit();
      } while (retryAgain && s.key);
    })().finally(() => { retryRun = null; });
    return retryRun;
  }

  /**
   * Wygaszanie i sprzątanie łańcucha po odblokowaniu (§3.6): wpisy, które nie przechodzą walidacji albo nie
   * odpakowują się bieżącym kluczem, i wpisy po terminie (90 dni; 180 przy niepustym `failed`) — najwyżej 16, jedna
   * transakcja. Z kopii lokalnej wracają tylko wpisy, które odpakowują się bieżącym kluczem i nie wygasły (C-26).
   */
  async function maintainRetired(): Promise<void> {
    const k = s.key;
    const m = s.meta();
    if (!k || !m || s.locking) return;
    const fp = await metaFingerprint(m);
    const raw = store.getRetiredEntries();
    // Przegląd K3, M-2 i K7, M-1: najpierw wpisy o poprawnym kształcie — śmieci posortowane przed nimi nie wypchną ich z okna.
    const c = await readChain(k, fp, raw);
    const deadline = now() - (s.failed.size ? RETIRED_TTL_FAILED_MS : RETIRED_TTL_MS);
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
    if (s.key !== k || s.locking || s.rekeying) return;
    if (remove.size || add.size) {
      s.ownMetaWrite = true;
      try { store.updateRetired(remove, add); } finally { s.ownMetaWrite = false; }
      logDiag("info", "vault", `łańcuch kluczy: usunięte ${remove.size}, przywrócone ${add.size}`);
    }
    writeRetiredLocal(kept);
    if (remove.size || add.size) await reloadRetiredAndRetry();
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

  /** Znacznik odzysku notatki (do pokazania na karcie) albo `undefined`. */
  function recoveredInfo(id: string): RecoveredMark | undefined {
    return s.key && !s.locking ? s.cache.get(id)?.content.recovered : undefined;
  }

  /** Użytkownik sprawdził odzyskaną notatkę: znacznik znika zwykłym zapisem. */
  function confirmRecovered(id: string): void {
    const entry = s.cache.get(id);
    if (!s.key || s.locking || !entry?.content.recovered) return;
    const { recovered: _r, ...content } = entry.content;
    s.cache.set(id, { ...entry, content, dirty: true });
    schedule(id);
    s.emit();
  }

  return {
    /** Otwarte wycofane klucze tej sesji — zawsze bieżąca tablica (podmieniana przy wczytaniu). */
    openKeys: (): readonly OpenRetired[] => retiredKeys,
    /** Trwające ponowienie odczytu `failed` albo `null`. */
    retrying: (): Promise<void> | null => retryRun,
    /** K4: klucz przyjęty z obcego skarbca odnawia limit prób jak nowy wpis. */
    forgetSeen: (mapKey: string): void => { seenRetired.delete(mapKey); },
    tryRetired, adoptRecovered, retiredChanged, readChain, localChain, loadRetired, reloadRetiredAndRetry, maintainRetired,
    clearRetiredSession, recoveredInfo, confirmRecovered,
  };
}
