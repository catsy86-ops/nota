import { createPersistedStore } from "@/lib/persistedStore";
import { toast } from "@/lib/notify";
import type { PrivateNotes } from "@/lib/privateNotes";
import { SIGNALS, SKARBIEC } from "@/lib/storage/names";
import { setScreenSecure } from "@/lib/native/privacyScreen";

/** Minuty bezczynności do automatycznej blokady; 0 = nigdy (do zamknięcia karty). */
export const AUTOLOCK_CHOICES = [1, 5, 15, 30, 0] as const;
const DEFAULT_AUTOLOCK_MINUTES = 5;
/** Ukrycie karty dłużej niż wybrany czas blokuje skarbiec. Domyślnie minuta; 0 = nie blokuj po ukryciu. */
export const HIDDEN_LOCK_CHOICES = [1, 5, 15, 0] as const;
const DEFAULT_HIDDEN_LOCK_MINUTES = 1;

const store = createPersistedStore<number>(SKARBIEC.autoLock, DEFAULT_AUTOLOCK_MINUTES, {
  merge: (def, stored) => ((AUTOLOCK_CHOICES as readonly number[]).includes(Number(stored)) ? Number(stored) : def),
});

export const setAutoLockMinutes = (m: number) => store.set(m);
export const useAutoLockMinutes = () => store.use();

const hiddenStore = createPersistedStore<number>(SKARBIEC.hiddenLock, DEFAULT_HIDDEN_LOCK_MINUTES, {
  merge: (def, stored) => ((HIDDEN_LOCK_CHOICES as readonly number[]).includes(Number(stored)) ? Number(stored) : def),
});

export const setHiddenLockMinutes = (m: number) => hiddenStore.set(m);
export const useHiddenLockMinutes = () => hiddenStore.use();

/**
 * S1.9: atrybut na `<html>`, gdy karta jest w tle przy odblokowanym skarbcu — CSS (`styles/app/effects.css`) rozmywa
 * wtedy całą aplikację, żeby migawka w przełączniku aplikacji nie pokazała prywatnych notatek. To zasłona „na ile się
 * da”: system może zrobić migawkę zanim `visibilitychange` zadziała.
 */
export const PRIVACY_COVER_ATTR = "data-privacy-cover";
const setCover = (on: boolean) => document.documentElement.toggleAttribute(PRIVACY_COVER_ATTR, on);

/** Ostrzeżenie przed auto-blokadą (1.3 planu Skarbca): tyle sekund przed blokadą. */
const LOCK_WARN_MS = 30_000;

/** Tyle po zablokowaniu znika zasłona ekranu: `isUnlocked()` gaśnie, zanim treść zniknie z ekranu. */
const SECURE_OFF_MS = 1000;

const CHANNEL = SIGNALS.vaultChannel;

/**
 * Pilnuje bezczynności i ukrycia karty, dopóki skarbiec jest odblokowany.
 * Czas liczymy z `Date.now()` w momencie zdarzenia, więc uśpiony komputer też blokuje.
 * Ręczne zablokowanie w jednej karcie rozsyła sygnał do pozostałych.
 */
