import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { VaultError } from "@/lib/vault";
import { VaultThrottledError, VaultUnreadableError } from "@/lib/private/types";

// O-2: okna skarbca na podmienionej sesji — logikę kryptografii sprawdzają testy `src/lib/privateNotes*.test.ts`.
const pn = vi.hoisted(() => ({
  unlock: vi.fn(),
  unlockWithPasskey: vi.fn(),
  changePassword: vi.fn(),
  resetPasswordWithRecovery: vi.fn(),
  verifyRecoveryCode: vi.fn(),
  setup: vi.fn(),
  isUnlocked: vi.fn(() => false),
  hasRecovery: vi.fn(() => false),
  hasPasskeys: vi.fn(() => false),
  retryInMs: vi.fn(() => 0),
}));
const passkeyApi = vi.hoisted(() => ({ available: false }));
const ui = vi.hoisted(() => ({ close: vi.fn(), open: vi.fn() }));
const toastFn = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), warning: vi.fn(), error: vi.fn() }));

vi.mock("@/lib/privateNotes", async () => {
  const types = await vi.importActual<typeof import("@/lib/private/types")>("@/lib/private/types");
  return { privateNotes: pn, VaultThrottledError: types.VaultThrottledError, VaultUnreadableError: types.VaultUnreadableError };
});
vi.mock("@/lib/passkey", () => ({ passkeyApiAvailable: () => passkeyApi.available }));
vi.mock("@/lib/vaultUi", () => ({ vaultUi: ui }));
vi.mock("sonner", () => ({ toast: toastFn }));

import { VaultDialog } from "./VaultDialogs";

const STRONG = "kot rower lampa ogród";

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

beforeEach(() => {
  vi.clearAllMocks();
  pn.isUnlocked.mockReturnValue(false);
  pn.hasRecovery.mockReturnValue(false);
  pn.hasPasskeys.mockReturnValue(false);
  pn.retryInMs.mockReturnValue(0);
  passkeyApi.available = false;
});
afterEach(() => vi.useRealTimers());

