import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { addJournalEntry, getStudy } from "@/lib/study/store";
import { trashJournalEntry } from "@/lib/study/journalTrash";
import { yjsStore } from "@/lib/yjsStore";
import { JournalTrashDialog } from "./JournalTrashDialog";

const DAY = 24 * 60 * 60 * 1000;
const show = (now = Date.now()) => render(<JournalTrashDialog open onOpenChange={vi.fn()} dir={[]} now={now} />);
const trashed = (text: string, ago = 0) => trashJournalEntry(addJournalEntry({ kind: "ok", topic: null, text, site: "Lipowa 5" })!.id, Date.now() - ago)!;

beforeEach(() => yjsStore.resetForTests());
afterEach(cleanup);

describe("JournalTrashDialog", () => {
  it("pokazuje budowę i termin, „Przywróć” oddaje wpis do Dziennika", () => {
    trashed("Pion w łazience", 18 * DAY);
    show();
    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent("Lipowa 5");
    expect(row).toHaveTextContent("zniknie za 12 dni");
    fireEvent.click(within(row).getByRole("button", { name: "Przywróć: Pion w łazience" }));
    expect(getStudy().journal.map((e) => e.text)).toEqual(["Pion w łazience"]);
    expect(screen.getByText("Kosz jest pusty.")).toBeInTheDocument();
  });

  it("trwałe usunięcie pyta; „Anuluj” zostawia wpis, a potwierdzenie usuwa tylko ten jeden", () => {
    trashed("Pierwszy", DAY);
    trashed("Drugi");
    show();
    fireEvent.click(screen.getByRole("button", { name: "Usuń trwale: Pierwszy" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Anuluj" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Usuń trwale: Pierwszy" }));
    const ask = screen.getByRole("alertdialog");
    expect(ask).toHaveTextContent("Z kosza zniknie 1 wpis");
    fireEvent.click(within(ask).getByRole("button", { name: "Usuń trwale" }));
    expect(screen.getAllByRole("listitem").map((li) => li.dataset.trashEntry)).toHaveLength(1);
    expect(screen.getByRole("listitem")).toHaveTextContent("Drugi");
    expect(getStudy().journal).toEqual([]);
  });

  it("„Opróżnij kosz” usuwa wszystkie po potwierdzeniu", () => {
    for (const t of ["A", "B", "C"]) trashed(t);
    show();
    fireEvent.click(screen.getByRole("button", { name: "Opróżnij kosz" }));
    const ask = screen.getByRole("alertdialog");
    expect(ask).toHaveTextContent("Z kosza znikną 3 wpisy");
    fireEvent.click(within(ask).getByRole("button", { name: "Usuń trwale" }));
    expect(screen.getByText("Kosz jest pusty.")).toBeInTheDocument();
    expect(yjsStore.doc.getMap("studyJournalTrash").size).toBe(0);
  });
});
