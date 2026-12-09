import { describe, it, expect, beforeEach } from "vitest";
import { getStudy, setSite, addJournalEntry, siteDirectoryOf, setSiteShortages, moveTopic } from "./store";
import { findSiteByName } from "./sites";
import { resetStudyForTests } from "./data";
import { TOPICS } from "./content";
import { yjsStore } from "@/lib/yjsStore";

// P3.1: projekcja zachowuje referencje niezmienionych części — selektory (`useStudySlice`) nie przerysowują bez potrzeby.

beforeEach(async () => {
  localStorage.clear();
  await yjsStore.resetForTests();
  resetStudyForTests();
});

describe("getStudy — współdzielenie struktury", () => {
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
});
