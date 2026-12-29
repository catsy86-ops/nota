import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ShareNoteDialog from "./ShareNoteDialog";
import { pairLink } from "@/lib/pairLink";
import { publicOrigin } from "@/lib/publicOrigin";
import type { Note } from "@/hooks/useNotes";

const env = vi.hoisted(() => ({ native: false }));
vi.mock("@/lib/native/platform", () => ({ isNativeShell: () => env.native, isPackagedApp: () => env.native, isDesktopShell: () => false }));

const note: Note = {
  id: "1", title: "T", content: "C", color: "default", pinned: false,
  archived: false, trashed: false, trashedAt: null, labels: [], reminder: null,
  priority: "none", images: [], checklist: [], folderId: null, order: 0,
  createdAt: 0, updatedAt: 0,
};

const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText } }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  env.native = false;
});

async function copiedLink(): Promise<URL> {
  render(<ShareNoteDialog note={note} open onOpenChange={() => undefined} />);
  fireEvent.click(screen.getByRole("button", { name: "Kopiuj link" }));
  await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
  return new URL(writeText.mock.calls[0]![0]);
}

describe("„Kopiuj link” w oknie udostępniania", () => {
  it("w przeglądarce: adres tej strony, treść po #", async () => {
    const url = await copiedLink();
    expect(url.origin).toBe(window.location.origin);
    expect(url.search).toBe("");
    expect(url.hash).toMatch(/^#share=./);
  });

  it("w APK: publiczny adres zamiast localhost, także w linku parowania", async () => {
    env.native = true;
    const url = await copiedLink();
    expect(url.origin).toBe("https://notkii.vercel.app");
    expect(url.hash).toMatch(/^#share=./);
    expect(pairLink(publicOrigin(), "/", "ABCDEFGHJKMN")).toBe("https://notkii.vercel.app/#pair=ABCDEFGHJKMN");
  });
});
