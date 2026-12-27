import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Note } from "@/hooks/useNotes";
import type { NoteEditSession } from "@/hooks/useNoteEditSession";
import { NoteEditor } from "./NoteEditor";

afterEach(cleanup);

const note = { id: "n1", title: "Tytuł", content: "Treść", reminder: null, attachments: [] } as unknown as Note;
const noop = () => {};

/** Edytor z włączonym podglądem; sesja ma tylko to, czego dotyka `NoteEditor`. */
function Editor() {
  const [showPreview, setShowPreview] = useState(false);
  const textareaRef = useRef(null);
  const session = {
    editTitle: "Tytuł", setEditTitle: noop, editContent: "Treść", setEditContent: noop, writeContent: () => true, collabText: null,
    editChecklist: [], setEditChecklist: noop, showChecklist: false, setShowChecklist: noop, showPreview, setShowPreview,
    setFullEditor: noop, findOpen: false, setFindOpen: noop, textareaRef,
    wiki: { textareaProps: {}, popup: () => null }, slash: { popup: () => null },
    handleEditSelect: noop, handleEditKeyDown: noop, handleFormatInsert: noop, handleExtractSelection: noop,
    undo: noop, redo: noop, canUndo: false, canRedo: false, commitDraft: noop, handleSave: noop,
  } as unknown as NoteEditSession;
  return (
    <NoteEditor full note={note} session={session} spellcheck={false} editorScrolled={false}
      knownTitles={undefined} onWikiClick={undefined} onUpdate={undefined} onPaste={noop} />
  );
}

async function openTabs() {
  render(<Editor />);
  fireEvent.click(screen.getByRole("button", { name: "Podgląd Markdown" }));
  const preview = await screen.findByRole("tab", { name: "Podgląd" }, { timeout: 10_000 });
  return { edit: screen.getByRole("tab", { name: "Edycja" }), preview };
}

async function press(from: HTMLElement, key: string, to: HTMLElement) {
  fireEvent.keyDown(from, { key });
  await waitFor(() => expect(to).toHaveFocus());
  expect(to).toHaveAttribute("aria-selected", "true");
  expect(from).toHaveAttribute("aria-selected", "false");
}

describe("NoteEditor — zakładki Edycja / Podgląd", () => {
  it("strzałki, Home i End zmieniają zakładkę, a fokus zostaje na zakładkach", async () => {
    const { edit, preview } = await openTabs();
    expect(preview).toHaveAttribute("aria-selected", "true");
    const textarea = screen.getByPlaceholderText("Treść notatki...");
    await act(async () => preview.focus());
    await press(preview, "ArrowLeft", edit);
    await press(edit, "ArrowRight", preview);
    await press(preview, "Home", edit);
    await press(edit, "End", preview);
    // To samo pole przez cały czas: zmiana zakładki nie montuje treści od nowa.
    expect(screen.getByPlaceholderText("Treść notatki...")).toBe(textarea);
  });

  it("jeden przystanek Tab, a każda zakładka wskazuje swój panel", async () => {
    const { edit, preview } = await openTabs();
    await act(async () => preview.focus());
    expect([edit.tabIndex, preview.tabIndex]).toEqual([-1, 0]);
    await press(preview, "ArrowLeft", edit);
    expect([edit.tabIndex, preview.tabIndex]).toEqual([0, -1]);
    for (const [tab, name] of [[edit, "Edycja"], [preview, "Podgląd"]] as const) {
      expect(screen.getByRole("tabpanel", { name })).toHaveAttribute("id", tab.getAttribute("aria-controls"));
    }
    expect(screen.getByRole("tabpanel", { name: "Edycja" })).toContainElement(screen.getByPlaceholderText("Treść notatki..."));
  });

  it("strzałka nie dochodzi do nasłuchu siatki notatek na window", async () => {
    const { edit, preview } = await openTabs();
    const onKey = vi.fn();
    window.addEventListener("keydown", onKey);
    try {
      await act(async () => preview.focus());
      await press(preview, "ArrowLeft", edit);
      expect(onKey).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", onKey);
    }
  });
});
