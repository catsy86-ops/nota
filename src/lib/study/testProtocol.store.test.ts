import { describe, expect, it } from "vitest";
import { yjsStore } from "@/lib/yjsStore";
import { addJournalEntry, setTestProtocol, updateJournalEntry } from "./journalActions";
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

  it("wpis bez próby — nic", () => {
    const e = addJournalEntry({ kind: "ok", topic: null, text: "Zwykły", site: "Protokół B" }, T0)!;
    expect(setTestProtocol(e.id, { system: "woda", photo: null, signer: "" })).toBeNull();
  });
});
