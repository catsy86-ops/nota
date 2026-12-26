import { dayKey } from "@/lib/dayKey";
import { downloadBlob } from "@/lib/downloadBlob";

/** Plik zgłoszenia: najpierw słowa użytkownika, potem raport diagnostyczny. */
export function reportFile(description: string, diag: string): File {
  return new File([`Co się stało:\n${description.trim()}\n\n${diag}`], `notki-zgloszenie-${dayKey()}.txt`, { type: "text/plain" });
}

/** Arkusz udostępniania telefonu, a gdzie go nie ma — zwykły plik. Zamknięty arkusz (`cancelled`) to nie błąd. */
export async function sendReport(file: File): Promise<"shared" | "saved" | "cancelled" | "failed"> {
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Zgłoszenie problemu: NOTKI" });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    }
  }
  return (await downloadBlob(file, file.name)) === "failed" ? "failed" : "saved";
}
