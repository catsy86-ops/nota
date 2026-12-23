import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { VaultError } from "@/lib/vault";
import { VaultThrottledError } from "@/lib/private/types";

// Logikę naprawy sprawdza `src/lib/privateNotes.repair.test.ts`; tu same kroki ekranu na podmienionej sesji.
const pn = vi.hoisted(() => ({ repairCandidates: vi.fn(), previewRepair: vi.fn(), applyRepair: vi.fn(), unlock: vi.fn(), unlockWithRecoveryCode: vi.fn() }));
const toastFn = vi.hoisted(() => ({ success: vi.fn() }));
vi.mock("@/lib/privateNotes", async () => {
  const types = await vi.importActual<typeof import("@/lib/private/types")>("@/lib/private/types");
  return { privateNotes: pn, VaultThrottledError: types.VaultThrottledError };
});
vi.mock("@/lib/notify", () => ({ toast: toastFn }));

import { VaultRepair } from "./VaultRepair";

const candidate = { source: "pin", meta: {}, superseded: false };
const plan = { ...candidate, opened: 2, total: 3, damaged: "śmieć" };

async function toForm() {
  render(<VaultRepair />);
  fireEvent.click(screen.getByRole("button", { name: "Znajdź dane do naprawy" }));
  await screen.findByRole("form", { name: "Naprawa skarbca" });
}
async function check(secret = "hasło") {
  fireEvent.change(screen.getByLabelText("Hasło uszkodzonego skarbca"), { target: { value: secret } });
  fireEvent.click(screen.getByRole("button", { name: "Sprawdź" }));
}

beforeEach(() => {
  vi.resetAllMocks();
  pn.repairCandidates.mockResolvedValue([candidate]);
  pn.previewRepair.mockResolvedValue({ ok: true, plan });
  pn.applyRepair.mockResolvedValue({ ok: true, opened: 2, total: 3 });
  pn.unlock.mockResolvedValue(undefined);
});

describe("naprawa skarbca (SK2)", () => {
  it("pokazuje, ile notatek się otworzy, i zapisuje dopiero po „Napraw skarbiec”", async () => {
    await toForm();
    await check();
    expect(await screen.findByTestId("vault-repair-plan")).toHaveTextContent("Otworzy się 2 z 3 notatek.");
    expect(screen.getByText(/Pozostałe notatki zostaną zaszyfrowane/)).toBeInTheDocument();
    expect(pn.applyRepair).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Napraw skarbiec" }));
    await waitFor(() => expect(toastFn.success).toHaveBeenCalledWith("Skarbiec naprawiony", { description: "Otwiera 2 notatki z 3." }));
    expect(pn.applyRepair).toHaveBeenCalledWith(plan);
    expect(pn.unlock).toHaveBeenCalledWith("hasło");
  });

  it("brak danych na urządzeniu: mówi, co dalej, i pozwala szukać ponownie", async () => {
    pn.repairCandidates.mockResolvedValue([]);
    render(<VaultRepair />);
    fireEvent.click(screen.getByRole("button", { name: "Znajdź dane do naprawy" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Na tym urządzeniu nie ma danych do naprawy."));
    expect(screen.getByRole("button", { name: "Szukaj ponownie" })).toBeEnabled();
  });

  it("złe hasło i limit prób: komunikat w ramce, pole wyczyszczone", async () => {
    await toForm();
    pn.previewRepair.mockRejectedValueOnce(new VaultError("bad-password"));
    await check("złe");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("To hasło nie pasuje"));
    expect(screen.getByLabelText("Hasło uszkodzonego skarbca")).toHaveValue("");
    pn.previewRepair.mockRejectedValueOnce(new VaultThrottledError(Date.now() + 20_000));
    await check("złe");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/Spróbuj ponownie za (19|20) s\./));
  });

  it("bez kopii bezpieczeństwa nic nie zmienia; dane sprzed zmiany hasła mają ostrzeżenie", async () => {
    pn.previewRepair.mockResolvedValue({ ok: true, plan: { ...plan, superseded: true } });
    pn.applyRepair.mockResolvedValue({ ok: false, reason: "copy-failed" });
    await toForm();
    await check();
    expect(await screen.findByText(/dane sprzed zmiany hasła/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Napraw skarbiec" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się zapisać kopii bezpieczeństwa"));
    expect(pn.unlock).not.toHaveBeenCalled();
  });
});
