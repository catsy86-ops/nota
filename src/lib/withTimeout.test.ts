import { afterEach, describe, expect, it, vi } from "vitest";
import { withTimeout } from "./withTimeout";

afterEach(() => { vi.useRealTimers(); });

describe("withTimeout", () => {
  it("oddaje wynik albo błąd obietnicy", async () => {
    await expect(withTimeout(Promise.resolve(3), 50, "cisza")).resolves.toBe(3);
    await expect(withTimeout(Promise.reject(new Error("inny")), 50, "cisza")).rejects.toThrow("inny");
  });

  it("milcząca obietnica kończy się błędem po limicie", async () => {
    vi.useFakeTimers();
    const r = expect(withTimeout(new Promise(() => undefined), 8000, "cisza")).rejects.toThrow("cisza");
    await vi.advanceTimersByTimeAsync(8000);
    await r;
  });
});
