import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/registerSW", () => ({ swRegistering: () => Promise.resolve(), subscribeSwInfo: () => () => {} }));

const sw = { getRegistration: vi.fn(), register: vi.fn() };
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** Worker, który odpowiada dopiero od `from`-tego pytania. */
const worker = (from: number) => {
  let n = 0;
  return { postMessage: (_m: unknown, [port]: MessagePort[]) => { if (++n >= from) port.postMessage({ total: 1, have: 1, workTotal: 1, workHave: 1 }); } };
};
async function start(auto = false) {
  const { useOfflineReady } = await import("./offlineReady");
  return renderHook(() => useOfflineReady(auto));
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: sw });
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

it("zablokowane dane strony: „nieobsługiwane”, a nie wieczne „Sprawdzam pliki…”", async () => {
  sw.getRegistration.mockRejectedValue(new DOMException("blocked", "SecurityError"));
  const { result } = await start();
  await wait(10);
  expect(result.current.state.kind).toBe("unsupported");
});

it("pyta ponownie workera, który nie zdążył odpowiedzieć", async () => {
  sw.getRegistration.mockResolvedValue({ active: worker(2) });
  const { result } = await start();
  await wait(4100);
  expect(result.current.state.kind).toBe("checking");
  await wait(1100);
  await vi.waitFor(() => expect(result.current.state.kind).toBe("ready"));
});

it("instalacja, która ciągle pada, rusza sama najwyżej trzy razy", async () => {
  const installing = { postMessage: () => {} };
  let tries = 0;
  let current: object | undefined;
  sw.getRegistration.mockImplementation(async () => current);
  sw.register.mockImplementation(async () => { tries++; current = { installing }; window.setTimeout(() => { current = undefined; }, 500); return { active: null }; });
  await start(true);
  for (let i = 0; i < 12; i++) await wait(5200);
  expect(tries).toBe(3);
});
