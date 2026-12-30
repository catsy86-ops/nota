import { describe, expect, it, vi } from "vitest";

async function loadFresh(raw: string | null) {
  localStorage.clear();
  if (raw !== null) localStorage.setItem("kaczy.study.learnShown.v1", raw);
  vi.resetModules();
  return import("./learnShown");
}

describe("Nauka do ukrycia (D-2)", () => {
  it("domyślnie widoczna; zapisane „false” ją chowa; śmieci wracają do widocznej", async () => {
    expect((await loadFresh(null)).learnShownStore.get()).toBe(true);
    expect((await loadFresh("false")).learnShownStore.get()).toBe(false);
    expect((await loadFresh(JSON.stringify("nie"))).learnShownStore.get()).toBe(true);
  });
});
