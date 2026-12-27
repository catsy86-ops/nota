import { beforeEach, describe, expect, it } from "vitest";
import { clearJournalDraft, getJournalDraft, patchJournalDraft } from "./draft";
import { closeJournalSheet, getJournalEditForm, openJournalEdit, openJournalSheet, patchJournalEditForm } from "./entrySheet";
import { placePhoto } from "./photoEntry";
import { addJournalEntry, getStudy, setSite, updateJournalEntry } from "./store";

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

  it("ściana: wpis przy etapie zakrycia; poprawka treści zostawia ścianę, zmiana budowy ją zdejmuje", () => {
    const item = { site: site(), caption: "Salon · Ściana 2", at: 1000, target: { room: "r1", wall: "2" } };
    placePhoto(ref("9"), item);
    placePhoto(ref("9"), item);
    const got = getStudy().journal.filter((e) => e.room === "r1");
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ site: item.site, wall: "2", stage: "zakrycie", images: [ref("9")], captions: { [ref("9")]: "Salon · Ściana 2" } });
    const edit = { kind: "ok" as const, topic: null, text: "Poprawiony", images: got[0].images, resolved: null };
    expect(updateJournalEntry(got[0].id, { ...edit, site: item.site })).toMatchObject({ room: "r1", wall: "2" });
    expect(updateJournalEntry(got[0].id, { ...edit, site: site() })).not.toHaveProperty("wall");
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

  it("edycja zamknięta przed innym wpisem: zdjęcie dokończone później czeka w jej zmianach", () => {
    const s = site();
    const [x, y] = ["X", "Y"].map((text) => addJournalEntry({ kind: "ok", topic: null, text, site: s })!);
    openJournalEdit(x);
    closeJournalSheet();
    openJournalEdit(y);
    closeJournalSheet();
    patchJournalEditForm({ images: [ref("3")] }, x.id);
    expect(getJournalEditForm(x.id)!.images).toEqual([ref("3")]);
  });

  it("zmiana budowy wpisu zdejmuje punkt poprzedniej, poprawka tekstu go zostawia", () => {
    const s = site();
    const e = addJournalEntry({ kind: "ok", topic: null, text: "Punkt", site: s, point: "p9" })!;
    updateJournalEntry(e.id, { ...e, topic: null, resolved: null, text: "Punkt 2", base: e } as never);
    expect(entry(e.id).point).toBe("p9");
    const now = entry(e.id);
    updateJournalEntry(e.id, { ...now, topic: null, resolved: null, site: site(), base: now } as never);
    expect(entry(e.id).point).toBeUndefined();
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
