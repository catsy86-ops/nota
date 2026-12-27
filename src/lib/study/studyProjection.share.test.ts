import { describe, it, expect, beforeEach } from "vitest";
import {
  addJournalEntry, getStudy, moveTopic, removeJournalEntry, restoreJournalEntry, sanitizeStudy, saveSiteCard, setSite, setSiteArchived, setSiteShortages, siteDirectoryOf,
  updateJournalEntry,
} from "./store";
import { findSiteByName, siteDirectory, siteKey } from "./sites";
import { resetStudyForTests, yStudy } from "./data";
import { itemKey } from "./siteItems";
import { TOPICS } from "./content";
import { yjsStore } from "@/lib/yjsStore";

// P3.1: projekcja zachowuje referencje niezmienionych części — selektory (`useStudySlice`) nie przerysowują bez potrzeby.

beforeEach(async () => {
  localStorage.clear();
  await yjsStore.resetForTests();
  resetStudyForTests();
});

describe("getStudy — współdzielenie struktury", () => {
  it("braki ponad limit (dopisane na dwóch telefonach): karta mówi, ilu nie widać, także po zmianie innej karty", () => {
    saveSiteCard("dom", { name: "Dom", address: "", investor: "" });
    const items = yjsStore.doc.getMap<unknown>("studySiteItems");
    for (let i = 0; i < 43; i++) items.set(itemKey("dom", "short", `b${i}`), { id: `b${i}`, text: `Brak ${i}`, qty: "", status: "missing", at: i + 1 });
    expect(getStudy().sites.dom.shortages).toHaveLength(40);
    expect(getStudy().shortagesDropped).toEqual({ dom: 3 });
    saveSiteCard("inna", { name: "Inna", address: "", investor: "" });
    expect(getStudy().shortagesDropped).toEqual({ dom: 3 });
    for (let i = 0; i < 3; i++) items.delete(itemKey("dom", "short", `b${i}`));
    expect(getStudy().shortagesDropped).toEqual({});
  });

  it("zapis karty budowy nie zmienia dziennika; nowy wpis zachowuje poprzednie wpisy", () => {
    setSite("Lipowa 5");
    addJournalEntry({ kind: "note", topic: null, text: "start" }, 1000);
    const id = findSiteByName(siteDirectoryOf(getStudy()), "Lipowa 5")!.id;
    const before = getStudy();
    setSiteShortages(id, [{ id: "b1", text: "kolano 20", qty: "2", status: "missing" }] as never);
    const after = getStudy();
    expect(after).not.toBe(before);
    expect(after.journal).toBe(before.journal);
    expect(after.custom).toBe(before.custom);

    addJournalEntry({ kind: "note", topic: null, text: "drugi" }, 2000);
    const next = getStudy();
    expect(next.journal).not.toBe(after.journal);
    expect(next.journal[0]).toBe(after.journal[0]);
  });

  it("zmiana tablicy Nauki nie zmienia dziennika ani spisu budów", () => {
    setSite("Lipowa 5");
    addJournalEntry({ kind: "note", topic: null, text: "start" }, 1000);
    const before = getStudy();
    const dir = siteDirectoryOf(before);
    moveTopic(TOPICS[0].id, "doing");
    const after = getStudy();
    expect(after.board).not.toBe(before.board);
    expect(after.journal).toBe(before.journal);
    expect(after.sites).toBe(before.sites);
    expect(siteDirectoryOf(after)).toBe(dir);
  });

  it("2.8: po każdej zmianie spis budów jak liczony od zera, a budowa bez zmian to ten sam obiekt", () => {
    saveSiteCard("lipowa", { name: "Lipowa 5", address: "", investor: "" }, 1000);
    saveSiteCard("polna", { name: "Polna 2", address: "", investor: "" }, 2000);
    const first = addJournalEntry({ kind: "problem", topic: null, text: "start", site: "Lipowa 5" }, 3000)!;
    addJournalEntry({ kind: "note", topic: null, text: "drugi", site: "Polna 2" }, 4000);
    const polna = () => siteDirectoryOf(getStudy()).find((x) => x.id === "polna");
    const kept = polna();
    const edit = (text: string, site = "Lipowa 5") => updateJournalEntry(first.id, { kind: "problem", topic: null, text, site, at: 3000, resolved: null }, 6000);
    const steps: Record<string, () => void> = {
      "tekst wpisu": () => { const dir = siteDirectoryOf(getStudy()); edit("inny"); expect(siteDirectoryOf(getStudy())).toBe(dir); },
      "nowy wpis zmienia kolejność": () => { addJournalEntry({ kind: "note", topic: null, text: "x", site: "Lipowa 5" }, 5000); expect(siteDirectoryOf(getStudy())[0].id).toBe("lipowa"); },
      "wpis bez siteId": () => yStudy.addEntry({ id: "stary", at: 10, kind: "note", topic: null, text: "s", site: "Stara", checked: [], images: [] }),
      "nowsza nazwa budowy bez karty": () => { yStudy.addEntry({ id: "nowszy", at: 20, kind: "note", topic: null, text: "n", site: "STARA", checked: [], images: [] }); expect(siteDirectoryOf(getStudy()).find((x) => x.id === siteKey("Stara"))!.name).toBe("STARA"); },
      "nazwa budowy": () => { saveSiteCard("lipowa", { name: "Lipowa 7", address: "", investor: "" }); expect(getStudy().journal.find((e) => e.id === first.id)!.site).toBe("Lipowa 7"); },
      "archiwum": () => setSiteArchived("lipowa", true, 7000),
      "usunięcie i „Cofnij”": () => { const gone = removeJournalEntry(first.id)!; expect(siteDirectoryOf(getStudy()).find((x) => x.id === "lipowa")!.open).toBe(0); restoreJournalEntry(gone); },
      "wpis przechodzi na nową budowę": () => edit("inny", "Krótka 1"),
    };
    for (const [name, step] of Object.entries(steps)) {
      siteDirectoryOf(getStudy());
      step();
      const s = getStudy();
      // Głęboka kopia dokumentu omija pamięć wpisów i kart — to pełne przeliczenie.
      const { shortagesDropped: _, ...full } = sanitizeStudy(s, structuredClone(yStudy.get()));
      expect(s, name).toMatchObject(full);
      expect(siteDirectoryOf(s), name).toEqual(siteDirectory(full.sites, full.journal));
      expect(polna(), name).toBe(kept);
    }
  });
});
