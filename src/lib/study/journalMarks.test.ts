import { describe, expect, it } from "vitest";
import { yjsStore } from "@/lib/yjsStore";
import { addMarkedNote, setWorkAccepted, updateJournalEntry } from "./journalActions";
import { cleanEntry, cleanNoteMarks } from "./journalEntry";
import { journalRefsIn } from "./journalRefs";
import { yStudy } from "./data";

const REF = "a".repeat(64);
const NOW = new Date(2026, 11, 2, 10).getTime();

describe("decyzje i roboty dodatkowe — dane (P2.1, P2.2)", () => {
  it("cleanNoteMarks: tylko przy notatce, kwota zaokrąglona, akceptacja tylko z poprawnym sposobem", () => {
    expect(cleanNoteMarks({ kind: "ok", decidedBy: "Inwestor" })).toEqual({});
    expect(cleanNoteMarks({ kind: "note", decidedBy: "  Pani Nowak  " })).toEqual({ decidedBy: "Pani Nowak" });
    expect(cleanNoteMarks({ kind: "note", extraWork: true, workAmount: 350.456, workAccepted: NOW, workAcceptVia: "sign", workSignature: REF }))
      .toEqual({ extraWork: true, workAmount: 350.46, workAccepted: NOW, workAcceptVia: "sign", workSignature: REF });
    expect(cleanNoteMarks({ kind: "note", extraWork: true, workAmount: -5, workAccepted: NOW, workAcceptVia: "fax" as never })).toEqual({ extraWork: true });
    expect(cleanNoteMarks({ kind: "note", extraWork: true, workAccepted: NOW, workAcceptVia: "sms", workSignature: REF })).toEqual({ extraWork: true, workAccepted: NOW, workAcceptVia: "sms" });
  });

  it("cleanEntry zachowuje oznaczenia (kopia, drugi telefon)", () => {
    const e = cleanEntry({ id: "x", at: NOW, kind: "note", topic: null, text: "Przesunąć stelaż", site: "Lipowa 5", checked: [], images: [], decidedBy: "Inwestor" });
    expect(e?.decidedBy).toBe("Inwestor");
  });

  it("decyzja i roboty: zapis, edycja tekstu zostawia oznaczenia, akceptacja i jej cofnięcie", () => {
    const d = addMarkedNote({ site: "Lipowa 5", text: "Stelaż WC 20 cm w lewo", decidedBy: "Pani Nowak" }, NOW)!;
    expect(d).toMatchObject({ kind: "note", decidedBy: "Pani Nowak" });
    const w = addMarkedNote({ site: "Lipowa 5", text: "Dodatkowy zawór pod zlewem", extraWork: true, workAmount: 180 }, NOW)!;
    expect(w).toMatchObject({ extraWork: true, workAmount: 180 });

    updateJournalEntry(w.id, { kind: "note", topic: null, text: "Dodatkowy zawór pod zlewem kuchennym", site: "Lipowa 5", at: w.at, resolved: null, base: w }, NOW + 1000);
    const edited = yStudy.get().journal.find((e) => e.id === w.id)!;
    expect(edited).toMatchObject({ text: "Dodatkowy zawór pod zlewem kuchennym", extraWork: true, workAmount: 180 });

    expect(setWorkAccepted(w.id, { via: "sign", signature: REF, at: NOW + 2000 })).toMatchObject({ workAccepted: NOW + 2000, workAcceptVia: "sign", workSignature: REF });
    expect(journalRefsIn(yjsStore.doc).has(REF)).toBe(true);
    const undone = setWorkAccepted(w.id, null)!;
    expect(undone.workAccepted).toBeUndefined();
    expect(yStudy.get().journal.find((e) => e.id === w.id)!.workSignature).toBeUndefined();
  });
});
