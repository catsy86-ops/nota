import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CWICZENIA } from "@/lib/storage/names";

const load = () => import("./deload");
beforeEach(() => { localStorage.clear(); vi.resetModules(); });
afterEach(() => localStorage.clear());

describe("odrzucenie „tydzień lżej”", () => {
  it("zapamiętuje poniedziałek i czyta go po ponownym starcie", async () => {
    const m = await load();
    const { result } = renderHook(() => m.useDeloadDismissed());
    expect(result.current).toBeNull();
    act(() => m.dismissDeload("2026-12-21"));
    expect(result.current).toBe("2026-12-21");
    vi.resetModules();
    const again = await load();
    expect(renderHook(() => again.useDeloadDismissed()).result.current).toBe("2026-12-21");
  });

  it.each(['"wczoraj"', "5", "{}", "{zepsute"])("zły zapis %s = nieodrzucone", async (raw) => {
    localStorage.setItem(CWICZENIA.deloadDismissed, raw);
    const m = await load();
    expect(renderHook(() => m.useDeloadDismissed()).result.current).toBeNull();
  });
});
