import { quotePrint } from "./jobs";
import { describe, expect, it } from "vitest";
import { cleanSignature, SIGNATURE_NAME_MAX, signatureCovers } from "./signature";
import { cleanSite, siteKey } from "./sites";
import { buildHandover, handoverPrint, handoverText, signatureStale } from "./handover";
import type { JournalEntry } from "./journalEntry";

const IMG = "a".repeat(64);
const sig = { image: IMG, name: "Jan Kowalski", at: new Date(2026, 10, 1, 15).getTime() };

describe("podpis klienta (P2.4)", () => {
  it("cleanSignature przyjmuje tylko klucz obrazu i moment, skraca imię", () => {
    expect(cleanSignature(sig)).toEqual(sig);
    expect(cleanSignature({ ...sig, name: "  Jan   Kowalski " })).toEqual(sig);
    expect(cleanSignature({ ...sig, name: "x".repeat(200) })?.name).toHaveLength(SIGNATURE_NAME_MAX);
    expect(cleanSignature({ ...sig, name: 5 })?.name).toBe("");
    // Obcy klucz (np. data URL albo adres) i brak momentu — odrzucone, karta zostaje bez podpisu.
    expect(cleanSignature({ ...sig, image: "data:image/png;base64,AAAA" })).toBeUndefined();
    expect(cleanSignature({ ...sig, image: "https://example.com/p.png" })).toBeUndefined();
    expect(cleanSignature({ ...sig, at: 0 })).toBeUndefined();
    expect(cleanSignature(null)).toBeUndefined();
  });

  it("karta budowy zachowuje podpis, a uszkodzony pomija", () => {
    const base = { id: "b-1", name: "Lipowa 5", address: "", investor: "", created: 1 };
    expect(cleanSite({ ...base, signature: sig })?.signature).toEqual(sig);
    expect(cleanSite({ ...base, signature: { image: "zly" } })).not.toHaveProperty("signature");
  });

  it("protokół niesie podpis; tekst mówi tylko, kto i kiedy podpisał", () => {
    const card = { id: siteKey("Lipowa 5"), name: "Lipowa 5", address: "", investor: "Jan Kowalski" };
    expect(buildHandover([], card).signature).toBeNull();
    const h = buildHandover([], { ...card, signature: sig });
    expect(h.signature).toEqual(sig);
    const text = handoverText(h);
    expect(text).toContain("Odbiór podpisał: Jan Kowalski, 01.11.2026");
    expect(text).not.toContain(IMG);
    expect(handoverText(buildHandover([], { ...card, signature: { ...sig, name: "" } }))).toContain("Odbiór podpisał: inwestor,");
  });
});

describe("podpis klienta — imię bez znaków sterujących", () => {
  it("usuwa przełączniki kierunku tekstu i znaki sterujące", () => {
    expect(cleanSignature({ ...sig, name: "Jan\u202E ikswoloK\u0007" })?.name).toBe("Jan ikswoloK");
    expect(cleanSignature({ ...sig, name: "Anna\u2066 Nowak\u2069" })?.name).toBe("Anna Nowak");
  });
});

