import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const toastMock = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));

import { SiteBillingDues } from "./SiteBillingDues";
import { CorrectionDialog } from "./CorrectionDialog";
import { getInvoices, issueInvoice, setInvoiceSent } from "@/lib/ksef/invoicesStore";
import type { InvoiceRecord } from "@/lib/ksef/yInvoices";
import { getSiteBilling } from "@/lib/study/billingStore";
import type { SiteBilling } from "@/lib/study/billing";

const site = { id: "t31-site", name: "Lipowa 5", created: 1_700_000_000_000 } as never;
const billing = (payments: SiteBilling["payments"] = []): SiteBilling => ({ modes: ["lump"], lump: 5000, typeRates: {}, stageAmounts: {}, payments });

beforeEach(() => { toastMock.error.mockClear(); });
afterEach(() => cleanup());

describe("SiteBillingDues (T31)", () => {
  it("ryczałt bez wpłat: do zapłaty cała kwota", () => {
    render(<SiteBillingDues site={site} billing={billing()} points={[]} />);
    expect(screen.getByTestId("billing-due")).toHaveTextContent(/Zostało do zapłaty/);
    expect(screen.getByTestId("billing-due")).toHaveTextContent(/5\D?000/);
  });

  it("wpłata 3 000 zmniejsza kwotę do 2 000, wpłata ponad ryczałt daje nadpłatę", () => {
    const pay = (amount: number) => [{ id: "p1", day: "2026-11-03", amount }];
    const { rerender } = render(<SiteBillingDues site={site} billing={billing(pay(3000))} points={[]} />);
    expect(screen.getByTestId("billing-due")).toHaveTextContent(/Zostało do zapłaty/);
    expect(screen.getByTestId("billing-due")).toHaveTextContent(/2\D?000/);
    rerender(<SiteBillingDues site={site} billing={billing(pay(6000))} points={[]} />);
    expect(screen.getByTestId("billing-due")).toHaveTextContent(/Nadpłata/);
  });

  it("zła kwota wpłaty daje komunikat i nic nie zapisuje; poprawna trafia do magazynu", () => {
    render(<SiteBillingDues site={site} billing={billing()} points={[]} />);
    fireEvent.click(screen.getByRole("button", { name: /Wpłata \(zaliczka\)/ }));
    const form = screen.getByRole("form", { name: "Nowa wpłata" });
    fireEvent.change(within(form).getByLabelText("Kwota wpłaty (zł)"), { target: { value: "abc" } });
    fireEvent.click(within(form).getByRole("button", { name: "Zapisz wpłatę" }));
    expect(toastMock.error).toHaveBeenCalledWith(expect.stringMatching(/^Wpłata: wpisz kwotę/));
    expect(getSiteBilling("t31-site").payments).toHaveLength(0);

    fireEvent.change(within(form).getByLabelText("Kwota wpłaty (zł)"), { target: { value: "1250,50" } });
    fireEvent.click(within(form).getByRole("button", { name: "Zapisz wpłatę" }));
    expect(getSiteBilling("t31-site").payments.map((p) => p.amount)).toEqual([1250.5]);
  });
});

describe("SiteBillingDues: przypomnienie o zapłacie", () => {
  const withPhone = (phone: string) => render(<SiteBillingDues site={{ ...(site as object), phone } as never} billing={billing()} points={[]} />);

  it("jest przy dobrym numerze, a przy złym go nie ma, jak bez numeru", () => {
    withPhone("600 100 200");
    expect(screen.getByRole("button", { name: "Przypomnij SMS-em" })).toBeEnabled();
    cleanup();
    withPhone("12345");
    expect(screen.queryByTestId("billing-remind")).toBeNull();
  });
});

describe("CorrectionDialog: pola i numer KSeF", () => {
  async function invoice(): Promise<InvoiceRecord> {
    const res = await issueInvoice("t31-site", {
      issueDate: "2026-11-11", saleDate: "2026-11-10",
      seller: { name: "Jan Kowalski", nip: "5260250274", address1: "ul. Lipowa 5" },
      buyer: { name: "Anna Nowak", nip: "", address1: "ul. Polna 2" },
      priceMode: "gross",
      lines: [{ name: "Rura", unit: "m", qtyMilli: 1000, unitPrice: 12300, rate: 8 }],
    });
    if (!res.ok) throw new Error("brak faktury");
    return res.record;
  }
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const issue = () => fireEvent.click(screen.getByTestId("correction-issue"));

  it("kwota ze spacją działa; puste i złe pole ma błąd i blokuje wystawienie", async () => {
    const onClose = vi.fn();
    const record = await invoice();
    render(<CorrectionDialog record={record} onClose={onClose} />);
    const count = getInvoices().length;
    const price = screen.getByLabelText("Cena pozycji 1");
    for (const bad of ["", "abc", "1.250,50"]) {
      type("Cena pozycji 1", bad);
      expect(price).toHaveAttribute("aria-invalid", "true");
      expect(price).toHaveAccessibleDescription(/^Cena: wpisz kwotę/);
      expect(screen.getByTestId("correction-gross")).toHaveTextContent("—");
    }
    type("Przyczyna korekty", "Błąd w cenie");
    issue();
    expect(price).toHaveFocus();
    expect(getInvoices()).toHaveLength(count);

    type("Cena pozycji 1", "1 250,50");
    expect(price).not.toHaveAttribute("aria-invalid", "true");
    type("Ilość pozycji 1", "0");
    expect(screen.getByLabelText("Ilość pozycji 1")).toHaveAccessibleDescription(/^Ilość: wpisz liczbę/);
    type("Ilość pozycji 1", "0,125");
    issue();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const saved = getInvoices().find((r) => r.invoice.correction?.originalNumber === record.number)!;
    expect(saved.invoice.lines[0]).toMatchObject({ qtyMilli: 125, unitPrice: 125050 });
  });

  it("usunięcie pozycji ze złym polem zdejmuje błąd", async () => {
    render(<CorrectionDialog record={await invoice()} onClose={() => {}} />);
    type("Ilość pozycji 1", "");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Usuń pozycję 1" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTestId("correction-gross")).not.toHaveTextContent("—");
  });

  it("faktura oznaczona jako wgrana: bez numeru KSeF korekty nie ma, z numerem jest", async () => {
    const onClose = vi.fn();
    const record = await invoice();
    act(() => { setInvoiceSent(record.id, Date.now()); });
    render(<CorrectionDialog record={record} onClose={onClose} />);
    const count = getInvoices().length;
    type("Cena pozycji 1", "100");
    type("Przyczyna korekty", "Rabat");
    issue();
    const field = screen.getByLabelText("Numer KSeF faktury korygowanej");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(/Wpisz jej numer KSeF/);
    expect(getInvoices()).toHaveLength(count);

    const number = "5260250274-20261112-ABCDEF-123456-AB";
    type("Numer KSeF faktury korygowanej", number);
    issue();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(getInvoices().find((r) => r.invoice.correction?.originalNumber === record.number)?.invoice.correction?.ksefNumber).toBe(number);
  });
});
