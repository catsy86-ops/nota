import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { StudyReminder } from "@/lib/study/reminders";
import { ReminderRow } from "./ReminderRow";

afterEach(cleanup);

const at = { siteId: "s1", site: "Lipowa 5" };
type Case = { reminder: StudyReminder; text: string; button: string; calls: { problems?: unknown[]; test?: unknown[]; card?: unknown[] } };
const card = { card: ["s1"] };

/** `Record` pilnuje kompletu: nowy rodzaj przypomnienia musi dostać tu swój przypadek. */
const CASES: Record<StudyReminder["kind"], Case> = {
  "job-today": { reminder: { kind: "job-today", ...at, time: "14:00" }, text: "Zlecenie „Lipowa 5” dziś o 14:00.", button: "Karta budowy", calls: card },
  "stale-problems": { reminder: { kind: "stale-problems", count: 2, oldest: 0 }, text: "2 problemy otwarte od ponad 3 dni", button: "Pokaż otwarte", calls: { problems: [] } },
  "no-test": { reminder: { kind: "no-test", ...at }, text: "Budowa „Lipowa 5”: montaż bez protokołu próby. Zapisz próbę przed zakryciem.", button: "Dodaj próbę", calls: { test: ["Lipowa 5"] } },
  "pre-cover-test": { reminder: { kind: "pre-cover-test", ...at }, text: "Budowa „Lipowa 5”: instalacja odhaczona, a protokołu próby nie ma. Zrób próbę przed zakryciem.", button: "Karta budowy", calls: card },
  "late-order": { reminder: { kind: "late-order", ...at, items: ["Kolano", "Rura", "Klej", "Syfon"] }, text: "Budowa „Lipowa 5”: zamówione ponad 3 dni temu i nie dojechało — Kolano, Rura, Klej i 1 więcej.", button: "Karta budowy", calls: card },
  "delivery-today": { reminder: { kind: "delivery-today", ...at, items: ["Kolano"] }, text: "Dostawa dziś na „Lipowa 5”: Kolano.", button: "Karta budowy", calls: card },
  "service-due": { reminder: { kind: "service-due", ...at, items: ["Przegląd kotła"] }, text: "Serwis „Lipowa 5” na dziś: Przegląd kotła.", button: "Karta budowy", calls: card },
  "quote-silent": { reminder: { kind: "quote-silent", ...at, days: 8 }, text: "Wycena „Lipowa 5” wysłana 8 dni temu i bez odpowiedzi klienta. Zadzwoń albo oznacz ją jako przyjętą lub odrzuconą.", button: "Karta budowy", calls: card },
  "warranty-expiring": { reminder: { kind: "warranty-expiring", ...at, daysLeft: 12 }, text: "Gwarancja „Lipowa 5” kończy się za 12 dni.", button: "Karta budowy", calls: card },
};

describe("ReminderRow: treść, przycisk i akcja każdego rodzaju", () => {
  it.each(Object.entries(CASES))("%s", (_kind, { reminder, text, button, calls }) => {
    const on = { problems: vi.fn(), test: vi.fn(), card: vi.fn() };
    render(<ul><ReminderRow reminder={reminder} onShowProblems={on.problems} onAddTest={on.test} onOpenCard={on.card} /></ul>);
    expect(screen.getByText(text)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: button }));
    for (const key of ["problems", "test", "card"] as const) {
      const want = calls[key];
      expect(on[key].mock.calls, key).toEqual(want ? [want] : []);
    }
  });
});