describe("A3: protokół zmieniony po podpisie", () => {
  const AT = new Date(2026, 10, 1, 15).getTime();
  const card = { id: siteKey("Lipowa 5"), name: "Lipowa 5", address: "", investor: "Jan", stages: [{ id: "a", name: "Rozprowadzenie", done: AT - 5000 }, { id: "b", name: "Montaż" }] };
  const entry = (over: object) => ({ id: "e", at: AT - 9000, added: AT - 9000, kind: "ok", topic: null, text: "Próba", site: "Lipowa 5", siteId: card.id, checked: [], images: [], ...over }) as JournalEntry;
  const test = { medium: "water" as const, bar: 9, minutes: 30, drop: 0, ok: true };
  const points = { rooms: [{ id: "r", name: "Łazienka", order: 0 }], points: [{ id: "p", room: "r", type: "umywalka", sides: [], steps: { podejscie: AT - 100 }, order: 0 }] } as never;
  const journal = [entry({ test })];
  const signed = { ...card, signature: { ...sig, at: AT, print: handoverPrint(journal, card, points) } };

  it("odcisk jest stały między wersjami aplikacji (zmiana tej liczby fałszywie unieważni stare podpisy)", () => {
    expect(handoverPrint(journal, { ...card, stages: [{ id: "a", name: "Etap", done: 5 }] }, undefined)).toMatch(/^[0-9a-f]{8}$/);
    expect(handoverPrint([], { id: "s", stages: [{ id: "a", name: "Etap", done: 5 }] })).toBe("b3f13f72");
  });

  it("wycena zmieniona po podpisie unieważnia też protokół; podpis bez odcisku wyceny zostaje", () => {
    const job = { scope: "Kran", items: [{ id: "1", kind: "labor" as const, name: "Montaż", qty: 1, unit: "usł.", price: 100, order: 0 }] };
    const withQuote = { ...signed, signature: { ...signed.signature, quote: quotePrint(job) } };
    expect(signatureStale(journal, withQuote, points, job)).toBe(false);
    expect(signatureStale(journal, withQuote, points, { ...job, scope: "Kran i pralka" })).toBe(true);
    expect(signatureStale(journal, signed, points, { ...job, scope: "Kran i pralka" })).toBe(false);
  });

  it("bez zmian — ważny; zmiana próby, uwaga, etap, punkt i zdjęcie — nieważny", () => {
    expect(signatureStale(journal, signed, points)).toBe(false);
    expect(signatureStale([entry({ test: { ...test, ok: false } })], signed, points)).toBe(true);
    expect(signatureStale([...journal, entry({ id: "f", kind: "problem", text: "Przeciek" })], signed, points)).toBe(true);
    expect(signatureStale([entry({ test, images: [IMG] })], signed, points)).toBe(true);
    expect(signatureStale(journal, { ...signed, stages: [card.stages[0], { ...card.stages[1], done: AT + 1 }] }, points)).toBe(true);
    expect(signatureStale(journal, signed, undefined)).toBe(true);
    // Zwykła notatka nie jest na protokole; wpis innej budowy też nie.
    expect(signatureStale([...journal, entry({ id: "n", kind: "note", text: "Kawa" }), entry({ id: "i", kind: "problem", siteId: "inna", site: "Inna" })], signed, points)).toBe(false);
  });

  it("odbiór częściowy: podpis jest tylko na protokole swojego zakresu, a zmiana w innym pomieszczeniu go nie rusza (P13)", () => {
    const two = { rooms: [{ id: "r", name: "Łazienka", order: 0 }, { id: "k", name: "Kuchnia", order: 1 }], points: [{ id: "p", room: "r", type: "umywalka", sides: [], steps: {}, order: 0 }, { id: "q", room: "k", type: "zlew", sides: [], steps: {}, order: 1 }] };
    const part = { ...card, signature: { ...sig, at: AT, scope: ["r"], print: handoverPrint(journal, card, two as never, ["r"]) } };
    const signedOn = (scope: string[]) => buildHandover(journal, part, AT, two as never, scope).signature?.name;
    expect(signedOn(["r"])).toBe("Jan Kowalski");
    expect(signedOn([])).toBeUndefined();
    expect(signedOn(["r", "k"])).toBeUndefined();
    expect(signatureCovers({}, ["r"])).toBe(true);
    const kitchen = { ...two, points: [two.points[0], { ...two.points[1], steps: { podejscie: AT + 5 } }] };
    expect(signatureStale(journal, part, kitchen as never)).toBe(false);
    const bath = { ...two, points: [{ ...two.points[0], steps: { podejscie: AT + 5 } }, two.points[1]] };
    expect(signatureStale(journal, part, bath as never)).toBe(true);
    expect(cleanSignature({ ...sig, scope: ["r", 5, ""] })?.scope).toEqual(["r"]);
    expect(cleanSignature({ ...sig, scope: [] })).toEqual(sig);
  });

  it("starszy podpis bez odcisku — po datach; protokół i tekst o tym mówią, podpis zostaje", () => {
    const old = { ...card, signature: { ...sig, at: AT } };
    expect(signatureStale(journal, old, points)).toBe(false);
    const later = [...journal, entry({ id: "f", at: AT + 9, added: AT + 9, kind: "problem", text: "Przeciek" })];
    const h = buildHandover(later, old, AT + 99, points);
    expect(h).toMatchObject({ signatureStale: true, signature: { name: "Jan Kowalski" } });
    expect(handoverText(h)).toContain("(treść zmieniono po podpisie)");
    expect(cleanSignature({ ...sig, print: "zły" })).toEqual(sig);
    expect(cleanSignature({ ...sig, print: "0a1b2c3d" })?.print).toBe("0a1b2c3d");
  });
});
