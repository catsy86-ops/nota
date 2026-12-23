import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DocMigration } from "./registry";
import type { RunnerDeps } from "./runner";

const env = vi.hoisted(() => ({ list: [] as unknown[], run: vi.fn(), save: vi.fn(async () => {}) }));
vi.mock("./registry", async (orig) => ({ ...(await orig<typeof import("./registry")>()), get DOC_MIGRATIONS() { return env.list; } }));
vi.mock("./runner", () => ({ runDocMigrations: env.run }));
vi.mock("@/lib/dailySnapshot", () => ({ saveBeforeReplace: env.save }));

const migration = { id: "2026-12-proba", scope: "dokument", description: "", since: 1, run: () => {}, check: () => null } satisfies DocMigration;
const load = () => import("./start");
beforeEach(() => { localStorage.clear(); vi.resetModules(); env.list = []; env.run.mockReset().mockResolvedValue({ done: [], failed: [], skipped: [] }); env.save.mockReset().mockResolvedValue(undefined); });

describe("startDocMigrations", () => {
  it("pusty rejestr: bez wykonawcy i bez migawki", async () => {
    await (await load()).startDocMigrations();
    expect(env.run).not.toHaveBeenCalled();
    expect(env.save).not.toHaveBeenCalled();
  });

  it("wykonawca dostaje migawkę, licznik porażek z tego urządzenia i zgłoszenie rezygnacji bez dubli", async () => {
    env.list = [migration];
    const m = await load();
    await m.startDocMigrations();
    const deps = env.run.mock.calls[0][2] as RunnerDeps;
    await deps.snapshot();
    expect(env.save).toHaveBeenCalledTimes(1);
    expect(deps.failures.get(migration.id)).toBe(0);
    deps.failures.set(migration.id, 2);
    expect(deps.failures.get(migration.id)).toBe(2);
    deps.onGiveUp?.(migration.id);
    deps.onGiveUp?.(migration.id);
    expect(m.giveUpStore.get()).toEqual([migration.id]);
    // Licznik przeżywa ponowny start — inaczej trzy porażki nigdy by się nie uzbierały.
    vi.resetModules();
    await (await load()).startDocMigrations();
    expect((env.run.mock.calls[1][2] as RunnerDeps).failures.get(migration.id)).toBe(2);
  });

  it("nieudana migawka dochodzi do wykonawcy jako błąd (migracja odłożona)", async () => {
    env.list = [migration];
    env.save.mockRejectedValue(new Error("brak miejsca"));
    await (await load()).startDocMigrations();
    await expect((env.run.mock.calls[0][2] as RunnerDeps).snapshot()).rejects.toThrow("brak miejsca");
  });
});
