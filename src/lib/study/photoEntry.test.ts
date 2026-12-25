import { beforeEach, describe, expect, it } from "vitest";
import { clearJournalDraft, getJournalDraft, patchJournalDraft } from "./draft";
import { closeJournalSheet, getJournalEditForm, openJournalEdit, openJournalSheet, patchJournalEditForm } from "./entrySheet";
import { placePhoto } from "./photoEntry";
import { addJournalEntry, getStudy, setSite } from "./store";

const ref = (c: string) => c.repeat(64);
const entry = (id: string) => getStudy().journal.find((e) => e.id === id)!;
let n = 0;
/** Osobna budowa na test: dziennik jest wspólny dla pliku. */
const site = () => `Lipowa ${++n}`;

beforeEach(() => { closeJournalSheet(); clearJournalDraft(); });

describe("placePhoto: zdjęcie dokończone po przerwie (1.4)", () => {
  it("punkt: wpis z podpisem i punktem; powtórka nie dubluje", () => {
    const item = { site: site(), caption: "Łazienka, Umywalka", at: 1000, target: { point: "p1" } };
    placePhoto(ref("a"), item);
    placePhoto(ref("a"), item);
    const got = getStudy().journal.filter((e) => e.point === "p1");
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ site: item.site, text: "Punkt: Łazienka, Umywalka", images: [ref("a")] });
  });

  it("usterka: zdjęcie po naprawie; usunięta usterka daje zwykły wpis", () => {
    const s = site();
    const e = addJournalEntry({ kind: "problem", topic: null, text: "Cieknie", site: s })!;
    placePhoto(ref("b"), { site: s, at: 1000, target: { faultAfter: e.id } });
    expect(entry(e.id).after).toEqual([ref("b")]);
    placePhoto(ref("c"), { site: s, at: 1000, target: { faultAfter: "nie-ma" } });
    expect(getStudy().journal.some((x) => x.site === s && x.images.includes(ref("c")))).toBe(true);
  });

  it("szkic z treścią na tej samej budowie dostaje zdjęcie, pusty albo z innej budowy — nie", () => {
    const s = site();
    setSite(s);
    patchJournalDraft({ text: "Robota", site: s });
    placePhoto(ref("d"), { site: s, at: 1000, target: { draft: true } });
    expect(getJournalDraft().images).toEqual([ref("d")]);
    placePhoto(ref("e"), { site: "Inna 1", at: 1000, target: { draft: true } });
    clearJournalDraft();
    placePhoto(ref("f"), { site: s, at: 1000, target: { draft: true } });
    expect(getJournalDraft().images).toEqual([]);
    for (const [r, where] of [["e", "Inna 1"], ["f", s]]) expect(getStudy().journal.some((x) => x.site === where && x.images.includes(ref(r)))).toBe(true);
    openJournalSheet();
    placePhoto(ref("0"), { site: s, at: 1000, target: { draft: true } });
    expect(getJournalDraft()).toMatchObject({ images: [ref("0")], site: s });
  });

  it("edycja: do niezapisanych zmian, a gdy ich nie ma — do wpisu", () => {
    const s = site();
    const e = addJournalEntry({ kind: "ok", topic: null, text: "Rury", site: s })!;
    placePhoto(ref("1"), { site: s, at: 1000, target: { edit: e.id } });
    expect(entry(e.id).images).toEqual([ref("1")]);
    openJournalEdit(entry(e.id));
    patchJournalEditForm({ text: "Rury i kształtki" });
    placePhoto(ref("2"), { site: s, at: 1000, target: { edit: e.id } });
    expect(getJournalEditForm(e.id)!.images).toEqual([ref("1"), ref("2")]);
    expect(entry(e.id).images).toEqual([ref("1")]);
  });
});
