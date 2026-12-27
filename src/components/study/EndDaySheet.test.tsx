import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { enterEntryCheck } from "@/lib/study/entryCheckStore";
import { openCheckDay } from "@/lib/study/entryCheck";
import { saveSiteCard } from "@/lib/study/store";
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
