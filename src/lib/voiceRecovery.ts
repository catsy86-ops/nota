import { addAttachmentFiles, describeRejections, type Attachment } from "@/lib/attachments";
import { dateTimePl } from "@/lib/dateFormat";
import { getSaveStatus } from "@/lib/saveStatus";
import { readAbandonedRecording, removeRecording, withRecording, type AbandonedRecording } from "@/lib/voiceFragments";
import { voiceFileName } from "@/lib/voiceRecorder";
import { yjsStore } from "@/lib/yjsStore";

/** `gone` — nagrania już nie ma, `busy` — zajmuje się nim inna karta, `failed` — fragmenty zostają, można ponowić. */
export type KeepResult = { status: "kept"; noteId: string } | { status: "gone" } | { status: "busy" } | { status: "failed"; message: string };

interface KeepTarget {
  /** Nowa notatka z nagraniem; zwraca jej id. */
  addNote: (title: string, recording: Attachment) => string;
  /** Notatka, która już ma ten plik (ponowienie po nieudanym zapisie nie robi drugiej). */
  findNote: (hash: string) => string | undefined;
}

/** Czeka, aż dokument z nową notatką będzie na dysku; `false` = zapis się nie udał. `saveStatus` ma własny limit czasu. */
async function documentSaved(): Promise<boolean> {
  while (getSaveStatus().pendingWrites > 0) await new Promise((r) => setTimeout(r, 50));
  return getSaveStatus().phase !== "error";
}

/** „Zachowaj”: plik do magazynu, nowa notatka z załącznikiem i dopiero po zapisie obu — usunięcie fragmentów. */
export async function keepRecording(rec: AbandonedRecording, target: KeepTarget): Promise<KeepResult> {
  const result = await withRecording(rec.id, async (): Promise<KeepResult> => {
    const blob = await readAbandonedRecording(rec.id);
    if (!blob) return { status: "gone" };
    const at = new Date(rec.startedAt);
    const used = new Map<string, number>();
    yjsStore.referencedAttachments().forEach((a, hash) => used.set(hash, a.size));
    const { added, rejected } = await addAttachmentFiles([new File([blob], voiceFileName(at, blob.type), { type: blob.type })], { current: [], used });
    if (!added[0]) return { status: "failed", message: describeRejections(rejected) ?? "Spróbuj jeszcze raz." };
    const noteId = target.findNote(added[0].hash) ?? target.addNote(`Nagranie ${dateTimePl(at)}`, added[0]);
    if (!(await documentSaved())) return { status: "failed", message: "Notatka z nagraniem nie zapisała się na dysku. Zwolnij miejsce i spróbuj jeszcze raz." };
    // Nieudane sprzątanie nie zmienia wyniku: nagranie jest już w notatce, najwyżej propozycja wróci.
    await removeRecording(rec.id).catch(() => {});
    return { status: "kept", noteId };
  });
  return result ?? { status: "busy" };
}

/** „Usuń”: `false` = nagraniem zajmuje się inna karta. */
export async function deleteRecording(id: string): Promise<boolean> {
  return (await withRecording(id, async () => { await removeRecording(id); return true; })) === true;
}
