import { beforeEach, describe, expect, it } from "vitest";
import { yjsStore } from "@/lib/yjsStore";
import { addCircuit, copyCircuit, getSiteMeasure, patchCircuit, patchMeasureHead } from "./measureStore";
import { buildSitePackage, parseSitePackage } from "./sitePackage";
import { applySitePackage, importTargets, previewSitePackage } from "./sitePackageIo";
import { journalRefsIn, signatureRefsIn } from "./journalRefs";
import { cutSite, restoreCut } from "./siteRemoval";
import { createYStudy } from "./yStudy";

const IMG = "b".repeat(64);

beforeEach(async () => { await yjsStore.resetForTests(); });

describe("akcje pomiarów", () => {
  it("nowy obwód staje na końcu także po obwodzie z telefonu ze spieszącym zegarem", () => {
    addCircuit("s1", "Gniazda", 5000);
    addCircuit("s1", "Światło", 1000);
    expect(getSiteMeasure("s1").circuits.map((c) => c.name)).toEqual(["Gniazda", "Światło"]);
    expect(addCircuit("s1", "   ")).toBeNull();
  });

  it("kopia obwodu: tuż pod oryginałem, bez wyników, oceny i uwag", () => {
    const a = addCircuit("s1", "Gniazda", 1)!;
    addCircuit("s1", "Światło", 2);
    patchCircuit("s1", a.id, { protection: "B16", pe: 0.3, verdict: "ok", polarity: true, note: "x" });
    const copy = copyCircuit("s1", a.id)!;
    expect(getSiteMeasure("s1").circuits.map((c) => c.name)).toEqual(["Gniazda", "Gniazda 2", "Światło"]);
    expect(copy).toEqual({ id: copy.id, order: 1.5, name: "Gniazda 2", protection: "B16" });
    expect(copyCircuit("s1", "nie-ma")).toBeNull();
  });
});

describe("pomiary razem z resztą danych budowy", () => {
  it("usunięcie budowy zabiera obwody i nagłówek, „Cofnij” je oddaje", () => {
    addCircuit("s1", "Gniazda");
    patchMeasureHead("s1", { person: "Jan" });
    addCircuit("s2", "Inna budowa");
    const study = createYStudy(yjsStore.doc);
    const cut = cutSite(yjsStore.doc, study, "s1");
    expect(getSiteMeasure("s1")).toEqual({ circuits: [], head: {} });
    expect(getSiteMeasure("s2").circuits).toHaveLength(1);
    restoreCut(yjsStore.doc, study, cut);
    expect(getSiteMeasure("s1")).toMatchObject({ circuits: [{ name: "Gniazda" }], head: { person: "Jan" } });
  });

  it("obraz podpisu jest trzymany przez dokument i liczony jako podpis", () => {
    patchMeasureHead("s1", { signature: { image: IMG, name: "Jan", at: 1 } });
    expect(journalRefsIn(yjsStore.doc)).toContain(IMG);
    expect(signatureRefsIn(yjsStore.doc)).toContain(IMG);
  });

  it("paczka .budowa: pomiary przechodzą bez osoby i podpisu, drugi import nic nie zmienia", async () => {
    const a = addCircuit("lipowa-5", "Gniazda")!;
    patchCircuit("lipowa-5", a.id, { iso: 500, isoOver: true });
    patchMeasureHead("lipowa-5", { date: "2026-12-24", person: "Jan Tajny", license: "E/123", meter: "MPI", signature: { image: IMG, name: "Jan Tajny", at: 1 } });
    const now = Date.now();
    const text = JSON.stringify(buildSitePackage({ id: "lipowa-5", name: "Lipowa 5", address: "" }, { entries: [], rooms: [], points: [], measure: getSiteMeasure("lipowa-5") }, { now, access: false }));
    expect(text).not.toMatch(/Tajny|E\/123|bbbb/);

    await yjsStore.resetForTests();
    const parsed = parseSitePackage(text, now);
    if (!parsed.ok) throw new Error("paczka powinna się wczytać");
    const target = importTargets(parsed.pkg).options.at(-1)!;
    const plan = await applySitePackage(parsed.pkg, target);
    expect(plan.counts).toMatchObject({ circuits: 1, circuitsKept: 0 });
    expect(getSiteMeasure(target.id)).toMatchObject({ circuits: [{ id: a.id, name: "Gniazda", iso: 500, isoOver: true }], head: { date: "2026-12-24", meter: "MPI" } });

    const again = previewSitePackage(parsed.pkg, importTargets(parsed.pkg).options[0]);
    expect(again.counts).toMatchObject({ circuits: 0, circuitsKept: 0 });
    patchCircuit(target.id, a.id, { iso: 200, isoOver: undefined });
    expect(previewSitePackage(parsed.pkg, importTargets(parsed.pkg).options[0]).counts).toMatchObject({ circuits: 0, circuitsKept: 1 });
  });

  it("paczka bez pomiarów nie ma pola, więc starszy plik czyta się jak dotąd", () => {
    const pkg = buildSitePackage({ id: "a", name: "A", address: "" }, { entries: [], rooms: [], points: [], measure: { circuits: [], head: { person: "Jan" } } }, { now: 1, access: false });
    expect(pkg).not.toHaveProperty("measure");
  });
});
