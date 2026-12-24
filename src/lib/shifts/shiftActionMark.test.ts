import { beforeEach, expect, it, vi } from "vitest";
import { putShiftActionMark, takeShiftActionMark } from "./shiftActionMark";

let cache: Map<string, Response>;
const put = (v: unknown) => cache.set("/__shift-action", new Response(JSON.stringify(v)));
beforeEach(() => {
  cache = new Map();
  vi.stubGlobal("caches", { open: async () => ({ match: async (k: string) => cache.get(k)?.clone(), put: async (k: string, r: Response) => { cache.set(k, r); }, delete: async (k: string) => cache.delete(k) }) });
});

it("znacznik działa raz, tylko dla tego dnia i przez 5 minut", async () => {
  expect(await takeShiftActionMark("2026-11-06", 1000)).toBe(false);
  put({ dayKey: "2026-11-06", at: 1000 });
  expect(await takeShiftActionMark("2026-11-06", 2000)).toBe(true);
  expect(await takeShiftActionMark("2026-11-06", 2000)).toBe(false);
  put({ dayKey: "2026-11-05", at: 1000 });
  expect(await takeShiftActionMark("2026-11-06", 2000)).toBe(false);
  put({ dayKey: "2026-11-06", at: 1000 });
  expect(await takeShiftActionMark("2026-11-06", 1000 + 5 * 60_000)).toBe(false);
});

it("znacznik postawiony przez alarm w APK działa tak samo", async () => {
  await putShiftActionMark("2026-11-06", 1000);
  expect(await takeShiftActionMark("2026-11-06", 2000)).toBe(true);
});
