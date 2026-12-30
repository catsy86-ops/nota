import { SCHEMA_VERSION } from "@/lib/formatSchema";
import type { Note } from "@/lib/types/note";
import { yjsStore } from "@/lib/yjsStore";
import type { FullBackup } from "@/lib/noteSchema";
import { versionsStore } from "@/lib/versionsStore";
import { logDiag } from "@/lib/diagnostics";
import { bytesToDataUrl, imageStore, isEmbeddableImageDataUrl, isImageRef } from "@/lib/imageStore";
import { recordingRefsIn, siteDocRefsIn } from "@/lib/study/journalRefs";
import { planRefsIn } from "@/lib/plans/planRefs";
import { isVaultRecord, vaultBlobRefsIn } from "@/lib/vaultFiles";
import { STUDY_STORAGE_KEY } from "@/lib/study/keys";
import { extraSchedulesDump, mainShiftData, shiftsReady } from "@/lib/shifts/store";
import { BACKUP_ATTACHMENTS_BUDGET_BYTES, formatFileSize, type Attachment } from "@/lib/attachments";
import { getViewPrefs } from "@/lib/viewPrefs";

declare const __APP_BUILD__: string | undefined;
import { DANE, backupKeyNames } from "@/lib/storage/keys";

/**
 * Granica plików: na zewnątrz obrazy jadą jako data URL-e (plik ma działać
 * samodzielnie, także w starszej wersji aplikacji). Obraz, którego to
 * urządzenie nie ma, zostaje kluczem — referencja nie ginie.
 */
export async function withEmbeddedImages(notes: Note[]): Promise<Note[]> {
  return Promise.all(notes.map(async (n) => (n.images.length ? { ...n, images: await imageStore.resolve(n.images) } : n)));
}

/** Odwrotnie: data URL-e z pliku → `imageStore`, w notatkach zostają klucze. */
export async function withStoredImages(notes: Note[]): Promise<Note[]> {
  return Promise.all(notes.map(async (n) => (n.images.length ? { ...n, images: await imageStore.ingest(n.images) } : n)));
}

/** Do Markdown/HTML/PDF: tylko obrazy, które da się osadzić. */
export async function embeddableImages(images: string[]): Promise<string[]> {
  return (await imageStore.resolve(images)).filter(isEmbeddableImageDataUrl);
}

/** Załączniki, których bajtów nie ma w pliku backupu — do ostrzeżenia dla użytkownika. */
export interface BackupAttachmentReport {
  /** Pominięte, bo przekroczyłyby budżet rozmiaru backupu. */
  tooLarge: Attachment[];
  /** Manifest jest, ale bajtów nie ma na tym urządzeniu (np. plik dodany na innym). */
  missing: Attachment[];
  /** Zdjęcia dziennika z budowy, które nie weszły do backupu (budżet albo brak bajtów). */
  journalPhotos: number;
  /** Pliki budów (plany, PDF), które nie weszły do backupu — osobno od zdjęć. */
  siteDocs: number;
  /** Nagrania głosowe z wpisów, które nie weszły do backupu — osobno od zdjęć (U8). */
  recordings: number;
  /** Obrazy analiz planów, które nie weszły do backupu (budżet albo brak bajtów). */
  plans: number;
  /** Obrazy analiz planów pominięte z wyboru (Ustawienia → Kopia, `backupPlanImages`) — bez ostrzeżenia przed zapisem. */
  plansExcluded?: number;
  /** P2.4: obrazy podpisów klientów pominięte z wyboru (Ustawienia → Kopia, `backupSignatures`) — bez ostrzeżenia przed zapisem. */
  signaturesExcluded?: number;
  /** Podpisy klientów, które nie weszły (budżet albo brak bajtów) — osobno od zdjęć (D7 audytu 2026-12-23). */
  signaturesSkipped?: number;
  /** Faktury, których ta wersja nie umie przeczytać, więc nie ma ich w kopii (D14 audytu 2026-12-23). */
  invoices?: number;
  /** Zdjęcia dowodów długów, które nie weszły (budżet albo brak bajtów). */
  proofs?: number;
  /** Zdjęcia dowodów pominięte, bo kwoty długów są ukryte (L4.3) — bez ostrzeżenia przed zapisem. */
  proofsExcluded?: number;
  /** Zdjęcia notatek, których bajtów nie ma na tym urządzeniu: w pliku zostaje sam odnośnik. */
  noteImages?: number;
  /** K6.2: zaszyfrowane pliki notatek prywatnych, które nie weszły (budżet albo brak bajtów). */
  vaultFiles?: number;
}

