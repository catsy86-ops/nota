import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
const undo = vi.hoisted(() => vi.fn<(message: string, undo: () => void) => void>());
vi.mock("@/lib/undoToast", () => ({ toastWithUndo: undo }));

import { enterEntryCheck } from "@/lib/study/entryCheckStore";
import { openCheckDay } from "@/lib/study/entryCheck";
import { getStudy, saveSiteCard, setDayHours } from "@/lib/study/store";
import { yjsStore } from "@/lib/yjsStore";
import { EndDaySheet } from "./EndDaySheet";

const t = (h: number, m = 0) => new Date(2026, 11, 28, h, m).getTime();
beforeEach(async () => { localStorage.clear(); await yjsStore.resetForTests(); vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("godzina wyjścia liczy się od teraz, nie od otwarcia arkusza", () => {
  vi.setSystemTime(t(15));
  saveSiteCard("lipowa", { name: "Lipowa 5", address: "", investor: "" });
  enterEntryCheck("lipowa", openCheckDay(new Map(), "lipowa", t(7)), t(7));
  render(<EndDaySheet open onOpenChange={() => {}} journal={[]} wholesaleCount={0} onHours={() => {}} onReport={() => {}} onOrder={() => {}} />);
  vi.setSystemTime(t(16, 10));
  const exit = screen.getByLabelText("Godzina wyjścia: Lipowa 5");
  fireEvent.change(exit, { target: { value: "16:00" } });
  expect(exit).not.toHaveAttribute("aria-invalid");
  fireEvent.change(exit, { target: { value: "18:00" } });
  expect(exit).toHaveAttribute("aria-invalid", "true");
});

it("jeden przycisk zapisuje wyjście i godziny; „Cofnij” zdejmuje oba, a wpisane ręcznie godziny zostają", () => {
  vi.setSystemTime(t(15));
  saveSiteCard("lipowa", { name: "Lipowa 5", address: "", investor: "" });
  enterEntryCheck("lipowa", "2026-12-28", t(7));
  const sheet = () => render(<EndDaySheet open onOpenChange={() => {}} journal={[]} wholesaleCount={0} onHours={() => {}} onReport={() => {}} onOrder={() => {}} />);
  const hours = () => getStudy().sites.lipowa.hours ?? [];
  sheet();
  fireEvent.click(screen.getByRole("button", { name: "Zapisz wyjście i godziny" }));
  expect(hours()).toEqual([{ id: "2026-12-28", minutes: 480 }]);
  expect(screen.getByTestId("end-day-text")).toHaveTextContent("Godziny są zapisane na budowach.");
  act(() => undo.mock.lastCall![1]());
  expect(hours()).toEqual([]);
  act(() => setDayHours("2026-12-28", { lipowa: 300 }));
  fireEvent.click(screen.getByRole("button", { name: "Zapisz wyjście" }));
  expect(hours()).toEqual([{ id: "2026-12-28", minutes: 300 }]);
});

it("wejścia z wczoraj i po północy: godziny obu dni mają swój przycisk", () => {
  vi.setSystemTime(t(27));
  const onHours = vi.fn();
  saveSiteCard("lipowa", { name: "Lipowa 5", address: "", investor: "" });
  saveSiteCard("klonowa", { name: "Klonowa 3", address: "", investor: "" });
  enterEntryCheck("lipowa", "2026-12-28", t(20));
  enterEntryCheck("klonowa", "2026-12-29", t(24, 30));
  render(<EndDaySheet open onOpenChange={() => {}} journal={[]} wholesaleCount={0} onHours={onHours} onReport={() => {}} onOrder={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Zapisz wyjścia i godziny" }));
  expect(screen.getByTestId("end-day-text")).toHaveTextContent(/Lipowa 5: 20:00–03:00, 7 h; Klonowa 3: 00:30–03:00/);
  fireEvent.click(screen.getByRole("button", { name: "Godziny z wczoraj" }));
  fireEvent.click(screen.getByRole("button", { name: "Godziny z dziś" }));
  expect(onHours.mock.calls).toEqual([["2026-12-28"], ["2026-12-29"]]);
});
