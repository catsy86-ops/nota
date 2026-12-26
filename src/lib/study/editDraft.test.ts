import { beforeEach, describe, expect, it } from "vitest";
import { dropEditDraft, EDIT_DRAFTS_MAX, getEditDraft, putEditDraft, sanitizeEditDrafts } from "./editDraft";
import { closeJournalSheet, discardJournalEdit, getJournalEditBase, getJournalEditForm, journalEditImageRefs, openJournalEdit, patchJournalEditForm } from "./entrySheet";
import type { JournalEntry } from "./journalEntry";
import { JOURNAL_EDITS_KEY } from "./keys";

const entry = (id: string, text = "stary"): JournalEntry => ({ id, at: 1000, kind: "ok", topic: null, text, site: "Lipowa 5", siteId: "lipowa-5", checked: [], images: [], fittings: [] });
const REF = "a".repeat(64);

/** Krok 1.2 planu: zamknięcie edycji zapisanego wpisu nie gubi tekstu ani zdjęcia. */
describe("niezapisane zmiany wpisu", () => {
  beforeEach(() => {
    closeJournalSheet();
    for (const id of ["a", "b"]) discardJournalEdit(id);
    localStorage.clear();
  });

  it("zamknięcie i ponowne otwarcie oddaje treść razem z bazą sprzed edycji", () => {
    openJournalEdit(entry("a"));
    patchJournalEditForm({ text: "poprawiony", images: [REF] });
    closeJournalSheet();
    expect(getJournalEditForm()).toBeNull();
    expect(JSON.parse(localStorage.getItem(JOURNAL_EDITS_KEY)!).a.form.text).toBe("poprawiony");
    // W międzyczasie wpis zmienił się na innym urządzeniu — baza zostaje z chwili pierwszego otwarcia.
    openJournalEdit(entry("a", "z telefonu"));
    expect(getJournalEditForm()).toMatchObject({ text: "poprawiony", images: [REF] });
    expect(getJournalEditBase()!.text).toBe("stary");
  });

  it("sama zmiana źródła materiału też czeka, a próba w zamkniętej edycji dalej biegnie", async () => {
    openJournalEdit(entry("a"));
    patchJournalEditForm({ supply: "site" });
    expect(getEditDraft("a")!.form.supply).toBe("site");
    const { getRunningTests } = await import("./runningTest");
    expect(getRunningTests()).toEqual([]);
    patchJournalEditForm({ test: { startedAt: 5 } as never });
    closeJournalSheet();
    expect(getRunningTests()).toMatchObject([{ startedAt: 5 }]);
  });

  it("otwarcie bez zmian i powrót do pierwotnej treści nic nie zostawiają", () => {
    openJournalEdit(entry("a"));
    patchJournalEditForm({ site: "Lipowa 5" });
    expect(getEditDraft("a")).toBeUndefined();
    patchJournalEditForm({ text: "x" });
    expect(getEditDraft("a")).toBeDefined();
    patchJournalEditForm({ text: "stary" });
    expect(getEditDraft("a")).toBeUndefined();
  });

  it("zdjęcie gotowe po zamknięciu trafia do swojego wpisu, nie do otwartego w międzyczasie", () => {
    openJournalEdit(entry("a"));
    closeJournalSheet();
    openJournalEdit(entry("b"));
    patchJournalEditForm({ images: [REF] }, "a");
    expect(getJournalEditForm()!.images).toEqual([]);
    expect(getEditDraft("a")!.form.images).toEqual([REF]);
    expect(journalEditImageRefs()).toContain(REF);
  });

  it("po zapisie albo odrzuceniu spóźniona zmiana nie wskrzesza edycji", () => {
    openJournalEdit(entry("a"));
    patchJournalEditForm({ text: "x" });
    discardJournalEdit("a");
    closeJournalSheet();
    patchJournalEditForm({ images: [REF] }, "a");
    expect(getEditDraft("a")).toBeUndefined();
  });

  it("uszkodzony zapis daje pustą listę, a limit usuwa najstarsze", () => {
    expect(sanitizeEditDrafts({}, "zepsute")).toEqual({});
    expect(sanitizeEditDrafts({}, { a: { form: { id: "a" }, base: { id: "a" } } })).toEqual({});
    openJournalEdit(entry("a"));
    const form = getJournalEditForm()!;
    for (let i = 0; i <= EDIT_DRAFTS_MAX; i++) putEditDraft({ form: { ...form, id: `n${i}` }, base: entry(`n${i}`), savedAt: i });
    expect(getEditDraft("n0")).toBeUndefined();
    expect(getEditDraft(`n${EDIT_DRAFTS_MAX}`)).toBeDefined();
    for (let i = 0; i <= EDIT_DRAFTS_MAX; i++) dropEditDraft(`n${i}`);
  });
});
