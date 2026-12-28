import { beforeEach, expect, it, vi } from "vitest";
import { imageStore } from "@/lib/imageStore";
import { yjsStore } from "@/lib/yjsStore";

const write = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/backupFileHandle", async (real) => ({ ...(await real<typeof import("@/lib/backupFileHandle")>()), tryWriteBackupToFile: write }));

import { exportFullBackup } from "./download";
import * as parse from "./parse";

beforeEach(async () => { vi.restoreAllMocks(); write.mockClear().mockResolvedValue(true); await yjsStore.ready(); });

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
