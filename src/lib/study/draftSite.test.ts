import { beforeEach, describe, expect, it } from "vitest";
import { clearJournalDraft, draftElsewhere, draftSiteName, draftSitePin, EMPTY_DRAFT, getJournalDraft, patchJournalDraft, sanitizeDraft } from "./draft";

const dir = [{ id: "l", name: "Lipowa 5" }, { id: "p", name: "Polna 2" }];
const type = (text: string, site: string, id?: string) => patchJournalDraft({ ...draftSitePin(site, id), text });

/** Krok 1.3 planu: niedokończony wpis zostaje na budowie, na której go zaczęto. */
describe("budowa szkicu", () => {
  beforeEach(clearJournalDraft);

  it("pusty szkic idzie za bieżącą budową, a szkic z treścią zostaje przy swojej", () => {
    expect(draftSiteName(getJournalDraft(), "Polna 2", dir)).toBe("Polna 2");
    type("rura", "Lipowa 5", "l");
    type("rura i zawór", "Polna 2", "p");
    expect(draftSiteName(getJournalDraft(), "Polna 2", dir)).toBe("Lipowa 5");
    expect(draftElsewhere("Polna 2")).toBe(true);
    expect(draftElsewhere("Lipowa 5")).toBe(false);
  });

  it("po zmianie nazwy budowy szkic pokazuje nową nazwę", () => {
    type("rura", "Lipowa 5", "l");
    expect(draftSiteName(getJournalDraft(), "Polna 2", [{ id: "l", name: "Lipowa 5a" }])).toBe("Lipowa 5a");
  });

  it("wyczyszczony tekst zwalnia budowę, a zapis wpisu ją kasuje", () => {
    type("rura", "Lipowa 5", "l");
    type("", "Polna 2", "p");
    expect(draftSiteName(getJournalDraft(), "Polna 2", dir)).toBe("Polna 2");
    type("nowy", "Polna 2", "p");
    expect(getJournalDraft().siteId).toBe("p");
    clearJournalDraft();
    expect(getJournalDraft().site).toBeUndefined();
  });

  it("starszy szkic bez budowy bierze bieżącą, a zapisany oddaje swoją", () => {
    expect(draftSiteName(sanitizeDraft(EMPTY_DRAFT, { text: "x" }), "Polna 2", dir)).toBe("Polna 2");
    expect(sanitizeDraft(EMPTY_DRAFT, { text: "x", site: "Lipowa 5", siteId: "l" })).toMatchObject({ site: "Lipowa 5", siteId: "l" });
  });
});
