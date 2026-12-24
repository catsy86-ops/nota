import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Note } from "@/hooks/useNotes";
import { ReminderDetail } from "./ReminderDetail";
import { ReminderListGroups } from "./ReminderListGroups";

const at = new Date(2031, 4, 8, 14, 30).getTime();
const note = (over: Partial<Note> = {}): Note => ({
  id: "n1", title: "Dentysta", content: "Zabrać zdjęcie", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: ["zdrowie"], reminder: at, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1, ...over,
} as Note);
const detail = (over: Partial<Note> = {}, onOpen = vi.fn()) => {
  render(<ReminderDetail note={note(over)} group="Później" alert={false} onOpen={onOpen} onUpdate={vi.fn()} />);
  return onOpen;
};

describe("szczegóły terminu obok listy (2.6)", () => {
  it("pokazuje godzinę, dzień z rokiem, treść i etykiety", () => {
    const onOpen = detail();
    const card = screen.getByRole("article", { name: "Dentysta" });
    for (const text of ["14:30", "czwartek, 8 maja 2031", "Zabrać zdjęcie", "zdrowie", "Później"]) expect(within(card).getByText(text)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Otwórz notatkę" }));
    expect(onOpen).toHaveBeenCalledWith("n1");
  });

  it("seria z końcem, wcześniejszy sygnał i cały dzień", () => {
    detail({ reminderRepeat: "weekly", reminderRepeatUntil: new Date(2031, 5, 30).getTime(), reminderLead: 60, reminderAllDay: true });
    expect(screen.getByText("Co tydzień, do 30 czerwca 2031")).toBeInTheDocument();
    expect(screen.getByText("Sygnał 1 h wcześniej")).toBeInTheDocument();
    expect(screen.getByText("Cały dzień")).toBeInTheDocument();
    expect(screen.queryByText("14:30")).toBeNull();
  });

  it("prywatna notatka nie zdradza treści i nie daje zmienić terminu", () => {
    detail({ locked: true, title: "Tajne", content: "PIN 1234" });
    expect(screen.getByRole("article", { name: "Notatka prywatna" })).toBeInTheDocument();
    expect(screen.queryByText(/Tajne|PIN/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Zmień termin" })).toBeNull();
  });

  it("notatka bez treści mówi o tym wprost", () => {
    detail({ content: " " });
    expect(screen.getByText("Notatka nie ma treści.")).toBeInTheDocument();
  });
});

describe("lista terminów", () => {
  const groups = [{ key: "today", label: "Dziś", notes: [note(), note({ id: "n2", title: "Rury" })] }];
  const row = (name: RegExp) => screen.getByRole("button", { name });

  it("bez panelu kliknięcie otwiera notatkę", () => {
    const onOpen = vi.fn();
    render(<ReminderListGroups groups={groups} onOpen={onOpen} onUpdate={vi.fn()} />);
    fireEvent.click(row(/^Rury/));
    expect(onOpen).toHaveBeenCalledWith("n2");
    expect(row(/^Dentysta/)).not.toHaveAttribute("aria-current");
  });

  it("z panelem kliknięcie i fokus wybierają, a Enter i dwuklik otwierają", () => {
    const onOpen = vi.fn(), onSelect = vi.fn();
    render(<ReminderListGroups groups={groups} onOpen={onOpen} onUpdate={vi.fn()} onSelect={onSelect} selectedId="n1" />);
    expect(row(/^Dentysta/)).toHaveAttribute("aria-current", "true");
    fireEvent.click(row(/^Rury/));
    fireEvent.focus(row(/^Rury/));
    expect(onSelect.mock.calls).toEqual([["n2"], ["n2"]]);
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.keyDown(row(/^Rury/), { key: "Enter" });
    fireEvent.doubleClick(row(/^Rury/));
    expect(onOpen.mock.calls).toEqual([["n2"], ["n2"]]);
  });
});
