import { describe, expect, it } from "vitest";
import { buildDemoPackage, DEMO_SITE_ID, isDemoSite } from "./demoSite";
import { removeDemoSite, showDemoSite } from "./demoSiteIo";
import { yStudy } from "./data";
import { addJournalEntry } from "./journalActions";
import { getSitePoints } from "./pointsStore";
import { parseSitePackage } from "./sitePackage";
import { entrySiteId } from "./siteKey";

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

  it("pokazanie dwa razy nie dubluje danych, usunięcie zabiera całą budowę i nic poza nią", async () => {
    const other = addJournalEntry({ kind: "ok", text: "Inna budowa", topic: null }, NOW);
    await showDemoSite(NOW);
    await showDemoSite(NOW);
    const s = yStudy.get();
    expect(isDemoSite(DEMO_SITE_ID)).toBe(true);
    expect(s.sites[DEMO_SITE_ID]).toBeDefined();
    expect(s.journal.filter((e) => entrySiteId(e) === DEMO_SITE_ID)).toHaveLength(4);
    expect(getSitePoints(DEMO_SITE_ID).points).toHaveLength(6);

    expect(removeDemoSite()).toBe(4);
    const after = yStudy.get();
    expect(after.sites[DEMO_SITE_ID]).toBeUndefined();
    expect(after.journal.some((e) => entrySiteId(e) === DEMO_SITE_ID)).toBe(false);
    expect(getSitePoints(DEMO_SITE_ID)).toEqual({ rooms: [], points: [] });
    expect(other).not.toBeNull();
    expect(after.journal.some((e) => e.id === other!.id)).toBe(true);
  });
});
