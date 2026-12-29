import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Note } from "@/hooks/useNotes";

vi.mock("@/hooks/useNotes", () => ({ beginNoteTextEdit: () => null, endNoteTextEdit: () => {}, getNoteYText: () => null, onRemoteNoteTextChange: () => () => {} }));

import { useNoteEditSession } from "./useNoteEditSession";

const base = {
  id: "n1", title: "Zakupy", content: "gips", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [{ id: "c1", text: "wkręty", checked: false }], folderId: null, order: 0, createdAt: 0, updatedAt: 0,
} as unknown as Note;

const onUpdate = vi.fn();
const open = () => {
  const h = renderHook(({ note }: { note: Note }) => useNoteEditSession({ note, autosaveSeconds: 0, wikiTitles: [], onUpdate, onSaveVersion: vi.fn() }), { initialProps: { note: base } });
  act(() => h.result.current.begin());
  return h;
};

describe("useNoteEditSession: zapis nie cofa zmian z drugiego urządzenia", () => {
  beforeEach(() => onUpdate.mockClear());

  it("zmiana samej treści nie zapisuje tytułu ani listy", () => {
    const h = open();
    act(() => h.result.current.setEditContent("gips i farba"));
    act(() => h.result.current.commitDraft());
    expect(onUpdate).toHaveBeenCalledWith("n1", { content: "gips i farba" });
  });

  it("tytuł i lista zmienione na drugim urządzeniu w trakcie pisania zostają", () => {
    const h = open();
    act(() => h.result.current.setEditContent("gips i farba"));
    h.rerender({ note: { ...base, title: "Zakupy na Lipową", checklist: [{ ...base.checklist![0], checked: true }] } });
    expect(h.result.current.editTitle).toBe("Zakupy na Lipową");
    act(() => h.result.current.commitDraft());
    expect(onUpdate).toHaveBeenCalledWith("n1", { content: "gips i farba" });
  });

  it("własna zmiana tytułu wygrywa, a spacja na końcu nie znika w trakcie pisania", () => {
    const h = open();
    act(() => h.result.current.setEditTitle("Kup "));
    act(() => h.result.current.commitDraft());
    expect(onUpdate).toHaveBeenLastCalledWith("n1", { title: "Kup" });
    h.rerender({ note: { ...base, title: "Kup" } });
    expect(h.result.current.editTitle).toBe("Kup ");
    act(() => h.result.current.setEditTitle("Zakupy"));
    act(() => h.result.current.commitDraft());
    expect(onUpdate).toHaveBeenLastCalledWith("n1", { title: "Zakupy" });
  });
  it("pozycje listy z drugiego urządzenia zostają przy własnym odhaczeniu, także po „Cofnij”", () => {
    const h = open();
    act(() => h.result.current.setEditChecklist([{ id: "c1", text: "wkręty", checked: true }]));
    const remote = [{ id: "c1", text: "wkręty 40", checked: false }, { id: "c2", text: "rury", checked: false }];
    h.rerender({ note: { ...base, checklist: remote } });
    const both = [{ id: "c1", text: "wkręty 40", checked: true }, remote[1]];
    expect(h.result.current.editChecklist).toEqual(both);
    act(() => h.result.current.commitDraft());
    expect(onUpdate).toHaveBeenLastCalledWith("n1", { checklist: both });
    h.rerender({ note: { ...base, checklist: both } });
    act(() => { h.result.current.undo(); });
    expect(h.result.current.editChecklist).toEqual(remote);
  });

  it("notatka prywatna: nietknięty szkic nie nadpisuje treści z drugiego urządzenia", () => {
    const locked = { ...base, locked: true } as unknown as Note;
    const h = renderHook(({ note }: { note: Note }) => useNoteEditSession({ note, autosaveSeconds: 0, wikiTitles: [], onUpdate, onSaveVersion: vi.fn() }), { initialProps: { note: locked } });
    act(() => h.result.current.begin());
    h.rerender({ note: { ...locked, content: "gips\nfarba" } as Note });
    expect(h.result.current.editContent).toBe("gips\nfarba");
    act(() => h.result.current.commitDraft());
    expect(onUpdate).not.toHaveBeenCalled();
    act(() => h.result.current.setEditContent("klej\ngips\nfarba"));
    h.rerender({ note: { ...locked, content: "gips\nfarba\nlisty" } as Note });
    act(() => h.result.current.commitDraft());
    expect(onUpdate).toHaveBeenLastCalledWith("n1", { content: "klej\ngips\nfarba\nlisty" });
  });
});
