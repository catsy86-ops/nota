import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { toast, Toaster } from "sonner";

const native = vi.hoisted(() => ({ enableNativeAlarms: vi.fn() }));
vi.mock("@/lib/native/platform", () => ({ isNativeShell: () => true }));
vi.mock("@/lib/reminders/nativeSink", () => native);

import { nativeAlarmPrefs } from "@/lib/reminders/sink";
import { NotificationReachHint } from "./NotificationReachHint";

beforeEach(() => { nativeAlarmPrefs.set({ enabled: false }); native.enableNativeAlarms.mockReset(); });
afterEach(() => { toast.dismiss(); cleanup(); nativeAlarmPrefs.set({ enabled: false }); });

const show = () => render(<><NotificationReachHint onCalendar={() => {}} onLeave={() => {}} /><Toaster /></>);
const enable = () => screen.queryByRole("button", { name: "Włącz alarmy telefonu" });

describe("alarmy telefonu przy ustawianiu terminu w APK (4.4)", () => {
  it("włącza je na miejscu, a podpowiedź od razu mówi, że powiadomienie przyjdzie zawsze", async () => {
    native.enableNativeAlarms.mockImplementation(async () => nativeAlarmPrefs.set({ enabled: true }));
    show();
    fireEvent.click(enable()!);
    expect(await screen.findByText("Powiadomienie przyjdzie także przy zamkniętej aplikacji.")).toBeInTheDocument();
    expect(enable()).toBeNull();
    expect(screen.queryByRole("button", { name: /Zapisz i dodaj do/ })).toBeNull();
  });

  it("odmowa zgody mówi, gdzie ją zmienić, i zostawia przycisk", async () => {
    native.enableNativeAlarms.mockRejectedValue(new Error("Brak zgody na powiadomienia."));
    show();
    fireEvent.click(enable()!);
    expect(await screen.findByText("Brak zgody na powiadomienia.")).toBeInTheDocument();
    expect(enable()).toBeEnabled();
  });
});
