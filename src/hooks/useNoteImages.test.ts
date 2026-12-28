import { Blob as NodeBlob } from "node:buffer";
import { describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { Note } from "@/hooks/useNotes";
import type { InsertPoint } from "@/lib/imageEmbeds";
import type { TextControl } from "@/lib/textControl";

// Import plików podstawiony: test sprawdza, co hook robi z wynikiem (zdjęcia, załączniki, komunikat), nie samo zapisywanie.
const { importMock, toastMock } = vi.hoisted(() => ({
  importMock: vi.fn(async (files: File[]) => ({
    images: files.filter((f) => f.type.startsWith("image/")).map((f) => `img:${f.name}`),
    attachments: files.filter((f) => f.type === "application/pdf").map((f) => ({ id: f.name, name: f.name, type: f.type, size: f.size, hash: f.name })),
    unsupported: [], skippedImages: 0, tooManyPixels: 0, rejected: [],
  })),
  toastMock: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@/lib/inboxFiles", () => ({ importNoteFiles: importMock, warnImportedFiles: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));
// B2.2: obraz wklejony lub upuszczony idzie przez `prepareImageOrReason` do magazynu — klucz to nazwa pliku powtórzona do 64 znaków.
const hashOf = (name: string) => name.replace(/[^a-f]/g, "a").padEnd(64, "0").slice(0, 64);
vi.mock("@/lib/imagePrepare", async (original) => ({
  ...await original<typeof import("@/lib/imagePrepare")>(),
  prepareImageOrReason: vi.fn(async (f: File): Promise<PreparedImage> =>
    f.name.startsWith("big") ? { ok: false, reason: "unfit" } : f.name.startsWith("huge") ? { ok: false, reason: "pixels" } : { ok: true, blob: f }),
}));
vi.mock("@/lib/imageStore", async (original) => ({
  ...await original<typeof import("@/lib/imageStore")>(),
  imageStore: { putBlob: vi.fn(async (f: File) => hashOf(f.name ?? "")) },
}));

import { useNoteImages } from "./useNoteImages";
import { prepareImageOrReason, type PreparedImage } from "@/lib/imagePrepare";
import { bytesToDataUrl } from "@/lib/imageStore";
import { pngHeader } from "@/test/imageHeaders";

const note = { id: "n1", images: ["old"], attachments: [] } as unknown as Note;
const file = (name: string, type: string) => new File(["x"], name, { type });
const dropEvent = (files: File[]) => ({
  dataTransfer: { files, types: files.length ? ["Files"] : ["text/plain"], dropEffect: "none" },
  preventDefault: vi.fn(), stopPropagation: vi.fn(), clientX: 0, clientY: 0,
}) as unknown as React.DragEvent<Element>;

/** Sesja edycji z polem `value` (karetka na końcu); `insertBlock` i `replaceText` podsłuchane. */
function fakeSession(value: string, caret = value.length) {
  const ta = { value, selectionStart: caret, selectionEnd: caret, posAtCoords: () => null } as unknown as TextControl;
  return {
    textareaRef: { current: ta },
    insertBlock: vi.fn((_p: InsertPoint, _b: string) => true),
    replaceText: vi.fn((text: string, _sel: [number, number]) => { (ta as { value: string }).value = text; return true; }),
  };
}

describe("useNoteImages — pliki upuszczone na edytor (Notatki 2.6, B2.2)", () => {
  it("obraz w treści i w obrazach notatki, PDF do załączników; zdarzenie nie dochodzi do pola tekstu", async () => {
    const onUpdate = vi.fn();
    const session = fakeSession("Wstęp");
    const { result } = renderHook(() => useNoteImages({ note, onUpdate, session }));
    const e = dropEvent([file("a.png", "image/png"), file("b.pdf", "application/pdf")]);
    result.current.handleEditDrop(e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(e.stopPropagation).toHaveBeenCalled();
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(2));
    const patches = onUpdate.mock.calls.map(([, p]) => p);
    expect(patches.find((p) => p.images)?.images).toEqual(["old", hashOf("a.png")]);
    expect(patches.find((p) => p.attachments)?.attachments.map((a: { name: string }) => a.name)).toEqual(["b.pdf"]);
    // Upuszczenie poza tekstem w polu bez fokusu: koniec treści.
    expect(session.insertBlock).toHaveBeenCalledWith({ text: "Wstęp", at: 5 }, `![[_zalaczniki/${hashOf("a.png")}.png]]`);
  });

  it("kilka obrazów — jeden blok linii w kolejności; zbyt duży pominięty z komunikatem, SVG tylko w obrazach notatki", async () => {
    const onUpdate = vi.fn();
    const session = fakeSession("");
    const { result } = renderHook(() => useNoteImages({ note, onUpdate, session }));
    result.current.handleEditDrop(dropEvent([file("a.png", "image/png"), file("big.jpg", "image/jpeg"), file("c.webp", "image/webp"), file("d.svg", "image/svg+xml")]));
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(onUpdate.mock.calls[0][1].images).toEqual(["old", hashOf("a.png"), hashOf("c.webp"), hashOf("d.svg")]);
    expect(session.insertBlock).toHaveBeenCalledWith({ text: "", at: 0 }, `![[_zalaczniki/${hashOf("a.png")}.png]]\n![[_zalaczniki/${hashOf("c.webp")}.webp]]`);
    expect(toastMock.error).toHaveBeenCalledWith("Obrazek jest za duży (max 2 MB)", { description: "Pozostałe zostały dodane." });
  });

  it("obraz ponad limitem pikseli: osobny komunikat, pozostałe wchodzą do notatki i treści", async () => {
    toastMock.error.mockClear();
    const onUpdate = vi.fn();
    const session = fakeSession("");
    const { result } = renderHook(() => useNoteImages({ note, onUpdate, session }));
    result.current.handleEditDrop(dropEvent([file("huge.png", "image/png"), file("a.png", "image/png")]));
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith("n1", { images: ["old", hashOf("a.png")] }));
    expect(session.insertBlock).toHaveBeenCalledWith({ text: "", at: 0 }, `![[_zalaczniki/${hashOf("a.png")}.png]]`);
    expect(toastMock.error.mock.calls).toEqual([["Obrazek ma za dużo pikseli (limit 120 Mpx)", { description: "Zmniejsz go i dodaj ponownie. Pozostałe zostały dodane." }]]);
  });

  it("obrazy z wklejonego HTML: ponad limitem pikseli odpada, zwykły zostaje", async () => {
    toastMock.error.mockClear();
    const onUpdate = vi.fn();
    const { result } = renderHook(() => useNoteImages({ note, onUpdate, session: fakeSession("") }));
    vi.stubGlobal("Blob", NodeBlob); // jsdom nie ma `Blob.arrayBuffer`
    const url = (side: number) => bytesToDataUrl(pngHeader(side, side).buffer, "image/png");
    await act(() => result.current.addDataImages([url(30_000), url(100)]));
    vi.unstubAllGlobals();
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith("n1", { images: ["old", hashOf("")] });
    expect(toastMock.error).toHaveBeenCalledOnce();
  });

  it("obraz, który notatka już ma, nie dubluje się w obrazach, ale trafia do treści", async () => {
    const onUpdate = vi.fn();
    const session = fakeSession("x");
    const has = { ...note, images: [hashOf("a.png")] } as Note;
    const { result } = renderHook(() => useNoteImages({ note: has, onUpdate, session }));
    result.current.handleEditDrop(dropEvent([file("a.png", "image/png")]));
    await waitFor(() => expect(session.insertBlock).toHaveBeenCalled());
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("długie przygotowanie pokazuje pasek postępu, który znika po dodaniu; szybkie — bez paska", async () => {
    vi.useFakeTimers();
    let finish!: () => void;
    vi.mocked(prepareImageOrReason).mockImplementationOnce((f) => new Promise((r) => { finish = () => r({ ok: true, blob: f }); }));
    toastMock.loading.mockClear();
    const session = fakeSession("");
    const { result } = renderHook(() => useNoteImages({ note, onUpdate: vi.fn(), session }));
    result.current.handleEditDrop(dropEvent([file("a.png", "image/png")]));
    await vi.advanceTimersByTimeAsync(300);
    const [label, opts] = toastMock.loading.mock.calls[0];
    expect(label).toBe("Dodaję obraz…");
    expect(opts.id).toBe("note-images-progress");
    render(opts.description);
    expect(screen.getByRole("progressbar", { name: "Postęp dodawania obrazów" }).getAttribute("aria-valuenow")).toBe("0");
    vi.useRealTimers();
    finish();
    await waitFor(() => expect(toastMock.dismiss).toHaveBeenCalledWith("note-images-progress"));
    expect(session.insertBlock).toHaveBeenCalled();
  });

  it("wklejony zrzut ekranu: osadzenie w miejscu karetki", async () => {
    const onUpdate = vi.fn();
    const session = fakeSession("Przed Po", 5);
    const { result } = renderHook(() => useNoteImages({ note, onUpdate, session }));
    const e = { clipboardData: { files: [file("a.png", "image/png")] }, defaultPrevented: false, preventDefault: vi.fn() } as unknown as React.ClipboardEvent<Element>;
    result.current.handleEditPaste(e);
    expect(e.preventDefault).toHaveBeenCalled();
    await waitFor(() => expect(session.insertBlock).toHaveBeenCalledWith({ text: "Przed Po", at: 5 }, `![[_zalaczniki/${hashOf("a.png")}.png]]`));
  });

  it("„Dodaj obrazek” z pliku: obraz tylko w galerii, treść bez zmian", async () => {
    const onUpdate = vi.fn();
    const session = fakeSession("Tekst");
    const { result } = renderHook(() => useNoteImages({ note, onUpdate, session }));
    await act(() => result.current.handleImageUpload({ target: { files: [file("a.png", "image/png")] } } as unknown as React.ChangeEvent<HTMLInputElement>));
    expect(onUpdate).toHaveBeenCalledWith("n1", { images: ["old", hashOf("a.png")] });
    expect(session.insertBlock).not.toHaveBeenCalled();
  });

  it("przeciągany tekst (bez plików) idzie dalej bez zmian", () => {
    const onUpdate = vi.fn();
    const { result } = renderHook(() => useNoteImages({ note, onUpdate, session: fakeSession("") }));
    const e = dropEvent([]);
    result.current.handleEditDrop(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    const over = dropEvent([]);
    result.current.handleEditDragOver(over);
    expect(over.preventDefault).not.toHaveBeenCalled();
  });
});

describe("useNoteImages — usunięcie obrazu osadzonego w treści (B2.2)", () => {
  it("znika z obrazów i z treści szkicu; „Cofnij” przywraca jedno i drugie", () => {
    const ref = "b".repeat(64);
    const onUpdate = vi.fn();
    const session = fakeSession(`Przed\n![[_zalaczniki/${ref}.png]]\nPo`);
    const withImg = { ...note, images: ["old", ref] } as Note;
    const { result } = renderHook(() => useNoteImages({ note: withImg, onUpdate, session }));
    act(() => result.current.removeImage(1));
    // Karetka stała na końcu, za usuniętą linią — cofa się o jej długość.
    expect(session.replaceText).toHaveBeenCalledWith("Przed\nPo", [8, 8]);
    expect(onUpdate).toHaveBeenCalledWith("n1", { images: ["old"] });
    const undo = toastMock.mock.calls.at(-1)?.[1]?.action?.onClick as () => void;
    act(() => undo());
    expect(onUpdate).toHaveBeenLastCalledWith("n1", { images: ["old", ref] });
    expect(session.insertBlock).toHaveBeenCalledWith(expect.objectContaining({ text: "Przed\nPo", at: 6 }), `![[_zalaczniki/${ref}.png]]`);
  });

  it("karetka przed usuniętą linią zostaje na miejscu", () => {
    const ref = "b".repeat(64);
    const session = fakeSession(`Przed\n![[_zalaczniki/${ref}.png]]\nPo`, 2);
    const { result } = renderHook(() => useNoteImages({ note: { ...note, images: [ref] } as Note, onUpdate: vi.fn(), session }));
    act(() => result.current.removeImage(0));
    expect(session.replaceText).toHaveBeenCalledWith("Przed\nPo", [2, 2]);
  });

  it("obraz tylko w galerii: treść bez zmian", () => {
    const onUpdate = vi.fn();
    const session = fakeSession("Tekst");
    const { result } = renderHook(() => useNoteImages({ note, onUpdate, session }));
    act(() => result.current.removeImage(0));
    expect(session.replaceText).not.toHaveBeenCalled();
    expect(onUpdate).toHaveBeenCalledWith("n1", { images: [] });
  });
});
