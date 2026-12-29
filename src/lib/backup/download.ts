import { format } from "date-fns";
import { pl } from "date-fns/locale";
import type { Note } from "@/lib/types/note";
import { filledPropEntries, type PropDef } from "@/lib/noteProps";
import type { FullBackup } from "@/lib/noteSchema";
import { tryWriteBackupToFile } from "@/lib/backupFileHandle";
import { formatFileSize } from "@/lib/attachments";
import { download, saveBackupBlob } from "@/lib/downloadBlob";
import { countContent } from "@/lib/contentCount";
import { yjsStore } from "@/lib/yjsStore";
import { imageStore } from "@/lib/imageStore";
import { toast } from "@/lib/notify";
import { markBackup } from "@/lib/backupReminder";
import { APP_NAME } from "@/lib/appName";
import { stripImageEmbeds } from "@/lib/imageEmbeds";
import { buildFullBackupWithReport, describeSkippedAttachments, embeddableImages, withEmbeddedImages, withStoredImages, type BackupAttachmentReport } from "./build";
import { BACKUP_OVERSIZE_NOTE, MAX_ENCRYPTED_FILE_SIZE, MAX_IMPORT_FILE_SIZE, isBackupOversize, isEncryptedBackup, loadSchemas, parseFullBackup } from "./parse";

/** Zapis i odczyt plików (DOM: `<input type=file>`, pobieranie, `navigator.share`) — jedyne miejsce kopii, które dotyka przeglądarki. */
export { download };

/**
 * Tekst kopii: z `password` zaszyfrowany tym hasłem (Fala 2.6), bez niego kluczem kopii, gdy szyfrowanie jest włączone
 * (krok 30), a inaczej jawny. Brak klucza przy włączonym szyfrowaniu to błąd, nie jawna kopia.
 */
async function sealBackup(plain: string, plainName: string, password: string | undefined): Promise<{ data: string; name: string; encrypted: boolean }> {
  if (password === undefined) {
    const { readBackupKey } = await import("./backupKey");
    const key = await readBackupKey();
    if (!key) return { data: plain, name: plainName, encrypted: false };
    const enc = await import("./encrypted");
    return { data: await enc.encryptBackupWithKey(plain, key), name: enc.encryptedBackupName(plainName), encrypted: true };
  }
  const enc = await import("./encrypted");
  return { data: await enc.encryptBackupText(plain, password), name: enc.encryptedBackupName(plainName), encrypted: true };
}

export async function exportToJSON(notes: Note[], filename?: string): Promise<{ filename: string; size: number }> {
  const data = JSON.stringify(await withEmbeddedImages(notes), null, 2);
  const name = filename || `notki-notatki-${format(new Date(), "yyyy-MM-dd-HHmm")}.json`;
  download(data, name, "application/json");
  return { filename: name, size: new Blob([data]).size };
}

/**
 * Pełny backup: notatki + etykiety + foldery, wystarczający do odtworzenia całej bazy.
 * Jeśli w Ustawieniach wybrano jeden, zapamiętany plik (File System Access API,
 * desktop Chrome/Edge), nadpisuje go zamiast pobierać kolejny plik do Pobranych.
 */
