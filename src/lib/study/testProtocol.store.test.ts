import { describe, expect, it } from "vitest";
import { yjsStore } from "@/lib/yjsStore";
import { addEntryImage, addJournalEntry, revertJournalEntry, setTestProtocol, updateJournalEntry } from "./journalActions";
import { cleanTestMarks } from "./journalEntry";
import { journalRefsIn } from "./journalRefs";
import { getStudy } from "./studyProjection";

const T0 = Date.UTC(2026, 11, 2, 10);
const IMG = "a".repeat(64);
const SIG = "b".repeat(64);
const test = { medium: "water" as const, bar: 9, minutes: 30, drop: 0, ok: true };

describe("protokół próby we wpisie (P3.1, P3.2)", () => {
  it("czyszczenie: tylko przy próbie, manometr musi być zdjęciem wpisu, moment podpisu tylko z podpisem", () => {
    expect(cleanTestMarks({ testSystem: "co" })).toEqual({});
    expect(cleanTestMarks({ test, images: [IMG], testSystem: "co", testPhoto: IMG, testSigner: " Anna ", testSigned: T0 })).toEqual({ testSystem: "co", testPhoto: IMG, testSigner: "Anna", testSigned: T0 });
    expect(cleanTestMarks({ test, images: [], testSystem: "pary" as never, testPhoto: IMG, testSigned: T0 })).toEqual({});
  });

  it("zdjęcie manometru z okna protokołu dopisuje się do wpisu, do limitu zdjęć (PR4)", () => {
    const e = addJournalEntry({ kind: "ok", topic: null, text: "Próba", site: "Protokół M", images: [], test }, T0)!;
    for (const c of "12345") expect(addEntryImage(e.id, c.repeat(64))).toBe(true);
    expect(addEntryImage(e.id, "1".repeat(64))).toBe(true);
    expect(addEntryImage(e.id, "6".repeat(64))).toBe(false);
    expect(getStudy().journal.find((x) => x.id === e.id)!.images).toHaveLength(5);
    expect(setTestProtocol(e.id, { system: "co", photo: "5".repeat(64), signer: "" }, T0)).toMatchObject({ testPhoto: "5".repeat(64) });
    expect(addEntryImage("nie-ma", IMG)).toBe(false);
  });

  it("zapis z podpisem; poprawka treści zostawia protokół; podpis chroniony przed odśmiecaniem", () => {
    const e = addJournalEntry({ kind: "ok", topic: null, text: "Próba pionu", site: "Protokół A", images: [IMG], test }, T0)!;
    const saved = setTestProtocol(e.id, { system: "co", photo: IMG, signer: "Anna Nowak", signature: SIG }, T0 + 1000)!;
    expect(saved).toMatchObject({ testSystem: "co", testPhoto: IMG, testSigner: "Anna Nowak", testSignature: SIG, testSigned: T0 + 1000 });
    expect(journalRefsIn(yjsStore.doc).has(SIG)).toBe(true);

    const base = getStudy().journal.find((x) => x.id === e.id)!;
    updateJournalEntry(e.id, { kind: "ok", topic: null, text: "Próba pionu i poziomów", site: base.site, at: base.at, resolved: null, images: [IMG], test, base }, T0 + 2000);
    expect(getStudy().journal.find((x) => x.id === e.id)).toMatchObject({ testSystem: "co", testPhoto: IMG, testSignature: SIG });

    // Ten sam podpis i osoba — moment podpisu bez zmian; usunięcie podpisu i osoby — bez momentu.
    expect(setTestProtocol(e.id, { system: "co", photo: null, signer: "Anna Nowak" }, T0 + 5000)!.testSigned).toBe(T0 + 1000);
    const cleared = setTestProtocol(e.id, { system: "co", photo: null, signer: "", signature: null }, T0 + 6000)!;
    expect(cleared.testSignature).toBeUndefined();
    expect(cleared.testSigned).toBeUndefined();
    expect(cleared.testPhoto).toBeUndefined();
  });

  it("A2: zmiana wyniku, daty albo instalacji zdejmuje podpis; „Cofnij” go przywraca", () => {
    const e = addJournalEntry({ kind: "ok", topic: null, text: "Próba", site: "Protokół C", test }, T0)!;
    const signed = setTestProtocol(e.id, { system: "woda", photo: null, signer: "Anna", signature: SIG }, T0 + 1000)!;
    const edit = (over: object) => updateJournalEntry(e.id, { kind: "ok", topic: null, text: "Próba", site: signed.site, at: signed.at, resolved: null, test, base: signed, ...over }, T0 + 2000)!;
    // Ta sama próba z inną kolejnością pól to nie zmiana.
    expect(edit({ test: { ok: true, drop: 0, minutes: 30, bar: 9, medium: "water" } }).testSignature).toBe(SIG);
    const changed = edit({ test: { ...test, drop: 1, ok: false } });
    expect(changed).not.toHaveProperty("testSignature");
    expect(changed).not.toHaveProperty("testSigner");
    expect(changed).not.toHaveProperty("testSigned");
    expect(changed.testSystem).toBe("woda");
    revertJournalEntry(signed);
    expect(getStudy().journal.find((x) => x.id === e.id)).toMatchObject({ testSignature: SIG, testSigned: T0 + 1000, test });
    expect(edit({ at: T0 - 5000 })).not.toHaveProperty("testSignature");
    revertJournalEntry(signed);
    expect(setTestProtocol(e.id, { system: "co", photo: null, signer: "Anna" }, T0 + 3000)!.testSignature).toBeUndefined();
  });

  it("wpis bez próby — nic", () => {
    const e = addJournalEntry({ kind: "ok", topic: null, text: "Zwykły", site: "Protokół B" }, T0)!;
    expect(setTestProtocol(e.id, { system: "woda", photo: null, signer: "" })).toBeNull();
  });
});
