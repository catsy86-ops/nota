import { afterEach, describe, expect, it, vi } from "vitest";
import { HOLD_GRACE_MS, updateHeld } from "./autoUpdate";
import { pickAudioType, startVoiceRecording, voiceFileName } from "./voiceRecorder";

describe("pickAudioType", () => {
  it("woli Opus w WebM, potem MP4 (iPhone), a bez wsparcia zostawia wybór przeglądarce", () => {
    expect(pickAudioType(() => true)).toBe("audio/webm;codecs=opus");
    expect(pickAudioType((t) => t === "audio/mp4")).toBe("audio/mp4");
    expect(pickAudioType(() => false)).toBe("");
  });
});

describe("voiceFileName", () => {
  it("nazwa z datą i godziną, rozszerzenie wg formatu", () => {
    const at = new Date(2026, 9, 18, 14, 5);
    expect(voiceFileName(at, "audio/webm")).toBe("Nagranie 2026-10-18 14-05.webm");
    expect(voiceFileName(at, "audio/mp4")).toBe("Nagranie 2026-10-18 14-05.m4a");
    expect(voiceFileName(at, "audio/ogg")).toBe("Nagranie 2026-10-18 14-05.ogg");
  });
});

describe("startVoiceRecording a samoczynna aktualizacja", () => {
  class FakeRecorder {
    static isTypeSupported = () => true;
    state = "inactive";
    mimeType = "audio/webm";
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; this.onstop?.(); }
  }
  const mic = (getUserMedia: () => Promise<unknown>) => {
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "mediaDevices");
    updateHeld(Date.now() + 60 * 60_000);
  });

  it("nagrywanie wstrzymuje podmianę wersji, zatrzymanie ją zwalnia", async () => {
    mic(async () => ({ getTracks: () => [] }));
    const session = await startVoiceRecording(() => {});
    expect(updateHeld(Date.now() + 2 * 60_000)).toBe(true);
    session.stop();
    expect(updateHeld(Date.now() + HOLD_GRACE_MS + 1)).toBe(false);
  });

  it("bez zgody na mikrofon nic nie wstrzymuje", async () => {
    mic(async () => { throw Object.assign(new Error("nie"), { name: "NotAllowedError" }); });
    await expect(startVoiceRecording(() => {})).rejects.toThrow();
    expect(updateHeld()).toBe(false);
  });
});
