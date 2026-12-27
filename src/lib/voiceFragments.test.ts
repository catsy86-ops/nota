import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clear, createStore, keys, set } from "idb-keyval";
import { IDB, POWLOKA } from "@/lib/storage/names";
import { findAbandonedRecordings, openFragmentWriter, readAbandonedRecording, removeRecording, STALE_WITHOUT_LOCKS_MS, withRecording, type FragmentWriter } from "./voiceFragments";
import { startVoiceRecording } from "./voiceRecorder";
import { clearVoicePending } from "./voicePendingMark";

/** Z dysku, nie z pamięci modułu: „druga karta” w teście to osobna kopia modułu bez zdarzenia `storage`. */
const voicePending = () => localStorage.getItem(POWLOKA.voicePending) === "true";
const db = createStore(IDB.voiceFragments, "fragments");
const TYPE = "audio/webm;codecs=opus";
const chunk = (text: string) => new Blob([text], { type: TYPE });
const textOf = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(r.error);
  r.readAsText(blob);
});
const rows = async () => (await keys(db)).length;

/** Web Locks w pamięci (jsdom ich nie ma): tylko tryb wyłączny. `taken` przeżywa „ubicie” tylko wtedy, gdy test tego chce. */
const taken = new Set<string>();
function fakeLocks() {
  const request = async (name: string, a: unknown, b?: unknown) => {
    const fn = (b ?? a) as (lock: unknown) => unknown;
    if (taken.has(name)) return (a as { ifAvailable?: boolean }).ifAvailable ? fn(null) : new Promise(() => {});
    taken.add(name);
    try { return await fn({ name }); } finally { taken.delete(name); }
  };
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request } });
}

/** Świeży moduł = inna karta albo aplikacja po ponownym starcie (pusta lista własnych nagrań). */
async function otherTab() {
  vi.resetModules();
  return import("./voiceFragments");
}

/** Zostawia w bazie `n` fragmentów bez zakończenia nagrania. */
async function recordAndLeave(open: (at: Date) => FragmentWriter, parts: string[]): Promise<FragmentWriter> {
  const w = open(new Date(2026, 11, 26, 14, 5));
  const before = await rows();
  parts.forEach((p) => w.push(chunk(p), TYPE));
  await vi.waitFor(async () => expect(await rows()).toBe(before + parts.length));
  return w;
}

beforeEach(async () => {
  await clear(db);
  clearVoicePending();
  taken.clear();
  fakeLocks();
});
afterEach(() => {
  Reflect.deleteProperty(navigator, "locks");
  Reflect.deleteProperty(navigator, "mediaDevices");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fragmenty nagrania: odzyskanie po ubiciu aplikacji", () => {
  it("po ponownym starcie nagranie składa się ze wszystkich fragmentów po kolei", async () => {
    await recordAndLeave(openFragmentWriter, ["raz ", "dwa ", "trzy"]);
    expect(voicePending()).toBe(true);
    taken.clear(); // przeglądarka oddaje blokady zamkniętej karty
    const app = await otherTab();
    const { recordings, busy } = await app.findAbandonedRecordings();
    expect(busy).toBe(false);
    expect(recordings).toHaveLength(1);
    expect(recordings[0].startedAt).toBe(new Date(2026, 11, 26, 14, 5).getTime());
    const blob = (await app.readAbandonedRecording(recordings[0].id))!;
    expect(blob.type).toBe("audio/webm");
    expect(await textOf(blob)).toBe("raz dwa trzy");
  });

  it("samo sprawdzenie i odsłuch niczego nie usuwają", async () => {
    await recordAndLeave(openFragmentWriter, ["a", "b"]);
    taken.clear();
    const app = await otherTab();
    const { recordings } = await app.findAbandonedRecordings();
    await app.readAbandonedRecording(recordings[0].id);
    expect(await rows()).toBe(2);
    expect((await app.findAbandonedRecordings()).recordings).toHaveLength(1);
  });

  it("dziura w numerach: nagranie kończy się przed nią", async () => {
    const at = Date.now();
    const row = (t: string) => ({ bytes: new TextEncoder().encode(t).buffer, type: TYPE, startedAt: at, at });
    await set("x/000000", row("a"), db);
    await set("x/000002", row("c"), db);
    expect(await textOf((await readAbandonedRecording("x"))!)).toBe("a");
  });

  it("nieznany wiersz nie jest nagraniem, ale zostaje na dysku", async () => {
    await set("z/000000", { v: 9 }, db);
    expect(await findAbandonedRecordings()).toEqual({ recordings: [], busy: false });
    expect(await rows()).toBe(1);
  });

  it("usunięcie jednego nagrania zostawia drugie i znacznik; po ostatnim znacznik znika", async () => {
    await recordAndLeave(openFragmentWriter, ["a"]);
    await recordAndLeave(openFragmentWriter, ["b"]);
    taken.clear();
    const app = await otherTab();
    const { recordings } = await app.findAbandonedRecordings();
    expect(recordings).toHaveLength(2);
    await app.withRecording(recordings[0].id, () => app.removeRecording(recordings[0].id));
    expect(await rows()).toBe(1);
    expect(voicePending()).toBe(true);
    await app.withRecording(recordings[1].id, () => app.removeRecording(recordings[1].id));
    expect(await rows()).toBe(0);
    expect(voicePending()).toBe(false);
  });
});