export async function exportFullBackup(
  filename?: string,
  { allowDownload = true, confirm, password }: { allowDownload?: boolean; confirm?: (report: BackupAttachmentReport) => Promise<boolean>; /** Fala 2.6: kopia szyfrowana innym, jednorazowym hasłem — tylko pobranie, bez zapisu do zapamiętanego pliku. */ password?: string } = {},
): Promise<{ filename: string; size: number; savedToFile: boolean; downloaded: boolean; attachments: BackupAttachmentReport; cancelled: boolean; oversize: boolean; /** `false`: baza nie wczytała się w całości, więc w pliku może brakować danych. */ complete: boolean; encrypted: boolean }> {
  const silentBefore = imageStore.silentReads();
  const { backup, attachments } = await buildFullBackupWithReport();
  // Baza danych albo zdjęć milczała: ta kopia jest niepełna i nie może zastąpić dobrego pliku — najwyżej pobranie obok.
  const complete = yjsStore.loadedFromDisk() && imageStore.silentReads() === silentBefore;
  // D3: gdy kopia pominie załączniki, pytamy przed zapisem (kopia jest już zbudowana, nic nie buduje się drugi raz).
  if (confirm && describeSkippedAttachments(attachments) && !(await confirm(attachments))) {
    return { filename: "", size: 0, savedToFile: false, downloaded: false, attachments, cancelled: true, oversize: false, complete, encrypted: false };
  }
  const plain = JSON.stringify(backup, null, 2);
  const plainName = filename || `notki-kopia-${format(new Date(), "yyyy-MM-dd-HHmm")}.json`;
  const { data, name, encrypted } = await sealBackup(plain, plainName, password);
  // Zapamiętany plik to cel kopii automatycznych — kopii z jednorazowym hasłem tam nie wpisujemy.
  // Kopia, której aplikacja nie wczyta, też nie zastępuje dobrego pliku: najwyżej pobranie obok.
  // Limit wczytywania liczy się od jawnej kopii: zaszyfrowany plik ma wyższy limit rozmiaru.
  const oversize = isBackupOversize(new Blob([plain]).size);
  const savedToFile = password === undefined && complete && !oversize && (await tryWriteBackupToFile(data, countContent(yjsStore.doc), name));
  // Pobranie bez gestu użytkownika przeglądarki blokują albo o nie pytają —
  // auto-backup przekazuje `allowDownload: false` i prosi o kliknięcie.
  const blob = new Blob([data], { type: "application/json" });
  const wanted = !savedToFile && allowDownload;
  const outcome = wanted ? await saveBackupBlob(blob, name) : null;
  const downloaded = outcome === "saved";
  // APK nie wie na pewno, czy plik wyszedł: zamiast „Kopia pobrana” albo ciszy pyta użytkownika.
  if (outcome === "unsure" && complete && !oversize) {
    toast("Czy kopia się zapisała?", {
      id: "backup-unsure", description: "Telefon tego nie potwierdził. Bez odpowiedzi przypomnę o kopii jeszcze raz.", duration: 20000,
      action: { label: "Tak, zapisana", onClick: markBackup },
    });
  }
  return { filename: name, size: blob.size, savedToFile, downloaded, attachments, cancelled: wanted && !downloaded, oversize, complete, encrypted };
}

/** Opis kopii, której nie wolno liczyć jako udanej; `null`, gdy plik jest pełny i da się wczytać. */
export const unusableBackupNote = (res: { oversize: boolean; complete: boolean }): string | null =>
  res.oversize ? BACKUP_OVERSIZE_NOTE
    : res.complete ? null : "Aplikacja nie wczytała wszystkich danych, więc w pliku może ich brakować. Uruchom ją ponownie i zrób kopię jeszcze raz.";

/** Koniec kopii z przycisku: komunikat i zaliczenie. `true` tylko dla pełnej kopii, którą da się wczytać. */
export function settleBackup(res: Awaited<ReturnType<typeof exportFullBackup>>): boolean {
  if (res.cancelled) return false;
  const bad = unusableBackupNote(res);
  if (bad) { toast.warning("Ta kopia nie wystarczy", { description: bad, duration: 15000 }); return false; }
  markBackup();
  const skipped = describeSkippedAttachments(res.attachments);
  toast.success(res.savedToFile ? "Kopia zapisana 💾" : "Kopia pobrana 💾", { description: skipped ?? res.filename, ...(skipped ? { duration: 12000 } : {}) });
  return true;
}

/**
 * Tekst kopii z wybranego pliku: jawny albo odszyfrowany hasłem (Fala 2.6). Zaszyfrowana kopia jest większa od jawnej
 * o ⅓, więc jej limit rozmiaru jest wyższy; rozpoznajemy ją po początku pliku, zanim wczytamy całość.
 */
async function readBackupText(file: File, password: string | undefined): Promise<string> {
  const encrypted = isEncryptedBackup(await file.slice(0, 200).text());
  const limit = encrypted ? MAX_ENCRYPTED_FILE_SIZE : MAX_IMPORT_FILE_SIZE;
  if (file.size > limit) throw new Error(`Plik jest zbyt duży (max ${Math.floor(limit / (1024 * 1024))} MB)`);
  const text = await file.text();
  if (!encrypted) return text;
  if (!password) throw new Error("Ta kopia jest zaszyfrowana — wpisz hasło albo kod awaryjny i wybierz plik ponownie");
  // Moduł szyfrowania (z `vault`) ładuje się dopiero dla kopii zaszyfrowanej.
  const { decryptBackupText } = await import("./encrypted");
  try { return await decryptBackupText(text, password); } catch (err) {
    throw new Error((err as { code?: string }).code === "decrypt-failed" ? "Złe hasło albo uszkodzony plik" : "Nieprawidłowy plik zaszyfrowanej kopii");
  }
}

