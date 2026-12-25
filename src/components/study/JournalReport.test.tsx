import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { resetStudyForTests } from "@/lib/study/data";
import { setJobMeta } from "@/lib/study/jobsStore";
import { dayKeyOf } from "@/lib/study/report";
import { getStudy, saveSiteCard, setDayHours, setSitePlan, siteDirectoryOf } from "@/lib/study/store";
import { yjsStore } from "@/lib/yjsStore";
import { JournalReportDialog } from "./JournalReport";

beforeEach(async () => {
  localStorage.clear();
  await yjsStore.resetForTests();
  resetStudyForTests();
});
afterEach(() => { cleanup(); });

/** Budowa szefa i fucha, każda z odhaczoną pozycją planu i godzinami z dziś, bez wpisów w dzienniku. */
function seed() {
  const now = Date.now();
  const today = dayKeyOf(now);
  saveSiteCard("szef", { name: "Lipowa 5", address: "", investor: "" });
  saveSiteCard("fucha", { name: "Kowalski kran", address: "", investor: "" });
  setJobMeta("fucha", { scope: "Kran" });
  setSitePlan("szef", [{ id: "p1", text: "Pion kanalizacji", at: now, doneAt: now }]);
  setSitePlan("fucha", [{ id: "p2", text: "Podłączyć bojler", at: now, doneAt: now }]);
  setDayHours(today, { szef: 5 * 60, fucha: 3 * 60 });
}

describe("raport wszystkich budów a zlecenia własne (H3.6)", () => {
  it("plan i godziny z karty fuchy nie trafiają do raportu szefa, a budowy szefa do „Moich zleceń”", () => {
    seed();
    const study = getStudy();
    render(
      <JournalReportDialog open onOpenChange={vi.fn()} journal={study.journal} sites={siteDirectoryOf(study)} initialSite={null}
        initialRequest={{ allSites: true, range: "week" }} />,
    );
    const dialog = screen.getByTestId("journal-report");
    expect(dialog).toHaveTextContent("Pion kanalizacji");
    expect(dialog).not.toHaveTextContent("Podłączyć bojler");
    expect(dialog).toHaveTextContent("Godziny na budowach · 5 h");

    fireEvent.change(screen.getByLabelText("Budowa raportu"), { target: { value: "jobs" } });
    expect(dialog).toHaveTextContent("Podłączyć bojler");
    expect(dialog).not.toHaveTextContent("Pion kanalizacji");
    expect(dialog).toHaveTextContent("Godziny na budowach · 3 h");
  });
});
