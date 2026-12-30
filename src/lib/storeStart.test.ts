import { beforeEach, describe, expect, it, vi } from "vitest";
import { POWLOKA } from "@/lib/storage/names";

const store = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/native/platform", async (orig) => ({ ...(await orig<object>()), isStoreBuild: () => store.on, isPackagedApp: () => true }));

/** Świeży start: magazyny czytają `localStorage` przy wczytaniu modułu. */
async function start(saved: Record<string, string> = {}) {
  localStorage.clear();
  for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, v);
  vi.resetModules();
  (await import("./storeStart")).applyStoreStart();
  const [h, b, s, l, p] = await Promise.all([import("./hiddenViews"), import("./bottomSlot"), import("./startView"), import("./study/learnShown"), import("./purpose")]);
  return { hidden: h.hiddenViewsStore.get(), slot: b.bottomSlotStore.get(), view: s.startViewStore.get(), learn: l.learnShownStore.get(), applyPurpose: p.applyPurpose, h, s, l };
}

const UNTOUCHED = { hidden: [], slot: "reminders", view: "last", learn: true };

describe("wersja z Google Play zaczyna od Pracy", () => {
  beforeEach(() => { store.on = true; });

  it("nowa instalacja: Praca na start i na pasku, bez Długów, Ćwiczeń i Nauki", async () => {
    expect(await start()).toMatchObject({ hidden: ["debts", "cwiczenia"], slot: "study", view: "study", learn: false });
  });

  it.each([
    [POWLOKA.tourSeen, "1"],
    [POWLOKA.bottomSlot, '"reminders"'],
  ])("aktualizacja starszej aplikacji (%s) niczego nie chowa", async (key, value) => {
    expect(await start({ [key]: value })).toMatchObject(UNTOUCHED);
  });

  it("własny wybór działów zostaje", async () => {
    expect(await start({ [POWLOKA.hiddenViews]: '["shifts"]' })).toMatchObject({ hidden: ["shifts"], learn: true });
  });

  it("zwykły APK i strona zaczynają jak dotąd", async () => {
    store.on = false;
    expect(await start()).toMatchObject(UNTOUCHED);
  });

  it("„Wszystko” w samouczku przywraca schowane działy i zwykły start", async () => {
    const r = await start();
    r.applyPurpose("all");
    expect([r.h.hiddenViewsStore.get(), r.l.learnShownStore.get(), r.s.startViewStore.get()]).toEqual([[], true, "last"]);
  });
});
