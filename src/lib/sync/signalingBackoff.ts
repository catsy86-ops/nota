/**
 * Pilnowanie serwera łączącego urządzenia (krok 3.4): czy odpowiada i jak często próbować.
 *
 * `status` z `y-webrtc` mówi tylko „próbuję się łączyć”, więc stan bierzemy z samych połączeń. Klient z `lib0` ponawia
 * bez końca najrzadziej co 2,5 s, także po wyłączeniu synchronizacji (połączenia są wspólne i biblioteka ich nie zamyka).
 * Pierwsze próby zostają jego, dalsze prowadzimy sami: 5 s, 10 s, 20 s… najwyżej co 5 minut.
 */
export interface SignalingConnLike {
  connected: boolean;
  unsuccessfulReconnects: number;
  shouldConnect: boolean;
  connect(): void;
}

export interface SignalingHealth { up: number; total: number; silent: boolean }
export interface SignalingWatch { retryNow(): void; stop(): void }

/** Tyle szybkich prób robi sam klient. */
const FAST_TRIES = 4;
const FIRST_WAIT_MS = 5_000;
export const MAX_WAIT_MS = 5 * 60_000;
/** Tyle czekamy na odpowiedź, zanim powiemy „Serwer nie odpowiada” (wolna sieć komórkowa zdąży). */
export const SILENT_AFTER_MS = 20_000;
const TICK_MS = 1_000;

/** `connections` czytane przy każdym takcie; `onHealth` tylko przy zmianie. */
export function watchSignaling(connections: () => readonly SignalingConnLike[], onHealth: (health: SignalingHealth) => void): SignalingWatch {
  const plan = new Map<SignalingConnLike, { at: number; wait: number }>();
  const unique = () => [...new Set(connections())];
  let downSince = Date.now();
  let last: SignalingHealth = { up: 0, total: 0, silent: false };

  const pace = (conn: SignalingConnLike) => {
    if (conn.connected) {
      // Po udanym połączeniu klient znów sam pilnuje szybkiego powrotu.
      plan.delete(conn);
      conn.shouldConnect = true;
      return;
    }
    const next = plan.get(conn);
    if (!next) {
      if (conn.unsuccessfulReconnects < FAST_TRIES) return;
      conn.shouldConnect = false;
      plan.set(conn, { at: Date.now() + FIRST_WAIT_MS, wait: FIRST_WAIT_MS });
      return;
    }
    if (Date.now() < next.at) return;
    // Jedna próba: gniazdo już powstało, a `shouldConnect = false` nie pozwala klientowi ponowić jej od razu.
    conn.connect();
    conn.shouldConnect = false;
    next.wait = Math.min(next.wait * 2, MAX_WAIT_MS);
    next.at = Date.now() + next.wait;
  };

  const tick = () => {
    const conns = unique();
    conns.forEach(pace);
    const up = conns.filter((c) => c.connected).length;
    if (up > 0 || conns.length === 0) downSince = Date.now();
    const health = { up, total: conns.length, silent: Date.now() - downSince >= SILENT_AFTER_MS };
    if (health.up !== last.up || health.total !== last.total || health.silent !== last.silent) onHealth(health);
    last = health;
  };

  /** Próba od razu i odstępy od początku: start, powrót do karty, powrót sieci. */
  const retryNow = () => {
    for (const conn of unique()) {
      if (conn.connected) continue;
      const waiting = plan.delete(conn);
      if (waiting || !conn.shouldConnect) conn.connect();
    }
  };

  retryNow();
  tick();
  const timer = setInterval(tick, TICK_MS);
  return {
    retryNow,
    stop() {
      clearInterval(timer);
      for (const conn of unique()) if (!conn.connected) conn.shouldConnect = false;
    },
  };
}
