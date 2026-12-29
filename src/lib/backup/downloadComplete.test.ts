import { beforeEach, expect, it, vi } from "vitest";
import { imageStore } from "@/lib/imageStore";
import { yjsStore } from "@/lib/yjsStore";
import type { Note } from "@/lib/types/note";

const write = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/backupFileHandle", async (real) => ({ ...(await real<typeof import("@/lib/backupFileHandle")>()), tryWriteBackupToFile: write }));

import { exportFullBackup } from "./download";
import * as parse from "./parse";

beforeEach(async () => { vi.restoreAllMocks(); write.mockClear().mockResolvedValue(true); await yjsStore.ready(); });

const note: Note = {
  id: "z", title: "", content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null, labels: [],
  reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 1, updatedAt: 1,
};
const auto = () => exportFullBackup(undefined, { allowDownload: false });

it("pełna kopia zapisuje się do wybranego pliku", async () => {
  expect((await auto()).savedToFile).toBe(true);
});

it("kopia za duża do wczytania nie zastępuje dobrego pliku", async () => {
  vi.spyOn(parse, "isBackupOversize").mockReturnValue(true);
  const res = await auto();
  expect(res).toMatchObject({ savedToFile: false, oversize: true, downloaded: false });
  expect(write).not.toHaveBeenCalled();
});

it("baza danych albo zdjęć milczała: niepełna kopia nie zastępuje dobrego pliku", async () => {
  vi.spyOn(yjsStore, "loadedFromDisk").mockReturnValue(false);
  expect((await auto()).savedToFile).toBe(false);
  vi.restoreAllMocks();
  let n = 0;
  vi.spyOn(imageStore, "silentReads").mockImplementation(() => n++);
  expect((await auto()).savedToFile).toBe(false);
  expect(write).not.toHaveBeenCalled();
});

it("niepełna albo za duża kopia nie liczy się jak udana", async () => {
  const { settleBackup } = await import("./download");
  const { getLastBackup } = await import("@/lib/backupReminder");
  localStorage.clear();
  const res = await auto();
  expect(settleBackup({ ...res, complete: false })).toBe(false);
  expect(settleBackup({ ...res, oversize: true })).toBe(false);
  expect(settleBackup({ ...res, cancelled: true })).toBe(false);
  expect(getLastBackup()).toBe(0);
  expect(settleBackup(res)).toBe(true);
  expect(getLastBackup()).toBeGreaterThan(0);
});

it("raport liczy zdjęcia notatek, których nie ma na urządzeniu", async () => {
  const { buildFullBackupWithReport, describeSkippedAttachments } = await import("./build");
  const base = yjsStore.projectNotes();
  const ref = "a".repeat(64);
  vi.spyOn(yjsStore, "projectNotes").mockReturnValue([...base, { ...note, id: "z", images: [ref] }]);
  const { attachments } = await buildFullBackupWithReport();
  expect(attachments.noteImages).toBe(1);
  expect(describeSkippedAttachments(attachments)).toContain("Zdjęcia notatek, których nie ma na tym urządzeniu: 1");
});
