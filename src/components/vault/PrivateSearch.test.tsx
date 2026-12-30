import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getDiagEntries } from "@/lib/diagnostics";
import { privateNotes } from "@/lib/privateNotes";
import { loadRecentSearches } from "@/lib/recentSearches";
import type { Note } from "@/lib/types/note";
import { yjsStore } from "@/lib/yjsStore";
import { PrivateSearch } from "./PrivateSearch";

/**
 * Zabezpieczenia szukania w skarbcu, na prawdziwym singletonie `privateNotes` i prawdziwym dokumencie. `SEKRET` stoi
 * w treści notatki prywatnej, `PYTANIE` to zapytanie — żadne z nich nie może wyjść poza pamięć i ekran.
 */
const PW = "hasło-do-testów-12345";
const SEKRET = "Kryptonim Bursztyn u notariusza";
const PYTANIE = "bursztyn";
const note = (id: string, over: Partial<Note> = {}): Note => ({
  id, title: `Tytuł ${id}`, content: `Treść ${id}`, color: "default", pinned: false, archived: false, trashed: false,
  trashedAt: null, labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null,
  order: 0, createdAt: 1_000, updatedAt: 1_000, ...over,
});

const field = () => screen.getByRole("searchbox", { name: "Szukaj w treści prywatnych" });
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const pageText = () => document.body.innerHTML + [...document.querySelectorAll("input")].map((i) => i.value).join(" ");
/** Tekst z dowolnego zapisu: napisy wprost, reszta jako JSON, bajty jako UTF-8. */
const written = (args: unknown[]) => args.map((a) => (a instanceof Uint8Array ? new TextDecoder().decode(a) : typeof a === "string" ? a : JSON.stringify(a) ?? "")).join(" ");
const expectClean = (text: string) => {
  expect(text).not.toMatch(/bursztyn/i);
  expect(text).not.toContain("Kryptonim");
};

const onOpen = vi.fn();
const show = () => render(<PrivateSearch notes={yjsStore.projectNotes()} onOpen={onOpen} />);

beforeEach(async () => {
  localStorage.clear();
  onOpen.mockReset();
  await yjsStore.resetForTests();
  await yjsStore.ready();
  yjsStore.upsertNote(note("p", { title: "Umowa", content: SEKRET }));
  yjsStore.upsertNote(note("jawna", { content: "bursztyn w jawnej notatce" }));
  await privateNotes.setup(PW);
  expect(await privateNotes.lockNote("p")).toEqual({ ok: true });
});
afterEach(async () => {
  cleanup();
  await privateNotes.lock();
  vi.restoreAllMocks();
});

describe("PrivateSearch", () => {
  it("znajduje notatkę po treści, pomija jawne i otwiera wynik", () => {
    show();
    type(PYTANIE);
    const hits = screen.getAllByRole("listitem");
    expect(hits).toHaveLength(1);
    expect(hits[0].textContent).toBe(`Umowa${SEKRET}`);
    fireEvent.click(screen.getByRole("button", { name: /Umowa/ }));
    expect(onOpen).toHaveBeenCalledWith("p");
  });

  it("zablokowany skarbiec: nie ma pola ani wyników", async () => {
    await privateNotes.lock();
    show();
    expect(document.querySelector("input")).toBeNull();
    expect(screen.queryByTestId("private-search")).toBeNull();
  });

  it("blokada od razu zabiera zapytanie i wyniki, a po odblokowaniu pole jest puste", async () => {
    show();
    type(PYTANIE);
    expect(pageText()).toContain("Kryptonim");
    let locking!: Promise<void>;
    // Bez czekania na koniec blokady: już pierwsza faza („locking”) ma wszystko schować.
    act(() => { locking = privateNotes.lock(); });
    expect(privateNotes.phase()).toBe("locking");
    expectClean(pageText());
    expect(document.querySelector("input")).toBeNull();
    await act(async () => { await locking; });
    expect(privateNotes.peek("p")).toBeUndefined();
    await act(async () => { await privateNotes.unlock(PW); });
    expect(field()).toHaveValue("");
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("blokada wymuszona nagłówkiem z innego urządzenia też chowa wyniki", async () => {
    show();
    type(PYTANIE);
    const meta = yjsStore.getVaultMeta() as { epoch: number };
    await act(async () => {
      yjsStore.setVaultMeta({ ...meta, epoch: meta.epoch + 1 } as never);
      await vi.waitFor(() => expect(privateNotes.isUnlocked()).toBe(false));
    });
    expectClean(pageText());
    await act(async () => { yjsStore.setVaultMeta(meta as never); });
  });

  it("wyjście z widoku i powrót: zapytania nie ma", () => {
    const first = show();
    type(PYTANIE);
    first.unmount();
    show();
    expect(field()).toHaveValue("");
  });

  it("zapytanie i treść nie trafiają do localStorage, sessionStorage, adresu ani historii szukania", () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    const push = vi.spyOn(window.history, "pushState");
    const replace = vi.spyOn(window.history, "replaceState");
    show();
    type(PYTANIE);
    fireEvent.keyDown(field(), { key: "Enter" });
    fireEvent.blur(field());
    fireEvent.click(screen.getByRole("button", { name: /Umowa/ }));
    expectClean(written([...set.mock.calls, ...push.mock.calls, ...replace.mock.calls].flat()));
    expectClean(JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + window.location.href);
    expect(loadRecentSearches()).toEqual([]);
  });

  it("nie trafiają do IndexedDB (indeks szukania, wektory znaczenia, baza dokumentu) ani do Workera", async () => {
    const put = vi.spyOn(IDBObjectStore.prototype, "put");
    const add = vi.spyOn(IDBObjectStore.prototype, "add");
    const post = vi.fn();
    vi.stubGlobal("Worker", class { postMessage = post; addEventListener() {} removeEventListener() {} terminate() {} });
    show();
    type(PYTANIE);
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    vi.unstubAllGlobals();
    expectClean(written([...put.mock.calls, ...add.mock.calls].flat()));
    expect(post).not.toHaveBeenCalled();
  });

  it("nie zmieniają dokumentu Yjs i nie ma ich w nim jawnie", () => {
    const update = vi.fn();
    yjsStore.doc.on("updateV2", update);
    show();
    type(PYTANIE);
    yjsStore.doc.off("updateV2", update);
    expect(update).not.toHaveBeenCalled();
    expect(new TextDecoder().decode(yjsStore.encodeSyncState())).not.toContain("Kryptonim");
  });

  it("nie trafiają do dziennika diagnostycznego ani konsoli", () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    show();
    type(PYTANIE);
    type(`${PYTANIE} (.*[`);
    expectClean(JSON.stringify(getDiagEntries()) + written(spies.flatMap((s) => s.mock.calls.flat())));
  });

  it("pole nie oddaje tekstu przeglądarce: bez autouzupełniania i sprawdzania pisowni, poza formularzem", () => {
    show();
    const input = field();
    expect(input.getAttribute("autocomplete")).toBe("off");
    expect(input.getAttribute("spellcheck")).toBe("false");
    expect(input.getAttribute("name")).toBeNull();
    expect(input.closest("form")).toBeNull();
  });
});
