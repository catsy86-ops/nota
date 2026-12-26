import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { clear, createStore, keys, set } from "idb-keyval";
import { Toaster } from "sonner";
import { beforeEach, expect, it, vi } from "vitest";
import { NotesProvider } from "@/hooks/NotesProvider";
import { imageStore } from "@/lib/imageStore";
import { IDB } from "@/lib/storage/names";
import { clearVoicePending, markVoicePending } from "@/lib/voicePendingMark";
import { yjsStore } from "@/lib/yjsStore";
import { VoiceRecoveryHost } from "./VoiceRecoveryHost";

vi.mock("@/lib/yjsSync", () => ({ initSync: () => {} }));

const db = createStore(IDB.voiceFragments, "fragments");
const START = new Date(2026, 11, 26, 14, 5).getTime();
const bytes = (t: string) => new TextEncoder().encode(t).buffer;

async function leaveRecording() {
  // Bez Web Locks (jsdom) porzucone = starsze niż minuta.
  for (let i = 0; i < 3; i++) await set(`nagranie/00000${i}`, { bytes: bytes(`f${i}`), type: "audio/webm;codecs=opus", startedAt: START, at: START + (i + 1) * 1000 }, db);
  markVoicePending();
}
const start = () => {
  const onOpenNote = vi.fn();
  render(<NotesProvider><Toaster /><VoiceRecoveryHost onOpenNote={onOpenNote} /></NotesProvider>);
  return onOpenNote;
};
const openOffer = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Pokaż" }, { timeout: 10_000 }));
  return screen.findByTestId("voice-recovery");
};

beforeEach(async () => {
  vi.spyOn(Date, "now").mockReturnValue(START + 60 * 60_000);
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
  await yjsStore.ready();
  await clear(db);
  clearVoicePending();
});

it("bez znacznika start nie sprawdza bazy i nic nie pokazuje", async () => {
  await leaveRecording();
  clearVoicePending();
  start();
  await new Promise((r) => setTimeout(r, 50));
  expect(screen.queryByText("Znaleziono przerwane nagranie")).toBeNull();
});

it("„Zachowaj” tworzy notatkę z nagraniem w załączniku i dopiero wtedy usuwa fragmenty", async () => {
  await leaveRecording();
  const onOpenNote = start();
  const dialog = await openOffer();
  expect(within(dialog).getByText("3 s")).toBeInTheDocument();
  expect(await within(dialog).findByTestId("attachment-audio")).toBeInTheDocument();
  expect(await keys(db)).toHaveLength(3);
  fireEvent.click(within(dialog).getByRole("button", { name: /^Zachowaj nagranie/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Otwórz" }));
  const note = yjsStore.projectNotes().find((n) => n.title.startsWith("Nagranie "))!;
  expect(onOpenNote).toHaveBeenCalledWith(note.id);
  expect(note.attachments).toEqual([expect.objectContaining({ name: "Nagranie 2026-12-26 14-05.webm", type: "audio/webm", size: 6 })]);
  expect((await imageStore.get(note.attachments![0].hash))!.bytes.byteLength).toBe(6);
  expect(await keys(db)).toHaveLength(0);
  expect(screen.queryByTestId("voice-recovery")).toBeNull();
});

it("„Usuń” pyta; „Anuluj” zostawia nagranie, „Usuń nagranie” kasuje", async () => {
  await leaveRecording();
  start();
  const dialog = await openOffer();
  fireEvent.click(within(dialog).getByRole("button", { name: /^Usuń nagranie z/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Anuluj" }));
  expect(await keys(db)).toHaveLength(3);
  fireEvent.click(await within(dialog).findByRole("button", { name: /^Usuń nagranie z/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Usuń nagranie" }));
  await waitFor(async () => expect(await keys(db)).toHaveLength(0));
});

it("nieudany zapis pliku: nagranie zostaje, a okno pozwala ponowić", async () => {
  await leaveRecording();
  start();
  const dialog = await openOffer();
  const put = vi.spyOn(imageStore, "putBytes").mockRejectedValue(new DOMException("pełno", "QuotaExceededError"));
  fireEvent.click(within(dialog).getByRole("button", { name: /^Zachowaj nagranie/ }));
  expect(await screen.findByText("Nie zachowano nagrania")).toBeInTheDocument();
  expect(await keys(db)).toHaveLength(3);
  expect(screen.getByTestId("voice-recovery")).toBeInTheDocument();
  put.mockRestore();
});