/** Zdanie do toastu o pominiętych załącznikach; `null`, gdy wszystko weszło. */
export function describeSkippedAttachments(r?: BackupAttachmentReport): string | null {
  if (!r) return null;
  const n = r.tooLarge.length + r.missing.length;
  const photos = r.journalPhotos;
  const docs = r.siteDocs;
  if (!n && !photos && !docs && !r.recordings && !r.plans && !r.proofs && !r.vaultFiles && !r.signaturesSkipped && !r.invoices && !r.noteImages) return null;
  const photosPart = photos ? `Pominięte zdjęcia z budowy: ${photos} — zostaną tylko na tym urządzeniu.` : null;
  const docsPart = docs ? `Pominięte pliki budów (plany, PDF): ${docs} — zostaną tylko na tym urządzeniu.` : null;
  const recPart = r.recordings ? `Pominięte nagrania głosowe: ${r.recordings} — zostaną tylko na tym urządzeniu.` : null;
  const sigPart = r.signaturesSkipped ? `Pominięte podpisy klientów: ${r.signaturesSkipped} — zostaną tylko na tym urządzeniu.` : null;
  const invoicesPart = r.invoices ? `Pominięte nieczytelne faktury: ${r.invoices} — zaktualizuj aplikację i zrób kopię jeszcze raz.` : null;
  const plansPart = r.plans ? `Pominięte obrazy analiz planów: ${r.plans} — zostaną tylko na tym urządzeniu.` : null;
  const proofsPart = r.proofs ? `Pominięte zdjęcia dowodów długów: ${r.proofs} — zostaną tylko na tym urządzeniu.` : null;
  const vaultPart = r.vaultFiles ? `Pominięte zaszyfrowane pliki notatek prywatnych: ${r.vaultFiles} — zostaną tylko na tym urządzeniu.` : null;
  const notePart = r.noteImages ? `Zdjęcia notatek, których nie ma na tym urządzeniu: ${r.noteImages}. Zrób kopię też tam, gdzie je widać.` : null;
  const extra = [invoicesPart, notePart, photosPart, sigPart, docsPart, recPart, plansPart, proofsPart, vaultPart].filter(Boolean).join(" ") || null;
  if (!n) return extra;
  const parts: string[] = [];
  if (r.tooLarge.length) parts.push(`${r.tooLarge.length} za duże na kopię (limit ${formatFileSize(BACKUP_ATTACHMENTS_BUDGET_BYTES)} na wszystkie pliki)`);
  if (r.missing.length) parts.push(`${r.missing.length} nieobecne na tym urządzeniu`);
  const main = `Pominięte załączniki: ${parts.join(", ")}. Zostaną w notatkach jako wpisy bez zawartości.`;
  return extra ? `${main} ${extra}` : main;
}

/**
 * Kopia nie niesie kosza wpisów z budowy, więc nie niesie też jego zdjęć — zajęłyby budżet, a po wczytaniu nic by ich nie
 * wskazywało. Zdjęcie wspólne z wpisem w dzienniku zostaje.
 */
const withoutJournalTrash = (doc: typeof yjsStore.doc): Parameters<typeof recordingRefsIn>[0] => ({
  getMap: (name) => (name === "studyJournalTrash" ? new Map<string, unknown>() : doc.getMap<unknown>(name)),
});

