import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ReminderQuickActions } from "./ReminderQuickActions";
import { pushPrefs } from "@/lib/push/prefs";
import type { Note } from "@/lib/types/note";

const note = { id: "n1", title: "Kupić rury", content: "", reminder: Date.now() + 3_600_000 } as unknown as Note;

describe("ReminderQuickActions — zapamiętany wybór „Odłóż” (C5)", () => {
  beforeEach(() => pushPrefs.set({ server: "", enabled: false, off: [] }));

  it("„Jutro” i „+1 h” zmieniają przycisk w powiadomieniach", () => {
    const onUpdate = vi.fn();
    render(<ReminderQuickActions note={note} onUpdate={onUpdate} />);
    fireEvent.click(screen.getByRole("button", { name: "Jutro rano" }));
    expect(pushPrefs.get().snooze).toBe("tomorrow9");
    fireEvent.click(screen.getByRole("button", { name: "+1 h — za godzinę" }));
    expect(pushPrefs.get().snooze).toBe("inHour");
    expect(onUpdate).toHaveBeenCalledTimes(2);
  });
});
