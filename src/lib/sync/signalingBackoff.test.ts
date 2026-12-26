import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_WAIT_MS, SILENT_AFTER_MS, watchSignaling, type SignalingHealth } from "./signalingBackoff";

/** Jak `WebsocketClient` z lib0: sam ponawia co 2,5 s, dopóki `shouldConnect`. */
class DeadConn {
  connected = false;
  unsuccessfulReconnects = 0;
  shouldConnect = true;
  tries: number[] = [];
  alive = false;
  constructor() { this.setup(); }
  private setup = () => {
    if (!this.shouldConnect || this.connected) return;
    this.tries.push(Date.now());
    if (this.alive) { this.connected = true; this.unsuccessfulReconnects = 0; return; }
    this.unsuccessfulReconnects++;
    setTimeout(this.setup, 2500);
  };
  connect() { this.shouldConnect = true; this.setup(); }
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("rzadsze próby połączenia (3.4)", () => {
  it("po kilku szybkich próbach odstęp rośnie do 5 minut", () => {
    const conn = new DeadConn();
    const { stop } = watchSignaling(() => [conn, conn], () => {});
    vi.advanceTimersByTime(60 * 60_000);
    const gaps = conn.tries.slice(1).map((t, i) => t - conn.tries[i]);
    expect(conn.tries.length).toBeLessThan(25); // bez tego ponad 1400
    expect(Math.max(...gaps)).toBeLessThanOrEqual(MAX_WAIT_MS + 1000);
    expect(gaps.at(-1)).toBeGreaterThanOrEqual(MAX_WAIT_MS);
    stop();
    const n = conn.tries.length;
    vi.advanceTimersByTime(MAX_WAIT_MS * 3);
    expect(conn.tries.length).toBe(n);
  });

  it("po udanym połączeniu klient znów sam pilnuje powrotu", () => {
    const conn = new DeadConn();
    const { stop } = watchSignaling(() => [conn, conn], () => {});
    vi.advanceTimersByTime(60_000);
    conn.alive = true;
    vi.advanceTimersByTime(MAX_WAIT_MS);
    expect(conn.connected).toBe(true);
    expect(conn.shouldConnect).toBe(true);
    stop();
  });

  it("mówi o ciszy po 20 s, a po odpowiedzi serwera przestaje", () => {
    const conn = new DeadConn();
    const seen: SignalingHealth[] = [];
    const watch = watchSignaling(() => [conn], (h) => seen.push(h));
    vi.advanceTimersByTime(SILENT_AFTER_MS - 1000);
    expect(seen.at(-1)).toEqual({ up: 0, total: 1, silent: false });
    vi.advanceTimersByTime(2000);
    expect(seen.at(-1)).toEqual({ up: 0, total: 1, silent: true });
    conn.alive = true;
    watch.retryNow(); // powrót do karty nie czeka na zaplanowaną próbę
    expect(conn.connected).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(seen.at(-1)).toEqual({ up: 1, total: 1, silent: false });
    watch.stop();
  });

  it("po wyłączeniu nie próbuje, a nowy start próbuje od razu", () => {
    const conn = new DeadConn();
    watchSignaling(() => [conn], () => {}).stop();
    vi.advanceTimersByTime(60_000);
    const n = conn.tries.length;
    expect(n).toBe(1);
    const again = watchSignaling(() => [conn], () => {});
    expect(conn.tries.length).toBe(n + 1);
    again.stop();
  });

  it("bez połączeń nie zgłasza ciszy", () => {
    const seen: SignalingHealth[] = [];
    const { stop } = watchSignaling(() => [], (h) => seen.push(h));
    vi.advanceTimersByTime(60_000);
    expect(seen).toEqual([]);
    stop();
  });
});
