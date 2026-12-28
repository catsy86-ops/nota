import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useImportExport } from "./useImportExport";
import { importFromJSON } from "@/lib/backup/download";
import { toast } from "sonner";
import type { Note } from "@/hooks/useNotes";

vi.mock("@/lib/backup/download", () => ({
  importFromJSON: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: "1", title: "T", content: "C", color: "default", pinned: false,
    archived: false, trashed: false, trashedAt: null, labels: [], reminder: null,
    priority: "none", images: [], checklist: [], folderId: null, order: 0,
    createdAt: 0, updatedAt: 0, ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/");
});

describe("useImportExport — handleImport", () => {
  it("imports notes from the file picker flow and shows a success toast", async () => {
    const imported = [makeNote({ id: "a" }), makeNote({ id: "b" })];
    vi.mocked(importFromJSON).mockResolvedValue(imported);
    const importNotes = vi.fn();

    const { result } = renderHook(() => useImportExport(importNotes, vi.fn()));
    await act(async () => { await result.current.handleImport(); });

    expect(importNotes).toHaveBeenCalledWith(imported);
    expect(toast.success).toHaveBeenCalledWith("Zaimportowano 2 notatek");
  });

  it("silently does nothing when the user cancels the file picker", async () => {
    vi.mocked(importFromJSON).mockRejectedValue(new Error("Nie wybrano pliku"));
    const importNotes = vi.fn();

    const { result } = renderHook(() => useImportExport(importNotes, vi.fn()));
    await act(async () => { await result.current.handleImport(); });

    expect(importNotes).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("shows an error toast for a real import failure", async () => {
    vi.mocked(importFromJSON).mockRejectedValue(new Error("Nieprawidłowy format"));
    const importNotes = vi.fn();

    const { result } = renderHook(() => useImportExport(importNotes, vi.fn()));
    await act(async () => { await result.current.handleImport(); });

    expect(toast.error).toHaveBeenCalledWith("Błąd importu: Nieprawidłowy format");
  });
});

describe("useImportExport — share link handling", () => {
  it.each(["#", "?"])("decodes a %sshare= link, asks first (S7), adds the note only after \"Dodaj\" and strips the address", async (sign) => {
    const payload = { t: "Tytuł", c: "Treść", co: "mint", l: ["dom"], cl: [] };
    const encoded = btoa(encodeURIComponent(JSON.stringify(payload)));
    window.history.replaceState({}, "", `/${sign}share=${encoded}`);
    const addNote = vi.fn();

    renderHook(() => useImportExport(vi.fn(), addNote));

    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(addNote).not.toHaveBeenCalled(); // link sam niczego nie dopisuje
    const opts = vi.mocked(toast).mock.calls.at(-1)![1] as unknown as { action: { onClick: () => void } };
    opts.action.onClick();
    expect(addNote).toHaveBeenCalledWith("Tytuł", "Treść", "mint", ["dom"], null, [], []);
    expect(toast.success).toHaveBeenCalledWith("Zaimportowano udostępnioną notatkę");
    expect(window.location.search + window.location.hash).toBe("");
  });

  it("reads a link opened in an already running tab (hashchange)", () => {
    const { unmount } = renderHook(() => useImportExport(vi.fn(), vi.fn()));
    expect(toast).not.toHaveBeenCalled();
    window.history.replaceState({}, "", `/#share=${btoa(encodeURIComponent(JSON.stringify({ t: "Później" })))}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(toast).toHaveBeenCalledWith("Dodać udostępnioną notatkę?", expect.objectContaining({ description: "Później" }));
    expect(window.location.hash).toBe("");

    unmount();
    window.history.replaceState({}, "", "/#share=abc");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each(["/#share=not-valid-base64!!!", "/?share=not-valid-base64!!!", "/#share=%E0%A4%A"])("shows an error toast and does not add a note for a malformed link %s", async (path) => {
    window.history.replaceState({}, "", path);
    const addNote = vi.fn();

    renderHook(() => useImportExport(vi.fn(), addNote));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nieprawidłowy link udostępniania"));
    expect(addNote).not.toHaveBeenCalled();
    expect(window.location.search + window.location.hash).toBe("");
  });

  it("does nothing when there is no share param", () => {
    const addNote = vi.fn();
    renderHook(() => useImportExport(vi.fn(), addNote));

    expect(addNote).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