/** Wybór i walidacja pliku pełnej kopii — jeszcze bez żadnych zmian w danych. */
export function pickFullBackup(password?: string): Promise<FullBackup> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return reject(new Error("Nie wybrano pliku"));
      try {
        resolve(await parseFullBackup(await readBackupText(file, password)));
      } catch (err) {
        reject(err instanceof Error ? err : new Error("Nieprawidłowy plik kopii"));
      }
    };
    input.click();
  });
}

/**
 * C3 planu mobile: pełny backup jako plik w arkuszu udostępniania (`navigator.share`), bez zapisu na dysku.
 * Te same pytania o pominięte załączniki co przy zapisie. `unsupported`, gdy przeglądarka nie udostępnia plików.
 */
export async function shareFullBackup(confirm?: (report: BackupAttachmentReport) => Promise<boolean>, password?: string): Promise<"shared" | "unusable" | "cancelled" | "unsupported"> {
  const silentBefore = imageStore.silentReads();
  const { backup, attachments } = await buildFullBackupWithReport();
  if (confirm && describeSkippedAttachments(attachments) && !(await confirm(attachments))) return "cancelled";
  const complete = yjsStore.loadedFromDisk() && imageStore.silentReads() === silentBefore;
  const plainName = `notki-kopia-${format(new Date(), "yyyy-MM-dd-HHmm")}.json`;
  const json = JSON.stringify(backup);
  const { data, name } = await sealBackup(json, plainName, password);
  const file = new File([data], name, { type: "application/json" });
  if (typeof navigator.canShare !== "function" || !navigator.canShare({ files: [file] })) return "unsupported";
  try {
    await navigator.share({ title: "Kopia NOTKI", files: [file] });
    return complete && !isBackupOversize(new Blob([json]).size) ? "shared" : "unusable";
  } catch (err) {
    // Anulowanie arkusza to nie błąd.
    if (err instanceof DOMException && err.name === "AbortError") return "cancelled";
    throw err;
  }
}

export async function exportToMarkdown(notes: Note[], propDefs: PropDef[] = []) {
  const lines: string[] = [];
  lines.push(`# NOTKI — eksport`);
  lines.push(`> ${format(new Date(), "d MMMM yyyy, HH:mm", { locale: pl })}`);
  lines.push("");

  // Notatki prywatne nie trafiają do eksportu tekstowego (jawny plik) — jest ich tylko liczba.
  const privateCount = notes.filter((n) => n.locked).length;
  for (const note of notes) {
    if (note.locked) continue;
    if (note.title) lines.push(`## ${note.title}`);
    if (note.labels.length) lines.push(`*Etykiety: ${note.labels.join(", ")}*`);
    if (note.reminder) lines.push(`*Przypomnienie: ${format(new Date(note.reminder), "d MMM yyyy, HH:mm", { locale: pl })}*`);
    const fields = filledPropEntries(propDefs, note.props);
    if (fields.length) lines.push(`*${fields.map(([name, text]) => `${name}: ${text}`).join(" · ")}*`);
    // Linie obrazów z treści (B2.2) to w eksporcie martwe odnośniki do `_zalaczniki/` — bez nich.
    if (note.content) lines.push("", stripImageEmbeds(note.content));
    if (note.checklist?.length) {
      lines.push("");
      note.checklist.forEach((item) => {
        lines.push(`${item.indent ? "  " : ""}- [${item.checked ? "x" : " "}] ${item.text}`);
      });
    }
    const images = await embeddableImages(note.images ?? []);
    if (images.length) {
      lines.push("");
      images.forEach((img, i) => lines.push(`![obraz ${i + 1}](${img})`));
    }
    if (note.attachments?.length) {
      // Pliki zostają w aplikacji — eksport tekstowy tylko o nich informuje.
      lines.push("", `*Załączniki (pliki nie są częścią eksportu): ${note.attachments.map((a) => `${a.name} (${formatFileSize(a.size)})`).join(", ")}*`);
    }
    lines.push("", "---", "");
  }

  if (privateCount) lines.push(`*Pominięto notatki prywatne: ${privateCount}. Są tylko w pełnej kopii, jako szyfrogram.*`, "");
  download(lines.join("\n"), "notki-eksport.md", "text/markdown");
}