/** Bajty załączników do backupu v3 w ramach budżetu; najpierw mniejsze, żeby weszło ich jak najwięcej. */
async function collectAttachmentBlobs(budget: number, planImages: boolean, signatures = true): Promise<{ blobs: Record<string, string>; report: BackupAttachmentReport }> {
  const report: BackupAttachmentReport = { tooLarge: [], missing: [], journalPhotos: 0, siteDocs: 0, recordings: 0, plans: 0 };
  const blobs: Record<string, string> = {};
  let used = 0;
  const all = [...yjsStore.referencedAttachments().values()].sort((a, b) => a.size - b.size);
  for (const a of all) {
    if (used + a.size > budget) { report.tooLarge.push(a); continue; }
    const dataUrl = await imageStore.getDataUrl(a.hash);
    if (!dataUrl) { report.missing.push(a); continue; }
    blobs[a.hash] = dataUrl;
    used += a.size;
  }
  // Zdjęcia dziennika z budowy: te same bajty co w `imageStore`, razem z załącznikami w budżecie.
  const docs = siteDocRefsIn(yjsStore.doc);
  const recordings = recordingRefsIn(yjsStore.doc);
  const { journalImageOrderIn, signatureRefsIn } = await import("@/lib/study/journalRefs");
  const sigs = signatureRefsIn(withoutJournalTrash(yjsStore.doc));
  // Każdy pominięty bajt liczony w swojej kategorii: podpis, plik budowy, nagranie albo zdjęcie dziennika.
  const skip = (hash: string) => {
    if (sigs.has(hash)) report.signaturesSkipped = (report.signaturesSkipped ?? 0) + 1;
    else if (docs.has(hash)) report.siteDocs++;
    else if (recordings.has(hash)) report.recordings++;
    else report.journalPhotos++;
  };
  const { journalImageRefs } = await import("@/lib/study/images");
  const journalRefs = journalImageRefs(withoutJournalTrash(yjsStore.doc));
  // P2.4: plik kopii nie jest szyfrowany — podpisy klientów (dane osobowe) można z niego wyłączyć; klucz na karcie zostaje.
  if (!signatures) {
    for (const h of sigs) journalRefs.delete(h);
    if (sigs.size) report.signaturesExcluded = sigs.size;
  }
  // Najpierw podpisy (małe i nie do odtworzenia), potem dokumenty i nagrania, na końcu zdjęcia. P0.2: przy braku miejsca
  // wypadają najpierw zdjęcia z budów w archiwum i najstarsze, nie z bieżącej budowy.
  const ordered = [...sigs, ...docs, ...recordings, ...journalImageOrderIn(yjsStore.doc)].filter((h) => journalRefs.has(h));
  for (const hash of new Set([...ordered, ...journalRefs])) {
    if (blobs[hash]) continue;
    const rec = await imageStore.get(hash);
    // Wcześniej pomijane po cichu — użytkownik myślał, że zdjęcia z budowy są w kopii. Rozmiar przed kodowaniem: po
    // zapełnieniu limitu telefon nie koduje na darmo setek zdjęć, które i tak nie wejdą.
    if (!rec || used + rec.bytes.byteLength > budget) { skip(hash); continue; }
    blobs[hash] = bytesToDataUrl(rec.bytes, rec.type);
    used += rec.bytes.byteLength;
  }
  // K6.2: zaszyfrowane pliki notatek prywatnych (bloby `NV1`, bez klucza nieczytelne), po zdjęciach dziennika, w tym
  // samym budżecie. Lista z jawnego, niezaufanego `vaultBlobs` — dlatego tylko rekordy skarbca (typ i nagłówek) i rozmiar
  // przed kodowaniem (przegląd K6.2, L-3): podrzucony klucz nie wciągnie do kopii dowodu długu ani obrazu planu.
  for (const hash of vaultBlobRefsIn(yjsStore.doc)) {
    if (blobs[hash]) continue;
    const rec = await imageStore.get(hash);
    if (!rec) { report.vaultFiles = (report.vaultFiles ?? 0) + 1; continue; }
    if (!isVaultRecord(rec)) continue; // cudzy klucz w jawnej liście — nie plik skarbca, bez wpisu w raporcie
    if (used + rec.bytes.byteLength > budget) { report.vaultFiles = (report.vaultFiles ?? 0) + 1; continue; }
    blobs[hash] = bytesToDataUrl(rec.bytes, rec.type);
    used += rec.bytes.byteLength;
  }
  // Obrazy analiz planów (D7): najpierw kopie robocze i małe oryginały (te same, co jadą do innych
  // urządzeń), potem duże oryginały — przy braku budżetu zostaje przynajmniej obraz do oglądania.
  // Bez obrazów planów (wybór w Ustawieniach): plik JSON nie jest szyfrowany, a plany bywają cudzymi
  // projektami — analizy (trasy, skala, zestawienie) zostają, obrazy tylko na urządzeniu.
  // Zdjęcia dowodów długów (L4.3): tylko dowody istniejących wpisów i tylko przy widocznych kwotach — kopia JSON nie
  // jest szyfrowana, a przelew czy umowa pokazują kwoty, które użytkownik schował.
  const { debtProofsDump } = await import("@/lib/debts/store");
  const { getHideAmounts } = await import("@/lib/debts/hideAmounts");
  const proofRefs = [...new Set(Object.values(debtProofsDump()).map((p) => p.ref))];
  if (getHideAmounts()) report.proofsExcluded = proofRefs.length;
  else for (const hash of proofRefs) {
    if (blobs[hash]) continue;
    const dataUrl = await imageStore.getDataUrl(hash);
    if (!dataUrl) { report.proofs = (report.proofs ?? 0) + 1; continue; }
    const approx = Math.ceil(dataUrl.length * 0.75);
    if (used + approx > budget) { report.proofs = (report.proofs ?? 0) + 1; continue; }
    blobs[hash] = dataUrl;
    used += approx;
  }
  const syncablePlans = planRefsIn(yjsStore.doc, true);
  const planOrder = [...syncablePlans, ...[...planRefsIn(yjsStore.doc)].filter((h) => !syncablePlans.has(h))];
  if (!planImages) {
    report.plansExcluded = planOrder.filter((h) => !blobs[h]).length;
    return { blobs, report };
  }
  for (const hash of planOrder) {
    if (blobs[hash]) continue;
    const dataUrl = await imageStore.getDataUrl(hash);
    if (!dataUrl) { report.plans++; continue; }
    const approx = Math.ceil(dataUrl.length * 0.75);
    if (used + approx > budget) { report.plans++; continue; }
    blobs[hash] = dataUrl;
    used += approx;
  }
  return { blobs, report };
}