describe("fragmenty nagrania: nagranie trwające", () => {
  it("w innej karcie (blokada zajęta) nie jest porzucone i nie da się go ruszyć", async () => {
    await recordAndLeave(openFragmentWriter, ["a"]);
    const app = await otherTab();
    expect(await app.findAbandonedRecordings()).toEqual({ recordings: [], busy: true });
    const id = String((await keys(db))[0]).split("/")[0];
    expect(await app.withRecording(id, async () => "ruszone")).toBeNull();
    expect(await rows()).toBe(1);
  });

  it("własne nagranie tej karty nie jest porzucone także bez Web Locks", async () => {
    Reflect.deleteProperty(navigator, "locks");
    const w = await recordAndLeave(openFragmentWriter, ["a"]);
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 10 * STALE_WITHOUT_LOCKS_MS);
    expect(await findAbandonedRecordings()).toEqual({ recordings: [], busy: true });
    await w.discard();
  });

  it("bez Web Locks decyduje wiek ostatniego fragmentu", async () => {
    Reflect.deleteProperty(navigator, "locks");
    await recordAndLeave(openFragmentWriter, ["a"]);
    const app = await otherTab();
    expect(await app.findAbandonedRecordings()).toEqual({ recordings: [], busy: true });
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + STALE_WITHOUT_LOCKS_MS + 1000);
    expect((await app.findAbandonedRecordings()).recordings).toHaveLength(1);
  });

  it("zakończenie nagrania w jednej karcie nie rusza fragmentów drugiej", async () => {
    const first = await recordAndLeave(openFragmentWriter, ["a"]);
    await recordAndLeave((await otherTab()).openFragmentWriter, ["b"]);
    await first.discard();
    expect(await rows()).toBe(1);
    expect(voicePending()).toBe(true);
  });
});

describe("nagrywanie z zapisem fragmentów", () => {
  class FakeRecorder {
    static isTypeSupported = () => true;
    static last: FakeRecorder;
    state = "inactive";
    mimeType = TYPE;
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    constructor() { FakeRecorder.last = this; }
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; this.onstop?.(); }
    say(text: string) { this.ondataavailable?.({ data: chunk(text) }); }
  }
  beforeEach(() => {
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [] }) } });
  });

  it("po zapisie pliku fragmenty znikają, ale dopiero gdy zapis się skończy", async () => {
    let saved!: () => void;
    const onDone = vi.fn(() => new Promise<void>((r) => { saved = r; }));
    const session = await startVoiceRecording(onDone);
    FakeRecorder.last.say("a");
    FakeRecorder.last.say("b");
    await vi.waitFor(async () => expect(await rows()).toBe(2));
    session.stop();
    expect(onDone).toHaveBeenCalledWith(expect.any(File), expect.any(Function));
    await new Promise((r) => setTimeout(r, 30));
    expect(await rows()).toBe(2);
    saved();
    await vi.waitFor(async () => expect(await rows()).toBe(0));
    await vi.waitFor(() => expect(voicePending()).toBe(false));
    expect(taken.size).toBe(0);
  });

  it("zatrzymanie zaraz po fragmencie nie zostawia spóźnionego wiersza", async () => {
    const session = await startVoiceRecording(() => {});
    FakeRecorder.last.say("a");
    session.stop();
    await vi.waitFor(() => expect(taken.size).toBe(0));
    expect(await rows()).toBe(0);
  });

  it("nieudany zapis pliku zostawia fragmenty do odzyskania", async () => {
    const session = await startVoiceRecording(async (_f, kept) => { expect(await kept()).toBe(true); throw new Error("brak miejsca"); });
    FakeRecorder.last.say("a");
    await vi.waitFor(async () => expect(await rows()).toBe(1));
    session.stop();
    await vi.waitFor(() => expect(taken.size).toBe(0));
    expect((await findAbandonedRecordings()).recordings).toHaveLength(1);
  });

  it("awaria IndexedDB nie psuje nagrania: plik jest cały", async () => {
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => { throw new DOMException("pełno", "QuotaExceededError"); });
    let file: File | null = null;
    let kept: Promise<boolean> | undefined;
    const session = await startVoiceRecording((f, k) => { file = f; kept = k(); });
    FakeRecorder.last.say("raz ");
    await new Promise((r) => setTimeout(r, 20));
    FakeRecorder.last.say("dwa");
    session.stop();
    expect(await textOf(file!)).toBe("raz dwa");
    // Fragmentów nie ma na dysku, więc komunikat nie może obiecać odzyskania.
    expect(await kept).toBe(false);
    await vi.waitFor(() => expect(taken.size).toBe(0));
    expect(await rows()).toBe(0);
  });

  it("baza, która milczy, nie zatrzymuje nagrania", async () => {
    vi.stubGlobal("indexedDB", { open: () => ({}) });
    const fresh = await (async () => { vi.resetModules(); return import("./voiceRecorder"); })();
    let file: File | null = null;
    const session = await fresh.startVoiceRecording((f) => { file = f; });
    FakeRecorder.last.say("a");
    session.stop();
    expect(await textOf(file!)).toBe("a");
  });
});

it("blokada, która nigdy nie przychodzi: pytanie o fragmenty kończy się odpowiedzią „nie ma”", async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request: () => Promise.reject(new DOMException("pamięć zablokowana", "SecurityError")) } });
  vi.useFakeTimers();
  try {
    const w = openFragmentWriter(new Date());
    w.push(chunk("a"), TYPE);
    const kept = w.kept();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await kept).toBe(false);
    w.release();
  } finally {
    vi.useRealTimers();
  }
});

it("`withRecording` i `removeRecording` na nieistniejącym nagraniu nic nie psują", async () => {
  await expect(withRecording("nie-ma", () => removeRecording("nie-ma"))).resolves.toBeUndefined();
});
