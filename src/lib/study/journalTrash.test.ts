import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { buildFullBackup } from "@/lib/backup/build";
import { gcInputs, purgeWorkTrash } from "@/lib/fileCleanup";
import { imageStore } from "@/lib/imageStore";
import { sizeCappedRefsIn } from "@/lib/plans/planRefs";
import { yjsStore } from "@/lib/yjsStore";
import { resetStudyForTests } from "./data";
import { DEMO_SITE_ID } from "./demoSite";
import { removeDemoSite, restoreDemoSite, showDemoSite } from "./demoSiteIo";
import { deleteTrashedEntries, purgeJournalTrash, restoreTrashedEntry, trashJournalEntry, undoTrashEntry, useJournalTrash } from "./journalTrash";
import { addJournalEntry, getStudy } from "./store";
import { entrySiteId } from "./sites";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 27, 12).getTime();
const SIG = "c".repeat(64);
const put = (s: string) => imageStore.putBytes(new TextEncoder().encode(s), "image/png");
const add = (text: string, images: string[] = []) => addJournalEntry({ kind: "ok", topic: null, text, site: "Lipowa 5", images }, Date.now())!;
const map = () => yjsStore.doc.getMap<{ at: number; entry: Record<string, unknown> }>("studyJournalTrash");

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  localStorage.clear();
  await yjsStore.resetForTests();
  await imageStore.resetForTests();
  resetStudyForTests();
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("kosz wpisów — akcje i pliki", () => {
  it("zdjęcie wpisu z kosza przeżywa odśmiecanie przez 30 dni i jedzie na drugie urządzenie; po terminie znika", async () => {
    const photo = await put("zdjęcie");
    const e = add("Pion", [photo]);
    trashJournalEntry(e.id);
    expect(getStudy().journal).toEqual([]);

    vi.setSystemTime(NOW + 29 * DAY);
    await purgeWorkTrash(Date.now());
    const { used, keep } = await gcInputs();
    expect(used.has(photo)).toBe(true);
    expect(yjsStore.syncableRefs().has(photo)).toBe(true);
    await imageStore.collectGarbage(used, Date.now(), undefined, { force: true, keep });
    expect(imageStore.has(photo)).toBe(true);

    vi.setSystemTime(NOW + 31 * DAY);
    await purgeWorkTrash(Date.now());
    expect(map().size).toBe(0);
    expect((await gcInputs()).used.has(photo)).toBe(false);
  });

  it("dane nie wczytały się z dysku: sprzątanie nie rusza kosza", async () => {
    trashJournalEntry(add("Pion").id);
    const loaded = vi.spyOn(yjsStore, "loadedFromDisk").mockReturnValue(false);
    expect(await purgeJournalTrash(NOW + 40 * DAY)).toBe(0);
    loaded.mockReturnValue(true);
    expect(await purgeJournalTrash(NOW + 40 * DAY)).toBe(1);
  });

  it("„Cofnij” oddaje wpis także wtedy, gdy kosz już opróżniono", async () => {
    const e = add("Pion");
    const removed = trashJournalEntry(e.id)!;
    await deleteTrashedEntries([e.id]);
    undoTrashEntry(removed);
    expect(getStudy().journal).toEqual([e]);
  });

  it("hook pokazuje wpisy sprzed najwyżej 30 dni i odświeża się po przywróceniu", () => {
    const e = add("Pion");
    trashJournalEntry(e.id);
    const { result, rerender } = renderHook(({ now }) => useJournalTrash(now), { initialProps: { now: NOW } });
    expect(result.current.map((t) => t.entry.text)).toEqual(["Pion"]);
    rerender({ now: NOW + 31 * DAY });
    expect(result.current).toEqual([]);
    rerender({ now: NOW });
    act(() => { restoreTrashedEntry(e.id); });
    expect(result.current).toEqual([]);
    expect(getStudy().journal).toEqual([e]);
  });

  it("podpis klienta z kosza ma ten sam limit rozmiaru przy wysyłce co podpis z Dziennika", () => {
    map().set("x", { at: NOW, entry: { id: "x", workSignature: SIG } });
    expect(sizeCappedRefsIn(yjsStore.doc).has(SIG)).toBe(true);
  });

  it("kopia nie niesie kosza ani jego zdjęć, a zdjęcie wspólne z Dziennikiem zostaje", async () => {
    const [own, shared] = [await put("tylko w koszu"), await put("wspólne")];
    trashJournalEntry(add("Usunięty wpis", [own, shared]).id);
    add("Zostaje", [shared]);
    const backup = await buildFullBackup();
    expect(JSON.stringify(backup)).not.toContain("Usunięty wpis");
    expect(Object.keys(backup.attachmentBlobs ?? {})).toEqual([shared]);
    expect(backup.skipped?.journalPhotos).toBe(0);
  });

  it("usunięcie budowy zabiera jej wpisy z kosza, a „Cofnij” je oddaje", async () => {
    await showDemoSite(NOW);
    const demo = getStudy().journal.find((e) => entrySiteId(e) === DEMO_SITE_ID)!;
    const other = add("Inna budowa");
    trashJournalEntry(demo.id);
    trashJournalEntry(other.id);
    const cut = removeDemoSite();
    expect([...map().keys()]).toEqual([other.id]);
    restoreDemoSite(cut);
    expect([...map().keys()].sort()).toEqual([demo.id, other.id].sort());
  });
});
