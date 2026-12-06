import { describe, expect, it } from "vitest";
import { buildDemoPackage, DEMO_SITE_ID, isDemoSite } from "./demoSite";
import { removeDemoSite, restoreDemoSite, showDemoSite } from "./demoSiteIo";
import { yjsStore } from "@/lib/yjsStore";
import { addPayment, getSiteBilling, setLump } from "./billingStore";
import { yStudy } from "./data";
import { addJournalEntry } from "./journalActions";
import { getSitePoints } from "./pointsStore";
import { parseSitePackage } from "./sitePackage";
import { dailyReportNudge } from "./reportNudge";
import { entrySiteId, withoutDemoEntries } from "./siteKey";

const NOW = new Date(2026, 11, 2, 10).getTime();

describe("przykładowa budowa (P0.1)", () => {
  it("paczka przechodzi przez czyszczenie paczki `.budowa` bez strat", () => {
    const pkg = buildDemoPackage(NOW);
    const r = parseSitePackage(JSON.stringify(pkg), NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pkg.entries).toHaveLength(4);
    expect(r.pkg.points).toHaveLength(6);
    expect(r.pkg.rooms).toHaveLength(2);
    expect(r.pkg.shortages).toHaveLength(2);
    expect(r.pkg.stages.filter((s) => s.done)).toHaveLength(3);
    const problem = r.pkg.entries.find((e) => e.kind === "problem")!;
    expect(problem.resolved).toBeTypeOf("number");
    expect(problem.solution).toMatch(/wymieniona/);
    expect(Math.max(...r.pkg.entries.map((e) => e.at))).toBeLessThanOrEqual(NOW);
  });

  it("wpisy przykładu nie wołają raportu dnia ani nie liczą się jako dzisiejszy wpis", () => {
    const pkg = buildDemoPackage(NOW);
    const evening = new Date(2026, 11, 2, 23, 30);
    expect(dailyReportNudge(pkg.entries, null, evening, null)).not.toBeNull();
    expect(withoutDemoEntries(pkg.entries)).toHaveLength(0);
    expect(dailyReportNudge(withoutDemoEntries(pkg.entries), null, evening, null)).toBeNull();
  });

  it("pokazanie dwa razy nie dubluje danych, usunięcie zabiera całą budowę i nic poza nią", async () => {
    const other = addJournalEntry({ kind: "ok", text: "Inna budowa", topic: null }, NOW);
    await showDemoSite(NOW);
    await showDemoSite(NOW);
    const s = yStudy.get();
    expect(isDemoSite(DEMO_SITE_ID)).toBe(true);
    expect(s.sites[DEMO_SITE_ID]).toBeDefined();
    expect(s.journal.filter((e) => entrySiteId(e) === DEMO_SITE_ID)).toHaveLength(4);
    expect(getSitePoints(DEMO_SITE_ID).points).toHaveLength(6);

    expect(removeDemoSite().study.entries).toHaveLength(4);
    const after = yStudy.get();
    expect(after.sites[DEMO_SITE_ID]).toBeUndefined();
    expect(after.journal.some((e) => entrySiteId(e) === DEMO_SITE_ID)).toBe(false);
    expect(getSitePoints(DEMO_SITE_ID)).toEqual({ rooms: [], points: [] });
    expect(other).not.toBeNull();
    expect(after.journal.some((e) => e.id === other!.id)).toBe(true);
  });

  it("usunięcie jednym zapisem zabiera też rozliczenie; „Cofnij” oddaje zmiany użytkownika, nie wzorzec", async () => {
    await showDemoSite(NOW);
    const own = addJournalEntry({ kind: "ok", text: "Mój wpis w przykładzie", topic: null, site: yStudy.get().sites[DEMO_SITE_ID]!.name }, NOW + 1);
    setLump(DEMO_SITE_ID, 4200);
    addPayment(DEMO_SITE_ID, { id: "w1", day: "2026-12-02", amount: 1000 });
    const roomsBefore = getSitePoints(DEMO_SITE_ID).rooms.length;

    let updates = 0;
    const count = () => { updates++; };
    yjsStore.doc.on("update", count);
    const cut = removeDemoSite();
    yjsStore.doc.off("update", count);
    expect(updates).toBe(1);
    expect(cut.study.entries.map((e) => e.id)).toContain(own!.id);
    expect(getSiteBilling(DEMO_SITE_ID).lump).toBeUndefined();
    expect(getSiteBilling(DEMO_SITE_ID).payments).toEqual([]);

    restoreDemoSite(cut);
    const s = yStudy.get();
    expect(s.sites[DEMO_SITE_ID]).toBeDefined();
    expect(s.journal.find((e) => e.id === own!.id)?.text).toBe("Mój wpis w przykładzie");
    expect(s.journal.filter((e) => entrySiteId(e) === DEMO_SITE_ID)).toHaveLength(5);
    expect(getSiteBilling(DEMO_SITE_ID).lump).toBe(4200);
    expect(getSiteBilling(DEMO_SITE_ID).payments.map((p) => p.id)).toEqual(["w1"]);
    expect(getSitePoints(DEMO_SITE_ID).rooms).toHaveLength(roomsBefore);
    removeDemoSite();
  });
});
