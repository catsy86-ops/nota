import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

/** Granica: zbudowanie i zapis pliku. Treść kopii i szyfrowanie mają testy w `src/lib/backup`, pobranie i przywrócenie — e2e. */
const plik = vi.hoisted(() => ({ exportFullBackup: vi.fn(), shareFullBackup: vi.fn(), pickFullBackup: vi.fn() }));
vi.mock("@/lib/backup/download", async (real) => ({ ...(await real<typeof import("@/lib/backup/download")>()), ...plik }));
const udostepnianie = vi.hoisted(() => ({ canShareBackupFile: vi.fn(() => true) }));
vi.mock("@/lib/backup/canShare", () => udostepnianie);

import { toast, Toaster } from "sonner";
import { NotesProvider } from "@/hooks/NotesProvider";
import type { BackupAttachmentReport } from "@/lib/backup/build";
import { LAST_AUTO_EXPORT_KEY } from "@/lib/backupReminder";
import { getViewPrefs, setViewPref } from "@/lib/viewPrefs";
import { yjsStore } from "@/lib/yjsStore";
import { BackupSettings } from "./BackupSettings";

const MOCNE = "Zielony-Kran-1987-most";
const WYNIK = { filename: "k.json", size: 1, savedToFile: false, downloaded: true, attachments: null, cancelled: false, oversize: false, complete: true, encrypted: false };

function otworz() {
  render(<NotesProvider><BackupSettings /><Toaster /></NotesProvider>);
}
const przycisk = (name: string | RegExp) => screen.getByRole("button", { name });
const zaawansowane = () => fireEvent.click(przycisk(/^Pokaż: kopia automatyczna/));
const pobierz = () => przycisk("Pobierz pełną kopię teraz");
const pole = () => screen.getByLabelText("Hasło do kopii");
const haslo = (value: string) => fireEvent.change(pole(), { target: { value } });
const szyfruj = () => fireEvent.click(screen.getByRole("checkbox", { name: /Zaszyfruj tę kopię hasłem/ }));

function pamiec(info: { persisted: boolean; usage: number; quota: number; persist?: boolean }) {
  let trwala = info.persisted;
  Object.defineProperty(navigator, "storage", {
    configurable: true,
    value: {
      persisted: async () => trwala,
      persist: async () => { trwala = !!info.persist; return trwala; },
      estimate: async () => ({ usage: info.usage, quota: info.quota }),
    },
  });
}

function wyczyscUstawienia() {
  localStorage.clear();
  window.dispatchEvent(new StorageEvent("storage", { key: null }));
}

beforeEach(async () => {
  wyczyscUstawienia();
  vi.clearAllMocks();
  plik.exportFullBackup.mockResolvedValue(WYNIK);
  plik.shareFullBackup.mockResolvedValue("shared");
  udostepnianie.canShareBackupFile.mockReturnValue(true);
  await yjsStore.resetForTests();
});
afterEach(async () => {
  toast.dismiss();
  cleanup();
  Reflect.deleteProperty(navigator, "storage");
  wyczyscUstawienia();
  await yjsStore.resetForTests();
});

describe("BackupSettings — pobieranie i wysyłanie", () => {
  it("pobrana kopia zmienia datę ostatniej kopii", async () => {
    otworz();
    expect(screen.getByText("Nie ma jeszcze kopii.")).toBeInTheDocument();
    fireEvent.click(pobierz());
    expect(await screen.findByText(/^Kopia pobrana/)).toBeInTheDocument();
    expect(plik.exportFullBackup.mock.calls[0][1].password).toBeUndefined();
    cleanup();
    otworz();
    expect(screen.getByText("Ostatnia kopia: dziś.")).toBeInTheDocument();
  });

  it("nieudany zapis mówi o błędzie i nie udaje, że kopia jest", async () => {
    plik.exportFullBackup.mockRejectedValue(new Error("brak miejsca"));
    otworz();
    fireEvent.click(pobierz());
    expect(await screen.findByText("Nie udało się zrobić kopii")).toBeInTheDocument();
    expect(localStorage.getItem(LAST_AUTO_EXPORT_KEY)).toBeNull();
  });

  it("„Wyślij kopię” jest tylko tam, gdzie przeglądarka udostępnia pliki", async () => {
    otworz();
    fireEvent.click(przycisk("Wyślij kopię"));
    expect(await screen.findByText("Wysłano kopię")).toBeInTheDocument();
    cleanup();
    udostepnianie.canShareBackupFile.mockReturnValue(false);
    otworz();
    expect(screen.queryByRole("button", { name: "Wyślij kopię" })).toBeNull();
  });
});

