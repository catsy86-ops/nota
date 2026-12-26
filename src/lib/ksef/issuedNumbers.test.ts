import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ensureQuoteNumber, removeJob, setJobMeta } from "@/lib/study/jobsStore";
import { answerLastNumber, askAfterRestore, issuedNumbers, noteNumber, useLastUnknown } from "./issuedNumbers";
import { issueInvoice } from "./invoicesStore";
import type { Invoice } from "./invoice";

const draft: Omit<Invoice, "number"> = {
  issueDate: "2026-11-11", saleDate: "2026-11-10",
  seller: { name: "Jan Kowalski", nip: "5260250274", address1: "ul. Lipowa 5" },
  buyer: { name: "Anna Nowak", nip: "", address1: "ul. Polna 2" },
  priceMode: "gross",
  lines: [{ name: "Wymiana baterii", unit: "szt.", qtyMilli: 1000, unitPrice: 12300, rate: 8 }],
};
const now = new Date(2026, 10, 11, 12).getTime();

describe("wydane numery (2.7)", () => {
  it("numer usuniętej wyceny nie trafia do innego klienta", () => {
    setJobMeta("s1", {});
    expect(ensureQuoteNumber("s1", "2026-11-11", "Q")?.number).toBe("W/Q/2026/001");
    removeJob("s1");
    setJobMeta("s2", {});
    expect(ensureQuoteNumber("s2", "2026-11-11", "Q")?.number).toBe("W/Q/2026/002");
  });

  it("licznik tylko rośnie, a obce napisy pomija", () => {
    noteNumber("FV/X/2026/007");
    noteNumber("FV/X/2026/003");
    noteNumber("cokolwiek/9");
    noteNumber("FV/X/2026/abc");
    expect(issuedNumbers().filter((n) => !n.startsWith("W/Q"))).toEqual(["FV/X/2026/007"]);
  });

  it("po kopii pyta, dopóki nie zna ostatniego numeru; następna faktura jest o jeden wyższa", async () => {
    const fv = renderHook(() => useLastUnknown("FV", "A"));
    const fk = renderHook(() => useLastUnknown("FK", "A"));
    expect(fv.result.current).toBe(false);
    act(() => askAfterRestore());
    expect([fv.result.current, fk.result.current]).toEqual([true, true]);
    act(() => answerLastNumber("FV", "A", 2026, 12));
    expect([fv.result.current, fk.result.current]).toEqual([false, true]);
    const r = await issueInvoice("lipowa-5", draft, now);
    expect(r.ok && r.record.number).toBe("FV/A/2026/013");
    // Kolejna kopia na tym samym telefonie: numer jest znany, więc bez pytania.
    act(() => askAfterRestore());
    expect(fv.result.current).toBe(false);
  });

  it("odpowiedź 0 (żadnej w tym roku) też kończy pytanie", () => {
    const { result } = renderHook(() => useLastUnknown("FK", "B"));
    expect(result.current).toBe(true);
    act(() => answerLastNumber("FK", "B", 2026, 0));
    expect(result.current).toBe(false);
  });
});
