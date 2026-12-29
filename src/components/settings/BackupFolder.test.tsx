import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const native = vi.hoisted(() => ({ backupFolderStatus: vi.fn(), pickBackupFolder: vi.fn(), forgetBackupFolder: vi.fn() }));
const actions = vi.hoisted(() => ({ exportNow: vi.fn(async () => true) }));
vi.mock("@/lib/native/backupFolder", () => native);
vi.mock("@/lib/backup/actions", () => actions);
import { BackupFolder } from "./BackupFolder";

const NONE = { chosen: false, ready: false, name: "" };
const READY = { chosen: true, ready: true, name: "NOTKI" };
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it("wybór folderu od razu robi pierwszą kopię; anulowanie niczego nie robi", async () => {
  native.backupFolderStatus.mockResolvedValue(NONE);
  native.pickBackupFolder.mockResolvedValueOnce(NONE).mockResolvedValueOnce(READY);
  render(<BackupFolder sealed={false} lastWrite={() => <p>Zapisów: {actions.exportNow.mock.calls.length}</p>} />);
  fireEvent.click(await screen.findByRole("button", { name: "Wybierz folder" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Wybierz folder" })).toBeEnabled());
  expect(actions.exportNow).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Wybierz folder" }));
  expect(await screen.findByText("NOTKI")).toBeInTheDocument();
  await waitFor(() => expect(actions.exportNow).toHaveBeenCalledTimes(1));
  expect(await screen.findByText("Zapisów: 1")).toBeInTheDocument();
  expect(screen.getByText(/Bez hasła kopię przeczyta każdy/)).toBeInTheDocument();
});

it("cofnięty dostęp jest widoczny jako ostrzeżenie", async () => {
  native.backupFolderStatus.mockResolvedValue({ chosen: true, ready: false, name: "" });
  render(<BackupFolder sealed lastWrite={() => null} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("telefon cofnął dostęp");
  expect(screen.queryByText(/Bez hasła kopię/)).toBeNull();
});
