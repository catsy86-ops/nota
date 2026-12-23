import { afterEach, describe, expect, it, vi } from "vitest";
import { restRun } from "./restRun";

afterEach(() => restRun.set(null));

describe("restRun", () => {
  it("powiadamia o nowej przerwie i o jej końcu, a po wypisaniu milczy", () => {
    const seen = vi.fn();
    const off = restRun.subscribe(seen);
    restRun.set({ startedAt: 1, until: 91 });
    expect(restRun.get()).toEqual({ startedAt: 1, until: 91 });
    restRun.set(null);
    expect(seen).toHaveBeenCalledTimes(2);
    off();
    restRun.set({ startedAt: 2, until: 92 });
    expect(seen).toHaveBeenCalledTimes(2);
  });

  it("ta sama przerwa nie budzi słuchaczy (harmonogram alarmów nie liczy się od nowa)", () => {
    restRun.set({ startedAt: 1, until: 91 });
    const seen = vi.fn();
    const off = restRun.subscribe(seen);
    restRun.set({ startedAt: 1, until: 91 });
    expect(seen).not.toHaveBeenCalled();
    restRun.set({ startedAt: 1, until: 121 });
    expect(seen).toHaveBeenCalledTimes(1);
    off();
  });
});
