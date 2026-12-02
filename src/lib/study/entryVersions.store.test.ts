import { describe, expect, it } from "vitest";
import { yjsStore } from "@/lib/yjsStore";
import { yStudy } from "./data";
import { ENTRY_VERSIONS_MAX, VERSION_AFTER_MS } from "./entryVersions";
import { addJournalEntry, updateJournalEntry } from "./journalActions";
import { cutSite, restoreCut } from "./siteRemoval";
import { siteKey } from "./siteKey";
import { getStudy } from "./studyProjection";

const T0 = Date.UTC(2026, 11, 1, 8);

function edit(id: string, text: string, now: number) {
  const base = getStudy().journal.find((x) => x.id === id)!;
  return updateJournalEntry(id, { kind: base.kind, topic: null, text, site: base.site, at: base.at, resolved: null, base }, now);
}

describe("historia zmian wpisu w dokumencie (P2.3)", () => {
  it("poprawka po 24 h dopisuje wersję tym samym zapisem; tego samego dnia — nie", () => {
    const e = addJournalEntry({ kind: "ok", topic: null, text: "Pierwsza treść", site: "Wersje A" }, T0)!;
    edit(e.id, "Literówka poprawiona", T0 + 60_000);
    expect(yStudy.entryVersions().get(e.id)).toBeUndefined();

    let updates = 0;
    const count = () => { updates++; };
    yjsStore.doc.on("update", count);
    edit(e.id, "Druga treść", T0 + VERSION_AFTER_MS + 1);
    yjsStore.doc.off("update", count);
    expect(updates).toBe(1);
    expect(yStudy.entryVersions().get(e.id)!.map((v) => v.text)).toEqual(["Literówka poprawiona"]);
  });

  it(`zostaje ${ENTRY_VERSIONS_MAX} najnowszych wersji`, () => {
    const e = addJournalEntry({ kind: "ok", topic: null, text: "v0", site: "Wersje B" }, T0)!;
    for (let i = 1; i <= ENTRY_VERSIONS_MAX + 2; i++) edit(e.id, `v${i}`, T0 + VERSION_AFTER_MS + i * 1000);
    expect(yStudy.entryVersions().get(e.id)!.map((v) => v.text)).toEqual(["v6", "v5", "v4", "v3", "v2"]);
  });

  it("usunięcie budowy zabiera wersje jej wpisów, „Cofnij” je oddaje", () => {
    const e = addJournalEntry({ kind: "ok", topic: null, text: "przed", site: "Wersje C" }, T0)!;
    edit(e.id, "po", T0 + 2 * VERSION_AFTER_MS);
    const cut = cutSite(yjsStore.doc, yStudy, siteKey("Wersje C"));
    expect(cut.study.versions).toHaveLength(1);
    expect(yStudy.entryVersions().get(e.id)).toBeUndefined();
    restoreCut(yjsStore.doc, yStudy, cut);
    expect(yStudy.entryVersions().get(e.id)!.map((v) => v.text)).toEqual(["przed"]);
  });
});
