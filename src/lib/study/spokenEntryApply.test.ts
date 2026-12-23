import { beforeEach, describe, expect, it, vi } from "vitest";

const setSiteShortages = vi.fn();
vi.mock("@/lib/study/store", () => ({ setSiteShortages: (...a: unknown[]) => setSiteShortages(...a), setSiteStages: vi.fn() }));
const toast = { error: vi.fn(), success: vi.fn() };
vi.mock("@/lib/notify", () => ({ toast }));

const { applySpokenEntry } = await import("./spokenEntryApply");
const { SHORTAGES_MAX } = await import("./shortages");

function run(spoken: string, card?: object) {
  let text = "";
  applySpokenEntry(spoken, {
    setText: (f: unknown) => { text = typeof f === "function" ? (f as (t: string) => string)(text) : String(f); },
    recentSites: card ? ["Lipowa 5"] : [], knownFittings: [], site: card ? "Lipowa 5" : "",
    dir: card ? [{ id: "s-1", name: "Lipowa 5", address: "", investor: "", ...card }] : [],
    pickSite: vi.fn(), patch: vi.fn(), getForm: () => ({}),
  } as unknown as Parameters<typeof applySpokenEntry>[1]);
  return text;
}

beforeEach(() => { setSiteShortages.mockReset(); toast.error.mockReset(); toast.success.mockReset(); });

describe("B6: podyktowany brak nie przepada", () => {
  it("bez wybranej budowy zostaje w treści wpisu, a komunikat o tym mówi", () => {
    expect(run("brakuje rotopiany")).toMatch(/^Braki: Rotopiany/);
    expect(setSiteShortages).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Braki są tylko w treści wpisu", expect.anything());
  });

  it("przy pełnej liście niezapisany brak trafia do treści", () => {
    const shortages = Array.from({ length: SHORTAGES_MAX }, (_, i) => ({ id: `d${i}`, text: `Brak ${i}`, qty: "", status: "missing", at: i }));
    expect(run("brakuje rotopiany", { shortages })).toMatch(/^Braki: Rotopiany/);
    expect(toast.error).toHaveBeenCalled();
  });

  it("zapisany brak nie powtarza się w treści", () => {
    expect(run("brakuje rotopiany", { shortages: [] })).not.toMatch(/Braki:/);
    expect(setSiteShortages).toHaveBeenCalledTimes(1);
  });
});