export function startAutoLock(pn: PrivateNotes): () => void {
  let lastActivity = Date.now();
  let hiddenAt: number | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let hiddenTimer: ReturnType<typeof setTimeout> | null = null;
  let warnTimer: ReturnType<typeof setTimeout> | null = null;

  const clearTimers = () => {
    if (idleTimer) clearTimeout(idleTimer);
    if (hiddenTimer) clearTimeout(hiddenTimer);
    if (warnTimer) clearTimeout(warnTimer);
    idleTimer = hiddenTimer = warnTimer = null;
  };

  /** Zaplanuj ostrzeżenie na 30 s przed blokadą; przelicza się, gdy użytkownik był aktywny w międzyczasie. */
  function scheduleWarn() {
    if (warnTimer) clearTimeout(warnTimer);
    warnTimer = null;
    const minutes = store.get();
    if (!pn.isUnlocked() || minutes === 0) return;
    const limit = minutes * 60_000;
    if (limit <= LOCK_WARN_MS) return;
    const delay = limit - LOCK_WARN_MS - (Date.now() - lastActivity);
    warnTimer = setTimeout(() => {
      warnTimer = null;
      if (!pn.isUnlocked()) return;
      if (Date.now() - lastActivity >= limit - LOCK_WARN_MS) {
        toast(`Zablokuję za ${LOCK_WARN_MS / 1000} s`, {
          id: "vault-autolock-warning",
          duration: LOCK_WARN_MS,
          action: { label: `Jeszcze ${minutes} min`, onClick: () => { lastActivity = Date.now(); armIdle(); } },
        });
      } else {
        scheduleWarn();
      }
    }, Math.max(0, delay));
  }

  function armIdle(delay?: number) {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = null;
    const minutes = store.get();
    if (!pn.isUnlocked() || minutes === 0) return;
    const limit = minutes * 60_000;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      if (!pn.isUnlocked()) return;
      const idle = Date.now() - lastActivity;
      if (idle >= limit) void pn.lock();
      else armIdle(limit - idle);
    }, delay ?? limit);
    scheduleWarn();
  }

  const onActivity = () => { lastActivity = Date.now(); };
  const events = ["pointerdown", "keydown", "wheel", "touchstart", "pointermove"] as const;
  events.forEach((e) => window.addEventListener(e, onActivity, { passive: true, capture: true }));

  function onVisibility() {
    setCover(document.visibilityState === "hidden" && pn.isUnlocked());
    // Ponowienie, gdyby pierwsze włączenie zasłony się nie udało.
    if (document.visibilityState === "visible" && pn.isUnlocked()) setScreenSecure(true);
    syncSecure();
    if (document.visibilityState === "hidden") {
      hiddenAt = Date.now();
      if (hiddenTimer) clearTimeout(hiddenTimer);
      const hiddenMs = hiddenStore.get() * 60_000;
      if (hiddenMs === 0) return;
      hiddenTimer = setTimeout(() => { hiddenTimer = null; if (pn.isUnlocked()) void pn.lock(); }, hiddenMs);
    } else {
      if (hiddenTimer) { clearTimeout(hiddenTimer); hiddenTimer = null; }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      const limit = hiddenStore.get() * 60_000;
      if (limit > 0 && away >= limit && pn.isUnlocked()) { void pn.lock(); return; }
      lastActivity = Date.now();
      armIdle();
    }
  }
  document.addEventListener("visibilitychange", onVisibility);

  // APK: system robi podgląd aplikacji, zanim `visibilitychange` zadziała, więc zasłona ekranu trwa cały czas odblokowania.
  // Pierwsze wywołanie zawsze: po przeładowaniu strony okno mogło zostać z dawną flagą.
  let secured = pn.isUnlocked();
  let secureTimer: ReturnType<typeof setTimeout> | null = null;
  setScreenSecure(secured);
  function syncSecure() {
    if (pn.isUnlocked()) {
      if (!secured) setScreenSecure(true);
      secured = true;
    } else if (secured && !secureTimer) {
      secureTimer = setTimeout(() => {
        secureTimer = null;
        // W tle strona się nie odrysowuje; wtedy zdejmie ją `onVisibility` po powrocie.
        if (pn.isUnlocked() || document.visibilityState === "hidden") return;
        secured = false;
        setScreenSecure(false);
      }, SECURE_OFF_MS);
    }
  }

  const offState = pn.subscribe(() => {
    syncSecure();
    if (pn.isUnlocked()) { if (!idleTimer) { lastActivity = Date.now(); armIdle(); } } else { clearTimers(); setCover(false); }
  });
  const offSetting = store.subscribe(() => armIdle());

  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (e) => { if (e.data === "lock" && pn.isUnlocked()) void pn.lock(); };
  } catch { /* brak BroadcastChannel — blokada obejmuje tylko tę kartę */ }

  if (pn.isUnlocked()) armIdle();

  return () => {
    clearTimers();
    events.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }));
    document.removeEventListener("visibilitychange", onVisibility);
    offState();
    offSetting();
    channel?.close();
    setCover(false);
    if (secureTimer) clearTimeout(secureTimer);
    if (secured) setScreenSecure(false);
  };
}

/** Blokuje skarbiec w tej karcie i we wszystkich pozostałych. */
export async function lockEverywhere(pn: PrivateNotes): Promise<void> {
  try {
    const ch = new BroadcastChannel(CHANNEL);
    ch.postMessage("lock");
    ch.close();
  } catch { /* ignore */ }
  await pn.lock();
}
