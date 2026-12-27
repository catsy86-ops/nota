import { toast } from "@/lib/notify";
import { downloadBlob } from "@/lib/downloadBlob";

/**
 * Komunikat o nagraniu, którego nie dało się zapisać. `kept`: czy jego fragmenty są całe na dysku. Gdy nie są (pełna
 * pamięć odrzuca i plik, i fragmenty), jedyna kopia jest w pamięci aplikacji — dymek czeka i daje ją pobrać.
 */
export async function recordingLostToast(title: string, problem: string, file: File, kept: () => Promise<boolean>): Promise<void> {
  const lead = problem ? `${problem} ` : "";
  if (await kept()) {
    toast.error(title, { description: `${lead}Nagranie zostaje na urządzeniu: po ponownym otwarciu aplikacji będzie można je odzyskać.`, duration: 9000 });
    return;
  }
  toast.error(title, {
    description: `${lead}Nagranie jest tylko w pamięci aplikacji. Pobierz je, zanim ją zamkniesz.`,
    duration: Infinity,
    action: { label: "Pobierz", onClick: () => void downloadBlob(file, file.name) },
  });
}