/** Zawartość pełnej kopii v3 (bez zapisu do pliku) + raport o pominiętych załącznikach. */
export async function buildFullBackupWithReport(opts: { attachmentBudget?: number; planImages?: boolean; signatures?: boolean } = {}): Promise<{ backup: FullBackup; attachments: BackupAttachmentReport }> {
  await yjsStore.ready();
  await versionsStore.load();
  await shiftsReady();
  // Dane działu Praca ładowane dopiero tu — nie wchodzą do paczki startowej.
  const [{ studyReady, yStudy }, { stateFromDump }, { supplementDump: supplementsDump }, { dietDump }, { trainingDump }, { debtsDump, debtPlansDump, debtProofsDump }, { entryCheckDump }] = await Promise.all([import("@/lib/study/data"), import("@/lib/study/yStudy"), import("@/lib/supplements/store"), import("@/lib/diet/store"), import("@/lib/training/store"), import("@/lib/debts/store"), import("@/lib/study/entryCheckStore")]);
  await studyReady();
  const { weightDump, measuresDump } = await import("@/lib/weight/store");
  const { kitsDump } = await import("@/lib/study/kitsStore");
  const { pointsDump } = await import("@/lib/study/pointsStore");
  const { siteMeasureDump } = await import("@/lib/study/measureStore");
  const { billingDump } = await import("@/lib/study/billingStore");
  const { jobsDump } = await import("@/lib/study/jobsStore");
  const { invoicesDump, unreadableInvoices } = await import("@/lib/ksef/invoicesStore");
  const { clientsDump } = await import("@/lib/clients/store");
  const { pricingDump } = await import("@/lib/study/pricingStore");
  const { vanDump } = await import("@/lib/study/vanStore");
  const { plansDump } = await import("@/lib/plans/plansStore");
  // Przegląd K7: najpierw oczekujące zapisy notatek prywatnych (N-2), potem nagłówek skarbca, łańcuch i notatki
  // odczytane razem, bez `await` pomiędzy (L-3) — zmiana hasła w trakcie budowy nie da kopii z nagłówkiem nie do pary.
  const { privateNotes } = await import("@/lib/privateNotes");
  await privateNotes.flush().catch((err: unknown) => {
    // Przegląd poprawek K7, N-2: kopia powstaje mimo to, ale bez ostatnich edycji notatek prywatnych — ślad w dzienniku.
    logDiag("warn", "backup", `zapis notatek prywatnych przed kopią nie powiódł się: ${err instanceof Error ? err.name : "error"}`);
  });
  const vaultMeta = yjsStore.getVaultMeta();
  const retiredRaw = yjsStore.getRetiredEntries();
  const notesSnapshot = yjsStore.projectNotes();
  const { blobs, report } = await collectAttachmentBlobs(opts.attachmentBudget ?? BACKUP_ATTACHMENTS_BUDGET_BYTES, opts.planImages ?? getViewPrefs().backupPlanImages, opts.signatures ?? getViewPrefs().backupSignatures);
  const lostInvoices = unreadableInvoices();
  if (lostInvoices) report.invoices = lostInvoices;
  const study = yStudy.dump();
  const notesOut = await withEmbeddedImages(notesSnapshot);
  const lostImages = new Set(notesOut.flatMap((n) => n.images.filter(isImageRef))).size;
  if (lostImages) report.noteImages = lostImages;
  const vaultRetired = await privateNotes.backupRetired(vaultMeta, retiredRaw);
  const propDefs = yjsStore.projectPropDefs();
  const backup: FullBackup = {
    version: 3,
    // D5.1: wersja formatu dokumentu obok wersji koperty — kopia z nowszego formatu nie wczyta się w starszej aplikacji.
    schema: SCHEMA_VERSION,
    // Z-18.2: kto zrobił kopię; listę `sections` dopisujemy niżej, gdy kopia jest już złożona.
    ...(typeof __APP_BUILD__ === "string" ? { appVersion: __APP_BUILD__.slice(0, 64) } : {}),
    exportedAt: Date.now(),
    // Notatki prywatne są w projekcji puste i niosą tylko szyfrogram (`vault`).
    notes: notesOut,
    // Sól i klucz danych opakowany hasłem — bez hasła (albo kodu awaryjnego) nic z tego nie odczyta treści.
    ...(vaultMeta ? { vault: vaultMeta } : {}),
    // K3: wycofane klucze opakowane bieżącym kluczem danych — bez hasła tak samo nieczytelne jak nagłówek.
    ...(vaultRetired ? { vaultRetired } : {}),
    labels: yjsStore.projectLabels(),
    folders: yjsStore.projectFolders(),
    // Bez definicji nie ma sekcji — kopia bez właściwości wygląda jak dawniej.
    ...(propDefs.length ? { propDefs } : {}),
    versions: versionsStore.all(),
    // Nauka także w dawnym kształcie, wśród ustawień — starsze wersje aplikacji ją odczytają.
    settings: { ...readKeys(SETTINGS_KEYS), [STUDY_STORAGE_KEY]: JSON.stringify(stateFromDump(study)) },
    achievements: readKeys([ACHIEVEMENTS_KEY])[ACHIEVEMENTS_KEY],
    // Ten sam JSON co dawny zapis w localStorage — starsze wersje aplikacji go odczytają.
    // Grafik główny w `shifts` (jak dawniej, starsze wersje go odczytają); pozostałe grafiki osobno.
    shifts: JSON.stringify(mainShiftData()),
    ...(extraSchedulesDump().length ? { shiftSchedules: JSON.stringify(extraSchedulesDump()) } : {}),
    study: JSON.stringify(study),
    // Odżywki i odhaczenia w osobnej sekcji; scalane przy przywracaniu, bez kasowania (stara kopia bez niej działa dalej).
    supplements: JSON.stringify(supplementsDump()),
    diet: JSON.stringify(dietDump()),
    // Masa ciała (C-2): jeden wpis na dzień, scalana przy przywracaniu.
    weight: JSON.stringify(weightDump()),
    measures: JSON.stringify(measuresDump()),
    training: JSON.stringify(trainingDump()),
    // Długi: pożyczki są w dokumencie Yjs, więc bez tej sekcji kopia by je gubiła.
    debts: JSON.stringify(debtsDump()),
    debtPlans: JSON.stringify(debtPlansDump()),
    debtProofs: JSON.stringify(debtProofsDump()),
    // Lista przed wejściem na budowę (punkty i odhaczenia dni) — osobna mapa, scalana przy przywracaniu.
    entryCheck: JSON.stringify(entryCheckDump()),
    // Zestawy materiału (H1.2) — osobna mapa, scalana przy przywracaniu bez nadpisywania.
    kits: JSON.stringify(kitsDump()),
    // Zapisane widoki (nowy plan 6.1) są w dokumencie Yjs — bez tej sekcji kopia by je gubiła.
    views: JSON.stringify((await import("@/lib/savedViews")).viewsDump()),
    // Kanwy (Faza 8) są w dokumencie Yjs — bez tej sekcji kopia by je gubiła.
    canvases: JSON.stringify((await import("@/lib/canvas/store")).canvasesDump()),
    // Punkty w pomieszczeniach budów (H2.1) — osobna mapa, scalana bez nadpisywania.
    points: JSON.stringify(pointsDump()),
    // Pomiary instalacji elektrycznej budów — osobna mapa, scalana bez nadpisywania.
    siteMeasure: JSON.stringify(siteMeasureDump()),
    // Sposób rozliczenia budów (H3.1) — osobna mapa, scalana bez nadpisywania.
    billing: JSON.stringify(billingDump()),
    // Zlecenia własne — fuchy (H3.4): status, wycena; osobna mapa, scalana bez nadpisywania.
    jobs: JSON.stringify(jobsDump()),
    invoices: JSON.stringify(invoicesDump()),
    // Kartoteka klientów (Etap 1 planu wycen): klienci i powiązania z budowami, scalane bez nadpisywania.
    clients: JSON.stringify(clientsDump()),
    // Cenniki (4.1): robocizna i ceny kształtek są w dokumencie Yjs, scalane przy przywracaniu bez nadpisywania.
    pricing: JSON.stringify(pricingDump()),
    // Materiał w aucie (H1.3): pozycje i zdarzenia (inwentaryzacje, przyjęcia), scalane bez nadpisywania.
    van: JSON.stringify(vanDump()),
    // Analizy planów (mapa `plans`) — scalane bez nadpisywania.
    plans: JSON.stringify(plansDump()),
    ...(Object.keys(blobs).length ? { attachmentBlobs: blobs } : {}),
    // Same liczby (bez treści) — okno przywracania mówi, czego w pliku nie ma; zera = nic nie pominięto.
    skipped: { tooLarge: report.tooLarge.length, missing: report.missing.length, journalPhotos: report.journalPhotos, siteDocs: report.siteDocs, recordings: report.recordings, plans: report.plans + (report.plansExcluded ?? 0), ...(report.vaultFiles ? { vaultFiles: report.vaultFiles } : {}), ...(report.signaturesSkipped ? { signatures: report.signaturesSkipped } : {}), ...(report.invoices ? { invoices: report.invoices } : {}) },
  };
  // Z-18.2: spis sekcji w samej kopii — starsza wersja aplikacji wymieni te, których nie zna (bez zmiany koperty 3).
  backup.sections = Object.keys(backup).filter((k) => k !== "sections");
  return { backup, attachments: report };
}

export async function buildFullBackup(): Promise<FullBackup> {
  return (await buildFullBackupWithReport()).backup;
}

/** Największa wartość jednego ustawienia przy przywracaniu kopii (znaki). */
export const SETTING_VALUE_MAX = 2_500_000;

/**
 * Ustawienia wchodzące do pełnej kopii — z rejestru kluczy (`backup: true` w `src/lib/storage/keys.ts`, D6.5).
 * Świadomie **bez** `kaczy.sync.v1` (kod parowania to sekret, a na nowym urządzeniu paruje się od nowa) i bez
 * znaczników „kiedy ostatnio przypominano”.
 */
export const SETTINGS_KEYS: string[] = backupKeyNames();
export const ACHIEVEMENTS_KEY = DANE.achievements;

function readKeys(keys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of keys) {
    try { const v = localStorage.getItem(k); if (v !== null) out[k] = v; } catch { /* ignore */ }
  }
  return out;
}