describe("BackupSettings — hasło do kopii", () => {
  it("bez hasła albo ze słabym nie da się pobrać ani wysłać; ocena jest podana słowem", () => {
    otworz();
    expect(screen.queryByLabelText("Hasło do kopii")).toBeNull();
    szyfruj();
    expect(pobierz()).toBeDisabled();
    haslo("krótkie");
    expect(screen.getByText("Za krótkie")).toBeInTheDocument();
    expect(pobierz()).toBeDisabled();
    expect(przycisk("Wyślij kopię")).toBeDisabled();
    haslo(MOCNE);
    expect(screen.getByText("Mocne")).toBeInTheDocument();
    expect(pobierz()).toBeEnabled();
    expect(przycisk("Wyślij kopię")).toBeEnabled();
  });

  it("po udanym zapisie hasło znika z pola", async () => {
    plik.exportFullBackup.mockResolvedValue({ ...WYNIK, encrypted: true });
    otworz();
    szyfruj();
    haslo(MOCNE);
    fireEvent.click(pobierz());
    expect(await screen.findByText(/zaszyfrowana i pobrana/)).toBeInTheDocument();
    expect(plik.exportFullBackup.mock.calls[0][1].password).toBe(MOCNE);
    await waitFor(() => expect(pole()).toHaveValue(""));
  });

  it("po błędzie i po anulowanym wysyłaniu hasło zostaje do ponowienia", async () => {
    plik.exportFullBackup.mockRejectedValue(new Error("x"));
    plik.shareFullBackup.mockResolvedValue("cancelled");
    otworz();
    szyfruj();
    haslo(MOCNE);
    fireEvent.click(pobierz());
    await screen.findByText("Nie udało się zrobić kopii");
    expect(pole()).toHaveValue(MOCNE);
    await act(async () => { fireEvent.click(przycisk("Wyślij kopię")); });
    expect(plik.shareFullBackup.mock.calls[0][1]).toBe(MOCNE);
    expect(pole()).toHaveValue(MOCNE);
  });

  it("wyłączenie szyfrowania zapomina hasło, a kopia idzie jawna", async () => {
    otworz();
    szyfruj();
    haslo(MOCNE);
    szyfruj();
    fireEvent.click(pobierz());
    await screen.findByText(/^Kopia pobrana/);
    expect(plik.exportFullBackup.mock.calls[0][1].password).toBeUndefined();
    szyfruj();
    expect(pole()).toHaveValue("");
  });
});

