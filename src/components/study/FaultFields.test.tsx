import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { JournalEntry } from "@/lib/study/store";

const setProblemFault = vi.hoisted(() => vi.fn());
vi.mock("@/lib/study/store", () => ({ setProblemFault }));
import { FaultFields } from "./FaultFields";

const fault = { id: "f1", at: 1, kind: "problem", topic: null, text: "", site: "Lipowa 5", checked: [], images: [] } as JournalEntry;
beforeEach(() => setProblemFault.mockClear());
afterEach(cleanup);

it("pole w użyciu zapisuje się, gdy panel znika bez wyjścia z pola", () => {
  const { unmount } = render(<FaultFields fault={fault} />);
  fireEvent.change(screen.getByLabelText("Opis usterki"), { target: { value: "cieknie syfon" } });
  fireEvent.change(screen.getByLabelText("Odpowiedzialny"), { target: { value: "Marek" } });
  expect(setProblemFault).not.toHaveBeenCalled();
  unmount();
  expect(setProblemFault.mock.calls).toEqual([["f1", { text: "cieknie syfon" }], ["f1", { owner: "Marek" }]]);
});

it("po wyjściu z pola zapis jest jeden", () => {
  const { unmount } = render(<FaultFields fault={fault} />);
  const owner = screen.getByLabelText("Odpowiedzialny");
  fireEvent.change(owner, { target: { value: "Marek" } });
  fireEvent.blur(owner);
  unmount();
  expect(setProblemFault.mock.calls).toEqual([["f1", { owner: "Marek" }]]);
});
