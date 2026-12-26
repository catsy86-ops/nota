import { Blob as NodeBlob } from "node:buffer";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { clearJournalDraft, getJournalDraft, patchJournalDraft } from "@/lib/study/draft";
import { closeJournalSheet, openJournalSheet } from "@/lib/study/entrySheet";
import { getStudy, setSite } from "@/lib/study/store";

const gate = vi.hoisted(() => ({ open: () => {}, waiting: false }));
// `File` w jsdom nie ma `arrayBuffer`, więc „zmniejszone” zdjęcie to Blob z Node.
vi.mock("@/lib/imagePrepare", () => ({ prepareImage: (f: File) => new Promise((r) => { gate.open = () => r(new NodeBlob([f.name], { type: "image/jpeg" })); gate.waiting = true; }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

import { useEntryPhotos } from "./useEntryPhotos";

beforeEach(() => { closeJournalSheet(); clearJournalDraft(); });

/** Zdjęcie dodane na budowie A; `during` dzieje się, zanim się zmniejszy. */
async function addDuring(name: string, during: () => void) {
  setSite("Lipowa A");
  openJournalSheet();
  const { result } = renderHook(() => useEntryPhotos({ getForm: getJournalDraft, patch: patchJournalDraft as never, editId: null, site: "Lipowa A" }));
  let done: Promise<number>;
  await act(async () => {
    done = result.current.addPhotos([new File([name], name, { type: "image/jpeg" })]);
    await vi.waitFor(() => expect(gate.waiting).toBe(true));
    during();
    gate.open();
    await done;
  });
  gate.waiting = false;
}
const entriesOf = (site: string) => getStudy().journal.filter((e) => e.site === site && e.images.length > 0);

it("arkusz zamknięty i wybrana inna budowa: zdjęcie zostaje przy budowie, na której powstało", async () => {
  await addDuring("jeden", () => { closeJournalSheet(); setSite("Polna B"); });
  expect(getJournalDraft().images).toEqual([]);
  expect(entriesOf("Lipowa A")).toHaveLength(1);
  expect(entriesOf("Polna B")).toHaveLength(0);
});

it("poprawka budowy w otwartym arkuszu: zdjęcie idzie razem z wpisem", async () => {
  await addDuring("dwa", () => { setSite("Polna B"); patchJournalDraft({ site: "Polna B" }); });
  expect(getJournalDraft().images).toHaveLength(1);
});
