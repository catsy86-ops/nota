import { beforeEach, describe, expect, it } from "vitest";
import { yjsStore } from "@/lib/yjsStore";
import { resetStudyForTests, yStudy } from "./data";
import type { JournalEntry } from "./journalEntry";
import { reopenProblem, revertJournalEntry, swapEntryImages } from "./journalActions";
import { addCustomTopic, removeCustomTopic } from "./learnActions";
import { attachPhotoEntry, photoSiteId } from "./photoEntry";
import { getSitePoints, restoreRoom, savePoint } from "./pointsStore";
import { freeSiteId, siteKey } from "./sites";
import { remapEntryImages } from "./sitePackageIo";
import { saveSiteCard, setSiteShortages, siteDirectoryOf } from "./store";
import { setShortagePlace } from "./shortages";
import { getStudy } from "./studyProjection";

/** Błędy z audytu Pracy 2026-12-23 sprawdzane przez prawdziwy zapis w Yjs. */
const T0 = Date.UTC(2026, 11, 2, 10);
const ref = (c: string) => c.repeat(64);
const entryOf = (id: string) => getStudy().journal.find((e) => e.id === id)!;

beforeEach(async () => {
  localStorage.clear();
  await yjsStore.resetForTests();
  resetStudyForTests();
});

describe("zmniejszanie zdjęć przy archiwizacji (D1)", () => {
  const full: JournalEntry = {
    id: "w1", at: T0, added: T0, kind: "ok", topic: null, text: "Próba", site: "Lipowa", siteId: siteKey("Lipowa"), checked: [],
    images: [ref("a"), ref("b")], captions: { [ref("a")]: "pion" }, drawnFrom: { [ref("a")]: ref("c") },
    dimensions: { [ref("b")]: [{ from: [0.1, 0.1], to: [0.5, 0.5], text: "35 cm" }] },
    level: 1.5, barcode: "590", summary: "skrót", supply: "site", test: { medium: "water", bar: 9, minutes: 30, drop: 0, ok: true },
    testSystem: "co", testPhoto: ref("b"), testSigner: "Anna", testSigned: T0, testSignature: ref("d"),
  };

  it("podmienia klucze zdjęć i nie rusza żadnego innego pola", () => {
    yStudy.addEntry(full);
    const before = entryOf("w1");
    expect(before).toMatchObject({ level: 1.5, supply: "site", testPhoto: ref("b") });
    swapEntryImages("w1", new Map([[ref("a"), ref("1")], [ref("b"), ref("2")]]));
    const after = entryOf("w1");
    expect(after).toEqual({
      ...before, images: [ref("1"), ref("2")], captions: { [ref("1")]: "pion" }, drawnFrom: { [ref("1")]: ref("c") },
      dimensions: { [ref("2")]: before.dimensions![ref("b")] }, testPhoto: ref("2"),
    });
  });

  it("zdjęcie manometru w paczce .budowa idzie pod nowy klucz, a bez zdjęcia odpada (D2, B17)", () => {
    expect(remapEntryImages(full, new Map([[ref("b"), ref("2")]])).testPhoto).toBe(ref("2"));
    expect(remapEntryImages(full, new Map()).testPhoto).toBeUndefined();
  });
});

describe("nowa budowa pod dawną nazwą (B1)", () => {
  it("dostaje własne id, a karta po zmianie nazwy zostaje nietknięta", () => {
    const id = siteKey("Kowalski");
    saveSiteCard(id, { name: "Kowalski", address: "Lipowa 5", investor: "Jan" });
    saveSiteCard(id, { name: "Kowalski Lipowa 5", address: "Lipowa 5", investor: "Jan" });
    const next = freeSiteId(siteDirectoryOf(getStudy()), "Kowalski");
    expect(next).not.toBe(id);
    saveSiteCard(next, { name: "Kowalski", address: "", investor: "" });
    const dir = siteDirectoryOf(getStudy());
    expect(dir.map((s) => s.name).sort()).toEqual(["Kowalski", "Kowalski Lipowa 5"]);
    expect(dir.find((s) => s.id === id)).toMatchObject({ address: "Lipowa 5", investor: "Jan" });
    expect(freeSiteId([], "Kowalski")).toBe(id);
  });
});