describe("VaultDialog — odblokowanie", () => {
  it("złe hasło: komunikat, pole wyczyszczone, okno zostaje otwarte", async () => {
    pn.unlock.mockRejectedValue(new VaultError("bad-password"));
    const onDone = vi.fn();
    render(<VaultDialog kind="unlock" onDone={onDone} />);
    type("Hasło skarbca", "zle-haslo");
    fireEvent.click(screen.getByRole("button", { name: "Odblokuj" }));
    expect(await screen.findByText("Nieprawidłowe hasło.")).toBeInTheDocument();
    expect(pn.unlock).toHaveBeenCalledWith("zle-haslo");
    expect(screen.getByLabelText("Hasło skarbca")).toHaveValue("");
    expect(onDone).not.toHaveBeenCalled();
    expect(ui.close).not.toHaveBeenCalled();
  });

  it("limit prób: czas oczekiwania w komunikacie, pole i przycisk wyłączone", async () => {
    pn.unlock.mockRejectedValue(new VaultThrottledError(Date.now() + 30_000));
    render(<VaultDialog kind="unlock" />);
    type("Hasło skarbca", "zle-haslo");
    pn.retryInMs.mockReturnValue(30_000);
    fireEvent.click(screen.getByRole("button", { name: "Odblokuj" }));
    expect(await screen.findByText(/^Za dużo prób\. Spróbuj ponownie za (29|30) s\.$/)).toBeInTheDocument();
    expect(screen.getByLabelText("Hasło skarbca")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Odblokuj" })).toBeDisabled();
  });

  it("limit sprzed otwarcia okna: odliczanie zamiast komunikatu błędu", () => {
    pn.retryInMs.mockReturnValue(12_000);
    render(<VaultDialog kind="unlock" />);
    expect(screen.getByText("Za dużo błędnych prób — odczekaj 12 s.")).toBeInTheDocument();
    expect(screen.getByLabelText("Hasło skarbca")).toBeDisabled();
  });

  it("przerwane odblokowanie (zmiana hasła w tej karcie): komunikat i przycisk znowu dostępny", async () => {
    pn.unlock.mockRejectedValue(new Error("Trwa zmiana hasła skarbca — spróbuj za chwilę"));
    render(<VaultDialog kind="unlock" />);
    type("Hasło skarbca", STRONG);
    fireEvent.click(screen.getByRole("button", { name: "Odblokuj" }));
    expect(await screen.findByText("Trwa zmiana hasła skarbca — spróbuj za chwilę")).toBeInTheDocument();
    type("Hasło skarbca", STRONG);
    expect(screen.getByRole("button", { name: "Odblokuj" })).toBeEnabled();
  });

  it("udane odblokowanie zamyka okno i woła onDone", async () => {
    pn.unlock.mockResolvedValue(undefined);
    const onDone = vi.fn();
    render(<VaultDialog kind="unlock" onDone={onDone} />);
    type("Hasło skarbca", STRONG);
    fireEvent.click(screen.getByRole("button", { name: "Odblokuj" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(ui.close).toHaveBeenCalled();
  });

  it("skarbiec odblokowany już gdzie indziej: okno kończy się od razu", () => {
    pn.isUnlocked.mockReturnValue(true);
    const onDone = vi.fn();
    render(<VaultDialog kind="unlock" onDone={onDone} />);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(pn.unlock).not.toHaveBeenCalled();
  });

  it("passkey zapisany, ale przeglądarka bez WebAuthn: brak przycisku biometrii", () => {
    pn.hasPasskeys.mockReturnValue(true);
    passkeyApi.available = false;
    render(<VaultDialog kind="unlock" />);
    expect(screen.queryByRole("button", { name: "Odblokuj biometrią" })).not.toBeInTheDocument();
  });

  it("biometria odrzucona: komunikat błędu, sesja nie startuje", async () => {
    pn.hasPasskeys.mockReturnValue(true);
    passkeyApi.available = true;
    pn.unlockWithPasskey.mockRejectedValue(new Error("Anulowano biometrię"));
    const onDone = vi.fn();
    render(<VaultDialog kind="unlock" onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: "Odblokuj biometrią" }));
    expect(await screen.findByText("Anulowano biometrię")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("„Mam kod awaryjny” tylko przy skarbcu z kodem i przełącza na reset", () => {
    pn.hasRecovery.mockReturnValue(true);
    render(<VaultDialog kind="unlock" />);
    fireEvent.click(screen.getByRole("button", { name: "Mam kod awaryjny" }));
    expect(screen.getByRole("heading", { name: "Odzyskaj dostęp kodem awaryjnym" })).toBeInTheDocument();
  });
});

describe("VaultDialog — zmiana hasła", () => {
  function fillChange(oldPw = "stare haslo skarbca") {
    type("Obecne hasło", oldPw);
    type("Nowe hasło", STRONG);
    type("Powtórz nowe hasło", STRONG);
  }

  it("różne hasła: komunikat i przycisk wyłączony", () => {
    render(<VaultDialog kind="change" />);
    type("Obecne hasło", "stare haslo skarbca");
    type("Nowe hasło", STRONG);
    type("Powtórz nowe hasło", `${STRONG}x`);
    expect(screen.getByText("Hasła się różnią.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zmień hasło" })).toBeDisabled();
  });

  it("złe obecne hasło: komunikat, bez kodu awaryjnego", async () => {
    pn.changePassword.mockRejectedValue(new VaultError("bad-password"));
    render(<VaultDialog kind="change" />);
    fillChange();
    fireEvent.click(screen.getByRole("button", { name: "Zmień hasło" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nieprawidłowe hasło.");
    expect(screen.queryByTestId("recovery-code")).not.toBeInTheDocument();
  });

  it("nieczytelne notatki: liczba, a potwierdzenie ponawia z dropUnreadable", async () => {
    pn.changePassword.mockRejectedValueOnce(new VaultUnreadableError(["a", "b"]));
    pn.changePassword.mockResolvedValueOnce({ recoveryCode: null, skipped: ["a", "b"] });
    const onDone = vi.fn();
    render(<VaultDialog kind="change" onDone={onDone} />);
    fillChange();
    fireEvent.click(screen.getByRole("button", { name: "Zmień hasło" }));
    expect(await screen.findByText(/Nic nie zostało zmienione: 2 notatek prywatnych/)).toBeInTheDocument();
    expect(pn.changePassword).toHaveBeenLastCalledWith("stare haslo skarbca", STRONG, { withRecovery: true, dropUnreadable: false });
    fireEvent.click(screen.getByRole("button", { name: "Przenieś nieczytelne do kosza i zmień hasło" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(pn.changePassword).toHaveBeenLastCalledWith("stare haslo skarbca", STRONG, { withRecovery: true, dropUnreadable: true });
    expect(toastFn.warning).toHaveBeenCalledWith("2 notatek prywatnych nie dało się odszyfrować i zostały bez zmian");
  });

  it("z passkeyem: ostrzeżenie przed zmianą, po zmianie przypomnienie o ponownym dodaniu", async () => {
    pn.hasPasskeys.mockReturnValue(true);
    pn.changePassword.mockResolvedValue({ recoveryCode: null, skipped: [] });
    render(<VaultDialog kind="change" />);
    expect(screen.getByText("Odblokowanie biometrią zostanie usunięte. Po zmianie dodasz je ponownie w Ustawieniach.")).toBeInTheDocument();
    fillChange();
    fireEvent.click(screen.getByRole("button", { name: "Zmień hasło" }));
    await waitFor(() => expect(toastFn.success).toHaveBeenCalledWith("Zmieniono hasło", { description: "Odblokowanie biometrią trzeba dodać ponownie w Ustawieniach." }));
  });

  it("nowy kod awaryjny: krok z kodem, „Gotowe” dopiero po potwierdzeniu, Escape nie zamyka", async () => {
    pn.changePassword.mockResolvedValue({ recoveryCode: "ABCD-EFGH-IJKL", skipped: [] });
    const onDone = vi.fn();
    render(<VaultDialog kind="change" onDone={onDone} />);
    fillChange();
    fireEvent.click(screen.getByRole("button", { name: "Zmień hasło" }));
    expect(await screen.findByTestId("recovery-code")).toHaveTextContent("ABCD-EFGH-IJKL");
    const done = screen.getByRole("button", { name: "Gotowe" });
    expect(done).toBeDisabled();
    act(() => { fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" }); });
    expect(ui.close).not.toHaveBeenCalled();
    expect(screen.getByTestId("recovery-code")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(done);
    expect(ui.close).toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe("VaultDialog — kod awaryjny", () => {
  it("reset kodem: zły kod daje komunikat, „Wróć” prowadzi do odblokowania", async () => {
    pn.resetPasswordWithRecovery.mockRejectedValue(new VaultError("bad-recovery"));
    render(<VaultDialog kind="recover" />);
    type("Kod awaryjny", "abcd efgh");
    type("Nowe hasło", STRONG);
    type("Powtórz nowe hasło", STRONG);
    fireEvent.click(screen.getByRole("button", { name: "Ustaw nowe hasło" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nieprawidłowy kod awaryjny.");
    fireEvent.click(screen.getByRole("button", { name: "Wróć" }));
    expect(screen.getByRole("heading", { name: "Odblokuj prywatne notatki" })).toBeInTheDocument();
  });

  it("sprawdzenie kodu: nie ten skarbiec — podpowiedź, bez zamykania", async () => {
    pn.verifyRecoveryCode.mockResolvedValue(false);
    render(<VaultDialog kind="checkRecovery" />);
    type("Kod awaryjny", "ABCD-EFGH");
    fireEvent.click(screen.getByRole("button", { name: "Sprawdź" }));
    expect(await screen.findByText(/To nie jest kod tego skarbca/)).toBeInTheDocument();
    expect(ui.close).not.toHaveBeenCalled();
  });
});