describe("BackupSettings — niepełna kopia", () => {
  const RAPORT = { tooLarge: [], missing: [], journalPhotos: 2, siteDocs: 0 } as Partial<BackupAttachmentReport> as BackupAttachmentReport;
  beforeEach(() => {
    plik.exportFullBackup.mockImplementation(async (_n: unknown, { confirm }: { confirm: (r: BackupAttachmentReport) => Promise<boolean> }) =>
      (await confirm(RAPORT)) ? WYNIK : { ...WYNIK, cancelled: true });
  });

  it("„Anuluj” nie zapisuje kopii, a „Zapisz mimo to” zapisuje", async () => {
    otworz();
    fireEvent.click(pobierz());
    let okno = await screen.findByRole("alertdialog", { name: "Kopia będzie niepełna" });
    expect(okno).toHaveTextContent("Pominięte zdjęcia z budowy: 2");
    fireEvent.click(within(okno).getByRole("button", { name: "Anuluj" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(localStorage.getItem(LAST_AUTO_EXPORT_KEY)).toBeNull();

    fireEvent.click(pobierz());
    okno = await screen.findByRole("alertdialog", { name: "Kopia będzie niepełna" });
    fireEvent.click(within(okno).getByRole("button", { name: "Zapisz mimo to" }));
    expect(await screen.findByText(/^Kopia pobrana/)).toBeInTheDocument();
    expect(localStorage.getItem(LAST_AUTO_EXPORT_KEY)).not.toBeNull();
  });
});

describe("BackupSettings — ustawienia kopii", () => {
  it("odznaczone obrazy planów i podpisy zostają poza kopią", () => {
    otworz();
    expect(screen.queryByRole("checkbox", { name: /Obrazy planów w kopii/ })).toBeNull(); // 4.5: zwinięte
    zaawansowane();
    fireEvent.click(screen.getByRole("checkbox", { name: /Obrazy planów w kopii/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Podpisy klientów w kopii/ }));
    expect(getViewPrefs()).toMatchObject({ backupPlanImages: false, backupSignatures: false });
  });

  it("suwaki zmieniają liczbę dni w nagłówku, a zero wyłącza kopię i czyści datę ostatniej", () => {
    localStorage.setItem(LAST_AUTO_EXPORT_KEY, String(Date.now()));
    setViewPref("autoExportDays", 1);
    otworz();
    zaawansowane();
    const kopia = screen.getByRole("slider", { name: "Kopia automatyczna: co ile dni" });
    expect(screen.getByRole("heading", { name: "Kopia automatyczna co 1 dzień" })).toBeInTheDocument();
    fireEvent.keyDown(kopia, { key: "ArrowLeft" });
    expect(getViewPrefs().autoExportDays).toBe(0);
    expect(screen.getByRole("heading", { name: /^Kopia automatyczna \(wył/ })).toBeInTheDocument();
    expect(localStorage.getItem(LAST_AUTO_EXPORT_KEY)).toBeNull();
    fireEvent.keyDown(screen.getByRole("slider", { name: "Przypomnienie o kopii: co ile dni" }), { key: "ArrowRight" });
    expect(screen.getByRole("heading", { name: "Przypomnienie co 15 dni" })).toBeInTheDocument();
  });

  it("reset sekcji wymienia, co się zmieni, i nie rusza innych ustawień", () => {
    setViewPref("layout", "list");
    otworz();
    zaawansowane();
    const reset = przycisk("Przywróć domyślne w tej sekcji");
    expect(reset).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /Obrazy planów w kopii/ }));
    fireEvent.click(reset);
    const okno = screen.getByRole("alertdialog");
    expect(okno).toHaveTextContent("Zmienią się: obrazy planów w kopii.");
    fireEvent.click(within(okno).getByRole("button", { name: "Przywróć" }));
    expect(getViewPrefs()).toMatchObject({ backupPlanImages: true, layout: "list" });
  });
});

describe("BackupSettings — trwałość danych", () => {
  it("prośba o trwały magazyn: zgoda zmienia opis i chowa przycisk", async () => {
    pamiec({ persisted: false, usage: 1, quota: 100, persist: true });
    otworz();
    expect(await screen.findByText(/Przeglądarka może sama wyczyścić dane/)).toBeInTheDocument();
    fireEvent.click(przycisk("Poproś przeglądarkę o trwałe przechowywanie"));
    expect(await screen.findByText(/nie będzie automatycznie czyścić/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Poproś przeglądarkę/ })).toBeNull();
  });

  it("odmowa zostawia przycisk i mówi, co zrobić", async () => {
    pamiec({ persisted: false, usage: 1, quota: 100, persist: false });
    otworz();
    fireEvent.click(await screen.findByRole("button", { name: "Poproś przeglądarkę o trwałe przechowywanie" }));
    expect(await screen.findByText(/nie zgodziła się na trwałe/)).toBeInTheDocument();
    expect(przycisk("Poproś przeglądarkę o trwałe przechowywanie")).toBeEnabled();
  });

  it("ostrzega dopiero powyżej 80% zajętego miejsca", async () => {
    pamiec({ persisted: true, usage: 85, quota: 100 });
    otworz();
    expect(await screen.findByText(/^Zajęte 85% miejsca/)).toHaveAttribute("role", "alert");
    cleanup();
    pamiec({ persisted: true, usage: 80, quota: 100 });
    otworz();
    await screen.findByText(/nie będzie automatycznie czyścić/);
    expect(screen.queryByText(/^Zajęte 80% miejsca/)).toBeNull();
  });
});
