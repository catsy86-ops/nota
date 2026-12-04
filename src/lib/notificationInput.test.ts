import { describe, expect, it, vi } from "vitest";
import { dispatchNotificationInput, onNotificationInput } from "./notificationInput";

describe("odpowiedź z powiadomienia (A5 planu powiadomień)", () => {
  it("słuchacz dostaje tylko swój rodzaj, bez pustego tekstu; tekst ucięty do 2000 znaków", () => {
    const inbox = vi.fn();
    const snooze = vi.fn();
    const off1 = onNotificationInput("inbox", inbox);
    const off2 = onNotificationInput("snooze-at", snooze);
    dispatchNotificationInput({ kind: "inbox", text: "x".repeat(3000) });
    dispatchNotificationInput({ kind: "inbox", text: "   " });
    dispatchNotificationInput({ kind: "snooze-at", text: "jutro 9:00", noteId: "n1" });
    expect(inbox).toHaveBeenCalledTimes(1);
    expect(inbox.mock.calls[0][0].text).toHaveLength(2000);
    expect(snooze).toHaveBeenCalledWith({ kind: "snooze-at", text: "jutro 9:00", noteId: "n1" });
    off1(); off2();
    dispatchNotificationInput({ kind: "inbox", text: "po odpięciu" });
    expect(inbox).toHaveBeenCalledTimes(1);
  });

  it("odpowiedź bez słuchacza czeka na pierwszego słuchacza swojego rodzaju (zimny start z powiadomienia)", () => {
    dispatchNotificationInput({ kind: "snooze-at", text: "jutro 9:00", noteId: "n2" });
    const got = vi.fn();
    const off = onNotificationInput("snooze-at", got);
    expect(got).toHaveBeenCalledWith({ kind: "snooze-at", text: "jutro 9:00", noteId: "n2" });
    off();
  });
});