export async function exportToHTML(notes: Note[]) {
  const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const dateStr = format(new Date(), "d MMMM yyyy, HH:mm", { locale: pl });

  let html = `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>NOTKI — eksport</title>
<style>
body{font-family:system-ui,sans-serif;max-width:720px;margin:2rem auto;padding:0 1rem;background:#fafafa;color:#1a1a1a}
h1{font-size:1.8rem;margin-bottom:.2rem}
.date{color:#888;font-size:.85rem;margin-bottom:2rem}
.note{background:#fff;border:1px solid #e5e5e5;border-radius:12px;padding:1.2rem;margin-bottom:1rem}
.note h2{margin:0 0 .5rem;font-size:1.1rem}
.labels{font-size:.8rem;color:#888;font-style:italic}
.reminder{font-size:.8rem;color:#b45309;font-style:italic}
.content{margin:.6rem 0;white-space:pre-wrap;line-height:1.6}
.checklist{list-style:none;padding:0}
.checklist li{padding:2px 0}
.checked{text-decoration:line-through;color:#999}
.images{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:.5rem;margin-top:.6rem}
.images img{width:100%;border-radius:8px;display:block}
</style>
</head>
<body>
<h1>${APP_NAME}</h1>
<p class="date">Eksport: ${escape(dateStr)}</p>
`;

  const privateCount = notes.filter((n) => n.locked).length;
  for (const note of notes) {
    if (note.locked) continue;
    html += `<div class="note">`;
    if (note.title) html += `<h2>${escape(note.title)}</h2>`;
    if (note.labels.length) html += `<p class="labels">Etykiety: ${escape(note.labels.join(", "))}</p>`;
    if (note.reminder) html += `<p class="reminder">Przypomnienie: ${escape(format(new Date(note.reminder), "d MMM yyyy, HH:mm", { locale: pl }))}</p>`;
    if (note.content) html += `<div class="content">${escape(stripImageEmbeds(note.content))}</div>`;
    if (note.checklist?.length) {
      html += `<ul class="checklist">`;
      note.checklist.forEach((item) => {
        html += `<li class="${item.checked ? "checked" : ""}">${item.checked ? "☑" : "☐"} ${escape(item.text)}</li>`;
      });
      html += `</ul>`;
    }
    const images = await embeddableImages(note.images ?? []);
    if (images.length) {
      html += `<div class="images">`;
      images.forEach((img) => { html += `<img src="${escape(img).replace(/"/g, "&quot;")}" alt="">`; });
      html += `</div>`;
    }
    if (note.attachments?.length) {
      html += `<p class="labels">Załączniki (pliki nie są częścią eksportu): ${escape(note.attachments.map((a) => `${a.name} (${formatFileSize(a.size)})`).join(", "))}</p>`;
    }
    html += `</div>\n`;
  }

  if (privateCount) html += `<p class="labels">Pominięto notatki prywatne: ${privateCount}.</p>\n`;
  html += `</body></html>`;
  download(html, "notki-eksport.html", "text/html");
}

export function importFromJSON(): Promise<Note[]> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return reject(new Error("Nie wybrano pliku"));
      if (file.size > MAX_IMPORT_FILE_SIZE) {
        return reject(new Error(`Plik jest zbyt duży (max ${MAX_IMPORT_FILE_SIZE / (1024 * 1024)} MB)`));
      }
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        const { noteSchema, looksLikeNoteArray } = await loadSchemas();
        if (!looksLikeNoteArray(data)) throw new Error("Nieprawidłowy format — oczekiwano listy notatek");
        resolve(await withStoredImages(data.map((n) => noteSchema.parse(n))));
      } catch (err) {
        reject(err instanceof Error ? err : new Error("Nieprawidłowy plik"));
      }
    };
    input.click();
  });
}
