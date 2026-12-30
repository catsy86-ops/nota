import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { JournalEntry } from "@/lib/study/yStudy";

let journal: JournalEntry[] = [];
vi.mock("@/lib/study/store", () => ({ useStudyJournal: () => journal, useStudySlice: (sel: (s: never) => unknown) => sel(({ journal }) as never) }));

const { JobProfitRow } = await import("./JobProfitRow");
const { getJobs, setJobMeta, saveQuoteItem, useJob } = await import("@/lib/study/jobsStore");
const { setFittingPrice } = await import("@/lib/study/pricingStore");
const { yjsStore } = await import("@/lib/yjsStore");
import type { SiteInfo } from "@/lib/study/sites";

const site = { id: "s1", name: "Lipowa 5", address: "", investor: "", created: 1, stored: true, count: 0, open: 0, first: null, last: null, hours: [{ id: "2026-11-10", minutes: 300 }] } as SiteInfo;
const entry = (fittings: JournalEntry["fittings"]): JournalEntry => ({
  id: "e1", at: new Date(2026, 10, 10, 12).getTime(), kind: "ok", topic: null, text: "montaż", site: "Lipowa 5", siteId: "s1", checked: [], images: [], fittings,
});
function Host() {
  const job = useJob("s1");
  return job ? <JobProfitRow site={site} job={job} journal={journal} /> : null;
}
const toggle = () => screen.getByRole("button", { name: /^Zysk/ });

beforeEach(async () => {
  localStorage.clear();
  journal = [];
  await yjsStore.resetForTests();
  setJobMeta("s1", { status: "done" });
});
afterEach(() => cleanup());

describe("JobProfitRow", () => {
  it("bez wyceny nie zajmuje miejsca", () => {
    const { container } = render(<Host />);
    expect(container).toBeEmptyDOMElement();
  });

  it("zwinięty wiersz mówi o brakujących cenach, składniki są po rozwinięciu", () => {
    saveQuoteItem("s1", { id: "r", kind: "labor", name: "Montaż", qty: 1, unit: "usł.", price: 1000, order: 0 });
    setFittingPrice("Kolano 16", 10);
    journal = [entry([{ name: "Kolano 16", qty: 5 }, { name: "Bez ceny", qty: 1 }])];
    render(<Host />);
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(toggle()).toHaveTextContent("najwyżej 950 zł · 190 zł/h");
    expect(toggle()).toHaveTextContent("bez 1 pozycji bez ceny");
    expect(screen.queryByTestId("job-profit-details")).toBeNull();
    fireEvent.click(toggle());
    expect(screen.getByTestId("job-profit-details")).toHaveTextContent("Materiał z wpisów−50 zł");
    expect(screen.getByTestId("quote-vs-actual")).toBeInTheDocument();
  });

  it("inne koszty zapisują się w zleceniu i zmniejszają zysk; puste pole je zdejmuje", () => {
    saveQuoteItem("s1", { id: "r", kind: "labor", name: "Montaż", qty: 1, unit: "usł.", price: 1000, order: 0 });
    render(<Host />);
    fireEvent.click(toggle());
    const field = screen.getByLabelText(/Inne koszty/);
    fireEvent.change(field, { target: { value: "150,50" } });
    fireEvent.blur(field);
    expect(getJobs().get("s1")?.otherCosts).toBe(150.5);
    expect(screen.getByTestId("job-profit-summary")).toHaveTextContent("849,50 zł · 170 zł/h");
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.blur(field);
    expect(getJobs().get("s1")?.otherCosts).toBeUndefined();
  });

  it("kwota wpisana tuż przed zamknięciem okna nie ginie", () => {
    saveQuoteItem("s1", { id: "r", kind: "labor", name: "Montaż", qty: 1, unit: "usł.", price: 1000, order: 0 });
    const view = render(<Host />);
    fireEvent.click(toggle());
    fireEvent.change(screen.getByLabelText(/Inne koszty/), { target: { value: "350" } });
    view.unmount();
    expect(getJobs().get("s1")?.otherCosts).toBe(350);
  });
});
