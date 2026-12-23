import { describe, expect, it } from "vitest";
import { addJournalEntry, addMarkedNote, revertJournalEntry, setTestProtocol, setWorkAccepted, updateJournalEntry } from "./journalActions";
import { cleanEntry, type JournalEntry } from "./journalEntry";
import { cleanSignature } from "./signature";
import { getStudy } from "./studyProjection";

const T0 = Date.UTC(2026, 11, 2, 10);
const SIG = "c".repeat(64);
const test = { medium: "water" as const, bar: 9, minutes: 30, drop: 0, ok: true };
const read = (id: string) => getStudy().journal.find((e) => e.id === id)!;
const edit = (e: JournalEntry, over: Partial<JournalEntry>) =>
  updateJournalEntry(e.id, { kind: e.kind, topic: null, text: over.text ?? e.text, site: e.site, at: over.at ?? e.at, resolved: null, images: e.images, ...(e.test ? { test: e.test } : {}), base: e }, T0 + 5000)!;

describe("zgoda klienta dotyczy treści, którą widział (audyt D9)", () => {
  const work = (site: string) => {
    const e = addMarkedNote({ site, text: "Zawór pod zlewem", extraWork: true, workAmount: 180 }, T0)!;
    return setWorkAccepted(e.id, { via: "sign", signature: SIG, at: T0 + 1000 })!;
  };

  it("zmiana treści cofa robotę do „czeka na zgodę”, „Cofnij” oddaje zgodę i podpis", () => {
    const before = read(work("Zgoda A").id);
    expect(before).toMatchObject({ workAccepted: T0 + 1000, workSignature: SIG });
    const saved = edit(before, { text: "Zawór pod zlewem i drugi w łazience" });
    expect(saved.workAccepted).toBeUndefined();
    expect(read(before.id)).toMatchObject({ extraWork: true, workAmount: 180 });
    expect(read(before.id).workSignature).toBeUndefined();
    revertJournalEntry(before);
    expect(read(before.id)).toMatchObject({ workAccepted: T0 + 1000, workSignature: SIG, text: "Zawór pod zlewem" });
  });

  it("poprawka samej daty zostawia zgodę; dotyczy to też zgód sprzed odcisku", () => {
    const e = read(work("Zgoda B").id);
    expect(edit(e, { at: T0 - 60_000 }).workAccepted).toBe(T0 + 1000);
    const { workPrint: _p, ...old } = read(e.id);
    expect(cleanEntry(old)).toMatchObject({ workAccepted: T0 + 1000 });
  });

  it("scalenie dwóch telefonów: zgoda pod inną kwotą albo treścią nie liczy się jako zgoda", () => {
    const e = read(work("Zgoda C").id);
    expect(cleanEntry({ ...e, workAmount: 400 })!.workAccepted).toBeUndefined();
    expect(cleanEntry({ ...e, text: "Co innego" })).toMatchObject({ extraWork: true });
    expect(cleanEntry({ ...e, text: "Co innego" })!.workAccepted).toBeUndefined();
  });
});

describe("podpis próby po scaleniu dwóch telefonów (audyt P17)", () => {
  it("inne wartości albo data niż w chwili podpisu: podpis nie przechodzi, zdjęcie i instalacja zostają", () => {
    const e = addJournalEntry({ kind: "ok", topic: null, text: "Próba", site: "Zgoda D", images: ["1".repeat(64)], test }, T0)!;
    const signed = setTestProtocol(e.id, { system: "co", photo: "1".repeat(64), signer: "Anna", signature: SIG }, T0 + 1000)!;
    expect(cleanEntry(signed)).toMatchObject({ testSignature: SIG, testSigner: "Anna" });
    const merged = cleanEntry({ ...signed, test: { ...test, bar: 6 } })!;
    expect(merged).toMatchObject({ testSystem: "co", testPhoto: "1".repeat(64) });
    expect(merged.testSignature).toBeUndefined();
    expect(merged.testSigner).toBeUndefined();
    expect(cleanEntry({ ...signed, at: T0 + 86_400_000 })!.testSignature).toBeUndefined();
  });
});

it("podpis z datą spoza kalendarza odpada zamiast wywracać okno podpisu (audyt D13)", () => {
  expect(cleanSignature({ image: SIG, name: "Anna", at: 1e300 })).toBeUndefined();
  expect(cleanSignature({ image: SIG, name: "Anna", at: T0 })).toMatchObject({ at: T0 });
});
