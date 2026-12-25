import { describe, it, expect, vi, beforeEach } from "vitest";

const error = vi.fn();
vi.mock("@/lib/notify", () => ({ toast: { error: (...a: unknown[]) => error(...a) } }));
import { copyFailed, ExplainedError, failToast, failureReason, isQuota } from "./failToast";
import { getDiagEntries } from "@/lib/diagnostics";

beforeEach(() => error.mockReset());

describe("failToast — P2.2", () => {
  it("rozpoznaje brak miejsca, brak kawałka aplikacji i odmowę przeglądarki", () => {
    expect(isQuota(new DOMException("x", "QuotaExceededError"))).toBe(true);
    expect(failureReason(new DOMException("x", "QuotaExceededError"))).toMatch(/Brakuje miejsca/);
    expect(failureReason(new ExplainedError("Za duża budowa."))).toBe("Za duża budowa.");
    expect(failureReason(new TypeError("Failed to fetch dynamically imported module: /assets/x.js"))).toMatch(/Brak sieci/);
    expect(failureReason(new DOMException("x", "NotAllowedError"))).toMatch(/nie pozwoliła/);
    expect(failureReason(new Error("coś"))).toMatch(/Diagnostyka/);
  });

  it("pokazuje opis, „Ponów” i zapisuje błąd w diagnostyce", () => {
    const retry = vi.fn();
    failToast("Nie udało się przygotować paczki", new Error("zip padł"), retry);
    const [title, opts] = error.mock.calls[0] as [string, { description: string; action: { label: string; onClick: () => void } }];
    expect(title).toBe("Nie udało się przygotować paczki");
    expect(opts.description).toMatch(/Spróbuj ponownie/);
    opts.action.onClick();
    expect(retry).toHaveBeenCalled();
    expect(getDiagEntries().at(-1)?.message).toMatch(/przygotować paczki — .*zip padł/);
  });

  it("bez „Ponów”, gdy nie ma czego powtórzyć; schowek z podpowiedzią", () => {
    failToast("X");
    expect((error.mock.calls[0][1] as { action?: unknown }).action).toBeUndefined();
    copyFailed();
    expect(error.mock.calls[1]).toEqual(["Nie udało się skopiować", { description: expect.stringMatching(/skopiuj go ręcznie/) }]);
  });
});