describe("pola, które da się zdjąć (D3)", () => {
  it("miejsce braku wraca na „cała budowa”", () => {
    saveSiteCard("s", { name: "S", address: "", investor: "" });
    const list = () => siteDirectoryOf(getStudy()).find((x) => x.id === "s")!.shortages ?? [];
    setSiteShortages("s", [{ id: "b", text: "Klej", qty: "", status: "missing", at: T0, place: "Łazienka" }], []);
    expect(list()[0].place).toBe("Łazienka");
    setSiteShortages("s", setShortagePlace(list(), "b", ""), list());
    expect(list()[0].place).toBeUndefined();
  });

  it("stawka punktu znika, gdy punkt przestaje być zrobiony", () => {
    const p = { id: "p", room: "r", type: "umywalka", sides: [], steps: {}, order: 0 };
    restoreRoom("s", { room: { id: "r", name: "Łazienka", order: 0 }, points: [{ ...p, rate: 100 }] });
    savePoint("s", p);
    expect(getSitePoints("s").points[0].rate).toBeUndefined();
  });
});

describe("ponowne otwarcie usterki (B8)", () => {
  it("wraca „do naprawy” bez dawnego „do sprawdzenia”, a cofnięcie oddaje datę naprawy", () => {
    yStudy.addEntry({ id: "u", at: T0, kind: "problem", topic: null, text: "Cieknie", site: "S", checked: [], images: [], faultStage: "check", faultStageAt: T0, resolved: T0 + 5 });
    const before = reopenProblem("u")!;
    expect(entryOf("u").resolved ?? entryOf("u").faultStage ?? entryOf("u").faultStageAt).toBeUndefined();
    revertJournalEntry(before);
    expect(entryOf("u")).toMatchObject({ resolved: T0 + 5, faultStage: "check" });
    expect(reopenProblem("nie-ma")).toBeNull();
  });
});

describe("zdjęcie z kolejki po zmianie nazwy budowy (B13)", () => {
  it("trafia do tej samej budowy pod nową nazwą, a nie do nowej o starej nazwie", () => {
    saveSiteCard("b-1", { name: "Lipowa", address: "", investor: "" });
    const id = photoSiteId("Lipowa");
    saveSiteCard("b-1", { name: "Lipowa 5 m. 2", address: "", investor: "" });
    expect(attachPhotoEntry(ref("a"), "Lipowa", { siteId: id, at: T0 })).toBe("ok");
    expect(getStudy().journal[0]).toMatchObject({ siteId: "b-1", site: "Lipowa 5 m. 2", images: [ref("a")] });
    // Budowa w międzyczasie usunięta: zdjęcie nie ginie, zostaje pod nazwą z chwili zrobienia.
    expect(attachPhotoEntry(ref("b"), "Polna", { siteId: "nie-ma", at: T0 + 3_600_000 })).toBe("ok");
    expect(getStudy().journal.find((e) => e.images[0] === ref("b"))?.site).toBe("Polna");
  });
});

describe("„Cofnij” usunięcia własnego tematu (B18)", () => {
  it("wraca temat z pytaniami, ich powtórkami i błędami", () => {
    const topic = addCustomTopic("Pompy ciepła")!;
    const q = { kind: "question" as const, id: "c-pytanie", topic: topic.id, question: "COP?", correct: "4", wrong: [] as [], explanation: "" };
    yStudy.addCustom(q as never);
    yStudy.recordAnswers("2026-12-23", [{ id: q.id, ok: false }]);
    const undo = removeCustomTopic(topic.id);
    expect(getStudy().custom).toHaveLength(0);
    undo();
    expect(getStudy().custom.map((c) => c.id).sort()).toEqual([topic.id, q.id].sort());
    expect(getStudy().review[q.id]).toMatchObject({ lapses: 1 });
    expect(getStudy().missed[q.id]).toBeTruthy();
  });
});
