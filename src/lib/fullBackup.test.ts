import { describe, it, expect, beforeEach, vi } from "vitest";
import { describeBackupSkipped } from "./backupSkipped";
import { RestoreCheckError } from "@/lib/backup/merge";
import { readRestoreMarker, clearRestoreMarker } from "@/lib/restoreMarker";
import { MERGE_SECTIONS } from "@/lib/backup/sections";
import { buildFullBackup, buildFullBackupWithReport, describeSkippedAttachments, SETTINGS_KEYS, SETTING_VALUE_MAX, ACHIEVEMENTS_KEY } from "@/lib/backup/build";
import { isBackupOversize, parseFullBackup, MAX_BACKUP_VERSION } from "@/lib/backup/parse";
import { restoreFullBackup } from "@/lib/backup/merge";
import { describePrivatePlan, privatePlan } from "@/lib/backup/privatePlan";
import { sweepPrivateTraces } from "@/lib/private/traces";
import { setDayShift, shiftStore } from "./shifts/store";
import { yjsStore } from "./yjsStore";
import { versionsStore } from "./versionsStore";
import { clearAllStorage } from "./notesStore";
import { imageStore } from "./imageStore";
import { yStudy } from "./study/data";
import { addSupplement, removeSupplement, setSupplementTaken, supplementDump } from "./supplements/store";
import { addMeal, dietDump, removeMeal, setDietGoals } from "./diet/store";
import { addDebt, debtsDump, removeDebt } from "./debts/store";
import { addClient, clientsDump, linkSiteToClient, removeClient } from "./clients/store";
import { getPricing, getPrices, setFittingPrice, setPricing } from "./study/pricingStore";
import { entryCheckDump, saveEntryCheckItems, resetEntryCheckItems, toggleEntryCheck } from "./study/entryCheckStore";
import { getKits, removeKit, saveKit } from "./study/kitsStore";
import { addRoom, getSitePoints, removeRoom } from "./study/pointsStore";
import { getSiteBilling, setLump, setPointRate } from "./study/billingStore";
import { getJobs, removeJob, saveQuoteItem, setJobMeta } from "./study/jobsStore";
import { addVanEvent, getVan, removeVanItem, saveVanItem } from "./study/vanStore";
import { addTrainingEntry, addPlanDay, removeTrainingEntry, trainingDump } from "./training/store";
import { cleanDump } from "./study/yStudy";
import type { Note } from "@/lib/types/note";

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: "n1", title: "T", content: "C", color: "default", pinned: false, archived: false, trashed: false,
    trashedAt: null, labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null,
    order: 0, createdAt: 0, updatedAt: 0, ...overrides,
  };
}

const ALL = { versions: true, settings: true, achievements: true, shifts: true, study: true };

beforeEach(async () => {
  localStorage.clear();
  await clearAllStorage();
  await yjsStore.resetForTests();
  versionsStore.replaceAll([]);
});

describe("pełny backup v2", () => {
  it("niesie i przywraca Grafik zmian", async () => {
    setDayShift("2026-10-01", "d");
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    expect(JSON.parse(backup.shifts!).days).toEqual({ "2026-10-01": { type: "d" } });

    setDayShift("2026-10-01", "n");
    await restoreFullBackup(backup, { ...ALL, shifts: false });
    expect(shiftStore.get().days["2026-10-01"].type).toBe("n");
    await restoreFullBackup(backup, ALL);
    expect(shiftStore.get().days["2026-10-01"].type).toBe("d");
  });

  it("kopia większa niż limit wczytywania jest oznaczona jako za duża (W13)", () => {
    expect(isBackupOversize(200 * 1024 * 1024)).toBe(false);
    expect(isBackupOversize(200 * 1024 * 1024 + 1)).toBe(true);
  });

  it("Z-18.1: uszkodzone sekcje wykryte przed zapisem — dokument nietknięty; „bez nich” przywraca resztę", async () => {
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    expect((await restoreFullBackup(backup, ALL)).failed).toEqual([]);
    yjsStore.upsertNote(makeNote({ id: "teraz", title: "Bieżąca" }));
    const broken = { ...backup, diet: "{to nie jest json", kits: "[", points: "nie json", shifts: "{" } as typeof backup;
    const err = await restoreFullBackup(broken, ALL).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RestoreCheckError);
    expect((err as RestoreCheckError).sections.sort()).toEqual(["Dieta", "Grafik", "Punkty na budowach", "Zestawy"]);
    // Nic nie zapisano: bieżąca notatka jest, znacznika nie ma.
    expect(yjsStore.projectNotes().map((n) => n.id)).toContain("teraz");
    expect(readRestoreMarker()).toBeNull();

    const res = await restoreFullBackup(broken, { ...ALL, skip: (err as RestoreCheckError).sections });
    expect(res.failed).toEqual([]);
    expect(yjsStore.projectNotes().map((n) => n.id)).not.toContain("teraz");
    expect(readRestoreMarker()).toBeNull();
  });

  it("Z-18.1: przerwanie po zapisie notatek zostawia znacznik; notatki prywatne mają skarbiec z kopii", async () => {
    const { createVault } = await import("./vault");
    const { meta } = await createVault("haslo-kopii-1234", { iterations: 1000, withRecovery: false });
    yjsStore.setVaultMeta(meta);
    const backup = await parseFullBackup(JSON.stringify({ ...(await buildFullBackup()), versions: [] }));
    const { meta: other } = await createVault("inne-haslo-5678", { iterations: 1000, withRecovery: false });
    yjsStore.setVaultMeta(other);

    const flush = vi.spyOn(versionsStore, "flush").mockRejectedValueOnce(new Error("karta zamknięta"));
    await expect(restoreFullBackup(backup, ALL)).rejects.toThrow("karta zamknięta");
    flush.mockRestore();
    expect(readRestoreMarker()).toMatchObject({ exportedAt: backup.exportedAt });
    expect(yjsStore.getVaultMeta()).toEqual(meta);

    // Ponowne przywrócenie tej samej kopii zdejmuje znacznik.
    await restoreFullBackup(backup, ALL);
    expect(readRestoreMarker()).toBeNull();
    clearRestoreMarker();
  });

  it("kopia niesie kilometrówkę, cennik, nazwę firmy i autora, ale nie numer konta (W14)", async () => {
    localStorage.setItem("kaczy.study.mileage.v1", JSON.stringify({ rate: 0.89, entries: [] }));
    localStorage.setItem("kaczy.study.companyName.v1", JSON.stringify("Hydro-Serwis"));
    localStorage.setItem("kaczy.study.bankAccount.v1", JSON.stringify("PL61109010140000071219812874"));
    const text = JSON.stringify(await buildFullBackup());
    expect(text).toContain("kaczy.study.mileage.v1");
    expect(text).toContain("Hydro-Serwis");
    expect(text).not.toContain("PL61109010140000071219812874");
    const backup = await parseFullBackup(text);
    localStorage.clear();
    await restoreFullBackup(backup, ALL);
    expect(localStorage.getItem("kaczy.study.companyName.v1")).toContain("Hydro-Serwis");
    expect(localStorage.getItem("kaczy.study.bankAccount.v1")).toBeNull();
  });

  it("L2.3: dane do przelewu Długów poza kopią; obcy klucz w ustawieniach kopii nie trafia do localStorage", async () => {
    localStorage.setItem("kaczy.debts.payment.v1", JSON.stringify({ account: "PL61109010140000071219812874", blik: "600123456" }));
    const text = JSON.stringify(await buildFullBackup());
    expect(text).not.toContain("PL61109010140000071219812874");
    expect(text).not.toContain("600123456");
    const backup = await parseFullBackup(text);
    (backup as unknown as { settings: Record<string, string> }).settings["kaczy.debts.payment.v1"] = JSON.stringify({ account: "PL27114020040000300201355387" });
    localStorage.clear();
    await restoreFullBackup(backup, ALL);
    expect(localStorage.getItem("kaczy.debts.payment.v1")).toBeNull();
  });

  it("ustawienie ponad limit albo nie-tekst jest pomijane przy przywracaniu (S15)", async () => {
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    localStorage.setItem("kaczy.viewPrefs.v1", "stare");
    const evil = { ...backup, settings: { ...backup.settings, "kaczy.viewPrefs.v1": "x".repeat(SETTING_VALUE_MAX + 1) } } as typeof backup;
    await restoreFullBackup(evil, ALL);
    expect(localStorage.getItem("kaczy.viewPrefs.v1")).toBe("stare");
  });

  it("odznaki ponad limit nie wchodzą, a raport to mówi (P7 audytu 2)", async () => {
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    localStorage.setItem(ACHIEVEMENTS_KEY, "stare");
    const evil = { ...backup, achievements: "x".repeat(SETTING_VALUE_MAX + 1) };
    const { failed } = await restoreFullBackup(evil, ALL);
    expect(failed).toContain("Odznaki i passa");
    expect(localStorage.getItem(ACHIEVEMENTS_KEY)).toBe("stare");
  });

  it("nieudany zapis ustawień do localStorage trafia do raportu raz, nie tylko do dziennika (P7)", async () => {
    localStorage.setItem("kaczy.viewPrefs.v1", "{}");
    localStorage.setItem("kaczy:review.day", "5");
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("pełno", "QuotaExceededError"); });
    try {
      const { failed } = await restoreFullBackup(backup, ALL);
      expect(failed.filter((s) => s === "Ustawienia")).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });

  it("carries versions, settings and achievements — but never the pairing code", async () => {
    yjsStore.upsertNote(makeNote());
    versionsStore.add("n1", "stara wersja", "…");
    localStorage.setItem("kaczy.viewPrefs.v1", JSON.stringify({ layout: "list" }));
    localStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify({ streak: 7 }));
    localStorage.setItem("kaczy.sync.v1", JSON.stringify({ code: "TAJNYKOD" }));

    const text = JSON.stringify(await buildFullBackup());
    expect(text).not.toContain("TAJNYKOD");
    const backup = await parseFullBackup(text);
    expect(backup.version).toBe(3);
    expect(backup.versions?.map((v) => v.title)).toEqual(["stara wersja"]);
    expect(backup.settings?.["kaczy.viewPrefs.v1"]).toContain("list");
    expect(backup.achievements).toContain("7");
  });

  it("restores only the chosen sections", async () => {
    versionsStore.add("n1", "z pliku", "");
    localStorage.setItem("kaczy-theme", "dark");
    localStorage.setItem(ACHIEVEMENTS_KEY, "odznaki-z-pliku");
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));

    versionsStore.replaceAll([]);
    localStorage.setItem("kaczy-theme", "light");
    localStorage.setItem(ACHIEVEMENTS_KEY, "lokalne");
    await restoreFullBackup(backup, { versions: true, settings: true, achievements: false, shifts: false, study: false });

    expect(versionsStore.get("n1").map((v) => v.title)).toEqual(["z pliku"]);
    expect(localStorage.getItem("kaczy-theme")).toBe("dark");
    expect(localStorage.getItem(ACHIEVEMENTS_KEY)).toBe("lokalne");
  });

  it("reads a v1 file and leaves missing sections untouched", async () => {
    versionsStore.add("x", "lokalna", "");
    localStorage.setItem("kaczy-theme", "light");
    const v1 = { version: 1, exportedAt: 1, notes: [makeNote({ id: "old" })], labels: [], folders: [] };
    const backup = await parseFullBackup(JSON.stringify(v1));
    await restoreFullBackup(backup, ALL);
    expect(yjsStore.projectNotes().map((n) => n.id)).toEqual(["old"]);
    expect(versionsStore.get("x")).toHaveLength(1);
    expect(localStorage.getItem("kaczy-theme")).toBe("light");
  });

  it("ignores unknown setting keys smuggled into the file", async () => {
    const backup = await parseFullBackup(JSON.stringify({
      version: 2, exportedAt: 1, notes: [], labels: [], folders: [],
      settings: { "kaczy.sync.v1": "podmieniony", [SETTINGS_KEYS[0]]: "{}" },
    }));
    await restoreFullBackup(backup, ALL);
    expect(localStorage.getItem("kaczy.sync.v1")).toBeNull();
    expect(localStorage.getItem(SETTINGS_KEYS[0])).toBe("{}");
  });

  it("drops a corrupted optional section instead of rejecting the file", async () => {
    const backup = await parseFullBackup(JSON.stringify({ version: 2, exportedAt: 1, notes: [], labels: [], folders: [], versions: "zepsute" }));
    expect(backup.versions).toBeUndefined();
  });

  it("rejestr sekcji scalanych pokrywa wszystko, co buduje pełna kopia (bez duplikatów)", async () => {
    const backup = await buildFullBackup();
    const keys = MERGE_SECTIONS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(typeof backup[k], `sekcja ${k} powinna być w kopii`).toBe("string");
  });

  it("odrzuca kopię z nowszej wersji formatu zamiast po cichu obniżyć ją do v1", async () => {
    const text = JSON.stringify({ version: MAX_BACKUP_VERSION + 1, exportedAt: 1, notes: [], labels: [], folders: [] });
    await expect(parseFullBackup(text)).rejects.toThrow(/nowszej wersji/);
    await expect(parseFullBackup(JSON.stringify({ version: MAX_BACKUP_VERSION, exportedAt: 1, notes: [], labels: [], folders: [] }))).resolves.toBeDefined();
  });
});

describe("D2: notatka dziś prywatna nie wraca z kopii jawnie", () => {
  const TOKEN = "v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBB";
  const vaultWith = async (pw: string) => (await (await import("./vault")).createVault(pw, { iterations: 1000, withRecovery: false })).meta;
  const plainBackup = async (extra: object = {}) => {
    yjsStore.upsertNote(makeNote({ id: "tajna", title: "PIN", content: "1234" }));
    yjsStore.upsertNote(makeNote({ id: "zwykla", title: "Zakupy" }));
    const versions = ["tajna", "zwykla"].map((noteId) => ({ id: `w-${noteId}`, noteId, title: noteId, content: "1234", timestamp: 1 }));
    return parseFullBackup(JSON.stringify({ ...(await buildFullBackup()), versions, ...extra }));
  };
  const byId = () => new Map(yjsStore.projectNotes().map((n) => [n.id, n]));

  it("zostaje obecny szyfrogram, bez jawnej treści i bez historii wersji; reszta wraca", async () => {
    const backup = await plainBackup();
    const meta = await vaultWith("haslo-teraz-1234");
    yjsStore.setVaultMeta(meta);
    yjsStore.lockNote("tajna", TOKEN);
    yjsStore.upsertNote(makeNote({ id: "zwykla", title: "Zmieniona" }));
    expect(describePrivatePlan(privatePlan(backup))).toEqual(["1 notatka jest dziś prywatna, a w kopii zwykła. Zostanie w skarbcu w obecnej wersji."]);
    const res = await restoreFullBackup(backup, ALL);
    expect(res.withheld).toBe(1);
    expect(byId().get("tajna")).toMatchObject({ locked: true, vault: TOKEN, title: "", content: "" });
    expect(byId().get("zwykla")!.title).toBe("Zakupy");
    expect(versionsStore.all().map((v) => v.noteId)).toEqual(["zwykla"]);
    expect(yjsStore.getVaultMeta()).toEqual(meta);
  });

  it("skarbiec z innym hasłem w kopii: zostaje obecny ze wszystkimi notatkami prywatnymi", async () => {
    yjsStore.upsertNote(makeNote({ id: "z-kopii", title: "", content: "", locked: true, vault: TOKEN }));
    const backup = await plainBackup({ vault: await vaultWith("haslo-kopii-1234") });
    const now = await vaultWith("inne-haslo-5678");
    yjsStore.setVaultMeta(now);
    yjsStore.notesMap.delete("z-kopii");
    yjsStore.lockNote("tajna", TOKEN);
    yjsStore.upsertNote(makeNote({ id: "nowa", title: "", content: "", locked: true, vault: TOKEN }));
    expect(privatePlan(backup)).toMatchObject({ keepVault: true, stay: 1, gone: 0, unreadable: 1 });
    await restoreFullBackup(backup, ALL);
    expect(yjsStore.getVaultMeta()).toEqual(now);
    expect([...byId().keys()].sort()).toEqual(["nowa", "tajna", "zwykla"]);
    expect(byId().get("tajna")!.locked).toBe(true);
  });

  it("prywatna i usunięta po dniu kopii nie wraca; na nowym urządzeniu kopia wchodzi cała", async () => {
    const backup = await plainBackup();
    yjsStore.setVaultMeta(await vaultWith("haslo-teraz-1234"));
    yjsStore.lockNote("tajna", TOKEN);
    await sweepPrivateTraces(yjsStore, versionsStore);
    yjsStore.notesMap.delete("tajna");
    expect(privatePlan(backup)).toMatchObject({ stay: 0, gone: 1 });
    await restoreFullBackup(backup, ALL);
    expect([...byId().keys()]).toEqual(["zwykla"]);

    localStorage.clear();
    await yjsStore.resetForTests();
    expect((await restoreFullBackup(backup, ALL)).withheld).toBe(0);
    expect(byId().get("tajna")!.content).toBe("1234");
  });
});

describe("pełny backup — obrazy", () => {
  const IMG = "data:image/png;base64,AAAA";

  it("embeds image bytes in the file and restores them into the store on another device", async () => {
    const ref = await imageStore.putDataUrl(IMG);
    yjsStore.upsertNote(makeNote({ images: [ref] }));
    const text = JSON.stringify(await buildFullBackup());
    expect(text).toContain(IMG);

    await imageStore.resetForTests(); // „inne urządzenie”: obrazu jeszcze nie ma
    await restoreFullBackup(await parseFullBackup(text), ALL);
    expect(yjsStore.projectNotes()[0].images).toEqual([ref]);
    expect(await imageStore.getDataUrl(ref)).toBe(IMG);
  });

  it("keeps the current notes when the images cannot be saved", async () => {
    yjsStore.upsertNote(makeNote({ id: "local" }));
    const backup = await parseFullBackup(JSON.stringify({ version: 2, exportedAt: 1, notes: [makeNote({ id: "z-pliku", images: [IMG] })], labels: [], folders: [] }));
    const spy = vi.spyOn(imageStore, "ingest").mockRejectedValue(new Error("QuotaExceededError"));
    await expect(restoreFullBackup(backup, ALL)).rejects.toThrow();
    spy.mockRestore();
    expect(yjsStore.projectNotes().map((n) => n.id)).toEqual(["local"]);
  });
});

describe("pełny backup v3 — załączniki", () => {
  async function addFile(name: string, text: string, type = "text/plain") {
    const bytes = new TextEncoder().encode(text);
    const hash = await imageStore.putBytes(bytes, type);
    return { hash, name, size: bytes.length, type };
  }

  it("embeds attachment bytes once and restores them on another device", async () => {
    const att = await addFile("notatki.txt", "treść pliku");
    yjsStore.upsertNote(makeNote({ id: "a", attachments: [att] }));
    yjsStore.upsertNote(makeNote({ id: "b", attachments: [att] }));
    const { backup, attachments } = await buildFullBackupWithReport();
    expect(backup.version).toBe(3);
    expect(Object.keys(backup.attachmentBlobs ?? {})).toEqual([att.hash]);
    expect(describeSkippedAttachments(attachments)).toBeNull();

    const text = JSON.stringify(backup);
    await imageStore.resetForTests();
    await restoreFullBackup(await parseFullBackup(text), ALL);
    expect(imageStore.has(att.hash)).toBe(true);
    const note = yjsStore.projectNotes().find((n) => n.id === "a")!;
    expect(note.attachments).toEqual([att]);
  });

  it("K6.2: zaszyfrowane pliki notatek prywatnych wchodzą do kopii i wracają z typem skarbca; ponad budżet — w raporcie", async () => {
    const { encryptVaultFile, VAULT_BLOB_MIME } = await import("./vaultFiles");
    const enc = await encryptVaultFile(new TextEncoder().encode("tajny plik"));
    const ref = await imageStore.putBytes(enc.bytes, VAULT_BLOB_MIME);
    const vault = "v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBB";
    yjsStore.upsertNote(makeNote({ id: "p", title: "", content: "", locked: true, vault, vaultBlobs: [ref] }));
    const { backup, attachments } = await buildFullBackupWithReport();
    expect(Object.keys(backup.attachmentBlobs ?? {})).toContain(ref);
    expect(describeSkippedAttachments(attachments)).toBeNull();

    const text = JSON.stringify(backup);
    await imageStore.resetForTests();
    await restoreFullBackup(await parseFullBackup(text), ALL);
    expect((await imageStore.get(ref))?.type).toBe(VAULT_BLOB_MIME);
    expect(yjsStore.projectNotes().find((n) => n.id === "p")!.vaultBlobs).toEqual([ref]);

    const tight = await buildFullBackupWithReport({ attachmentBudget: 0 });
    expect(tight.attachments.vaultFiles).toBe(1);
    expect(tight.backup.skipped?.vaultFiles).toBe(1);
    expect(describeBackupSkipped(tight.backup.skipped)).toContain("zaszyfrowane pliki notatek prywatnych: 1");
  });

  it("reads a v2 file without attachments (notes get no manifest)", async () => {
    const v2 = { version: 2, exportedAt: 1, notes: [makeNote({ id: "old" })], labels: [], folders: [] };
    const backup = await parseFullBackup(JSON.stringify(v2));
    expect(backup.attachmentBlobs).toBeUndefined();
    expect(backup.notes[0].attachments).toBeUndefined();
    await restoreFullBackup(backup, ALL);
    expect(yjsStore.projectNotes()[0].attachments).toBeUndefined();
  });

  it("drops malformed manifest entries instead of rejecting the note", async () => {
    const raw = { version: 3, exportedAt: 1, labels: [], folders: [], notes: [{
      ...makeNote({ id: "x" }),
      attachments: [{ hash: "nie-hash", name: "a", size: 1, type: "" }, { hash: "c".repeat(64), name: "plik.txt", size: 5, type: "text/plain" }, 7],
    }] };
    const backup = await parseFullBackup(JSON.stringify(raw));
    expect(backup.notes[0].attachments).toEqual([{ hash: "c".repeat(64), name: "plik.txt", size: 5, type: "text/plain" }]);
  });

  it("reports attachments whose bytes are not on this device", async () => {
    yjsStore.upsertNote(makeNote({ id: "m", attachments: [{ hash: "d".repeat(64), name: "obcy.pdf", size: 10, type: "application/pdf" }] }));
    const { attachments } = await buildFullBackupWithReport();
    expect(attachments.missing.map((a) => a.name)).toEqual(["obcy.pdf"]);
    expect(describeSkippedAttachments(attachments)).toContain("nieobecne");
  });

  it("reports journal photos left out of the backup instead of dropping them silently", async () => {
    yStudy.addEntry({ id: "j", at: 1, kind: "ok", topic: null, text: "x", site: "", checked: [], images: ["e".repeat(64)] });
    const { attachments } = await buildFullBackupWithReport();
    expect(attachments.journalPhotos).toBe(1);
    expect(describeSkippedAttachments(attachments)).toContain("zdjęcia z budowy");
  });

  it("przy przekroczonym budżecie liczy załączniki, zdjęcia dziennika i pliki budów osobno", async () => {
    const att = await addFile("duzy.txt", "0123456789");
    yjsStore.upsertNote(makeNote({ id: "z", attachments: [att] }));
    const photo = await imageStore.putDataUrl("data:image/png;base64,AAAA");
    yStudy.addEntry({ id: "j2", at: 1, kind: "ok", topic: null, text: "x", site: "", checked: [], images: [photo] });
    const plan = await imageStore.putDataUrl("data:image/png;base64,BBBB");
    yStudy.setSiteList("budowa-1", "docs", [{ id: plan, name: "rzut.png", size: 4, type: "image/png", at: 1 }], []);

    // Budżet 0: nic nie wchodzi; każdy pominięty bajt trafia do swojej kategorii.
    const { backup, attachments } = await buildFullBackupWithReport({ attachmentBudget: 0 });
    expect(attachments.tooLarge.map((a) => a.name)).toEqual(["duzy.txt"]);
    expect(attachments.journalPhotos).toBe(1);
    expect(attachments.siteDocs).toBe(1);
    // Ten sam raport trafia do pliku jako liczby, żeby okno przywracania mogło powiedzieć, czego w nim nie ma.
    expect(backup.skipped).toEqual({ tooLarge: 1, missing: 0, journalPhotos: 1, siteDocs: 1, recordings: 0 , plans: 0 });
    expect(describeBackupSkipped(backup.skipped)).toBe(
      "Ten plik nie zawiera: załączniki za duże na kopię: 1, zdjęcia z budowy: 1, pliki budów (plany, PDF): 1. " +
      "Zdjęcia dziennika i pliki budów zostały tylko na tamtym urządzeniu.",
    );
    expect(describeSkippedAttachments(attachments)).toBe(
      "Pominięte załączniki: 1 za duże na kopię (limit 100 MB na wszystkie pliki). Zostaną w notatkach jako wpisy bez zawartości. " +
      "Pominięte zdjęcia z budowy: 1 — zostaną tylko na tym urządzeniu. " +
      "Pominięte pliki budów (plany, PDF): 1 — zostaną tylko na tym urządzeniu.",
    );
  });

  it("bez przekroczenia budżetu pliki budów wchodzą do kopii i nie są raportowane", async () => {
    const plan = await imageStore.putDataUrl("data:image/png;base64,CCCC");
    yStudy.setSiteList("budowa-2", "docs", [{ id: plan, name: "plan.png", size: 4, type: "image/png", at: 1 }], []);
    const { backup, attachments } = await buildFullBackupWithReport();
    expect(Object.keys(backup.attachmentBlobs ?? {})).toContain(plan);
    expect(attachments.siteDocs).toBe(0);
    expect(describeSkippedAttachments(attachments)).toBeNull();
    expect(backup.skipped).toEqual({ tooLarge: 0, missing: 0, journalPhotos: 0, siteDocs: 0, recordings: 0 , plans: 0 });
    expect(describeBackupSkipped(backup.skipped)).toBeNull();
  });

  it("kopia bez obrazów planów (wybór w Ustawieniach): obrazy pominięte bez ostrzeżenia, okno przywracania o nich mówi", async () => {
    const image = await imageStore.putDataUrl("data:image/png;base64,DDDD");
    const work = await imageStore.putDataUrl("data:image/png;base64,EEEE");
    yjsStore.doc.getMap("plans").set(`p${String.fromCharCode(1)}x`, { image: { ref: image, size: 3 }, work: { ref: work } });

    const full = await buildFullBackupWithReport();
    expect(Object.keys(full.backup.attachmentBlobs ?? {})).toEqual(expect.arrayContaining([image, work]));

    const { backup, attachments } = await buildFullBackupWithReport({ planImages: false });
    expect(Object.keys(backup.attachmentBlobs ?? {})).not.toContain(image);
    expect(Object.keys(backup.attachmentBlobs ?? {})).not.toContain(work);
    expect(attachments.plansExcluded).toBe(2);
    expect(describeSkippedAttachments(attachments)).toBeNull();
    expect(backup.skipped?.plans).toBe(2);
    expect(describeBackupSkipped(backup.skipped)).toBe("Ten plik nie zawiera: obrazy analiz planów: 2.");
  });

  it("kopia bez podpisów klientów (P2.4): obraz podpisu pominięty bez ostrzeżenia, domyślnie w kopii", async () => {
    const sig = await imageStore.putDataUrl("data:image/png;base64,FFFF");
    yjsStore.doc.getMap("studySites").set("budowa-s", { id: "budowa-s", name: "Leśna", signature: { image: sig, name: "Jan", at: 5 } });

    const full = await buildFullBackupWithReport();
    expect(Object.keys(full.backup.attachmentBlobs ?? {})).toContain(sig);

    const { backup, attachments } = await buildFullBackupWithReport({ signatures: false });
    expect(Object.keys(backup.attachmentBlobs ?? {})).not.toContain(sig);
    expect(attachments.signaturesExcluded).toBe(1);
    expect(attachments.journalPhotos).toBe(0);
    expect(describeSkippedAttachments(attachments)).toBeNull();
  });
});

describe("D7: kolejność bajtów budowy w kopii", () => {
  it("przy ciasnym budżecie podpis i plik budowy wchodzą przed zdjęciem, a pominięty podpis ma własny licznik", async () => {
    const png = (c: string, n: number) => `data:image/png;base64,${c.repeat(n)}`;
    const photo = await imageStore.putDataUrl(png("G", 400));
    const sig = await imageStore.putDataUrl(png("H", 40));
    const plan = await imageStore.putDataUrl(png("I", 40));
    yStudy.addEntry({ id: "d7", at: 9, kind: "ok", topic: null, text: "x", site: "", checked: [], images: [photo] });
    yjsStore.doc.getMap("studySites").set("budowa-d7", { id: "budowa-d7", name: "Leśna", signature: { image: sig, name: "Jan", at: 5 } });
    yStudy.setSiteList("budowa-d7", "docs", [{ id: plan, name: "rzut.png", size: 30, type: "image/png", at: 1 }], []);

    const tight = await buildFullBackupWithReport({ attachmentBudget: 200 });
    expect(Object.keys(tight.backup.attachmentBlobs ?? {})).toEqual(expect.arrayContaining([sig, plan]));
    expect(Object.keys(tight.backup.attachmentBlobs ?? {})).not.toContain(photo);
    expect(tight.attachments.signaturesSkipped).toBeUndefined();

    const none = await buildFullBackupWithReport({ attachmentBudget: 0 });
    expect(none.attachments.signaturesSkipped).toBe(1);
    expect(none.attachments.journalPhotos).toBe(1);
    expect(describeSkippedAttachments(none.attachments)).toContain("podpisy klientów: 1");
    expect(describeBackupSkipped(none.backup.skipped)).toContain("podpisy klientów: 1");
  });
});

describe("Nauka w pełnej kopii", () => {
  const entry = { id: "j1", at: 5, kind: "problem" as const, topic: "spadki", text: "Za mały spadek", site: "Leśna 4", checked: [], images: [] };

  it("niesie dziennik w sekcji study i w dawnym kształcie wśród ustawień; przywraca do Yjs", async () => {
    yStudy.addEntry(entry);
    yStudy.recordRound("dev-a", 80, "2026-10-14", [], []);
    yStudy.setSite("Leśna 4");
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    expect(cleanDump(JSON.parse(backup.study!)).journal).toEqual([entry]);
    expect(JSON.parse(backup.settings!["kaczy.study.v1"])).toMatchObject({ rounds: 1, bestPercent: 80, lastDay: "2026-10-14", streak: 1 });

    yStudy.removeEntry("j1");
    await restoreFullBackup(backup, { ...ALL, study: false });
    expect(yStudy.get().journal).toEqual([]);
    await restoreFullBackup(backup, ALL);
    expect(yStudy.get()).toMatchObject({ journal: [entry], rounds: 1, site: "Leśna 4" });
    expect(localStorage.getItem("kaczy.study.v1")).toBeNull();
  });

  it("wpis Nauki o nieznanym rodzaju odpada przy przywracaniu, a liczba odrzuconych wraca do UI", async () => {
    const bad = { ...entry, id: "bad", kind: "nieznany" };
    const old = { version: 3, exportedAt: 1, notes: [], labels: [], folders: [], study: JSON.stringify({ journal: [entry, bad] }) };
    const { studyDropped } = await restoreFullBackup(await parseFullBackup(JSON.stringify(old)), ALL);
    expect(studyDropped).toBe(1);
    expect(yStudy.get().journal).toEqual([entry]);
  });

  it("odżywki i odhaczenia wracają z kopii, a przywracanie nie kasuje tego, co dodano później", async () => {
    const s = addSupplement({ name: "Kreatyna", dose: "1 łyżka", when: "rano" });
    expect(s).not.toBeNull();
    setSupplementTaken(s!.id, true, "2026-10-20");
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    expect(JSON.parse(backup.supplements!).list.map((x: { name: string }) => x.name)).toEqual(["Kreatyna"]);

    removeSupplement(s!.id);
    expect(supplementDump().list).toEqual([]);
    await restoreFullBackup(backup, ALL);
    expect(supplementDump()).toMatchObject({ list: [{ name: "Kreatyna" }], taken: ["2026-10-20|" + s!.id] });

    // Odżywka dodana po kopii zostaje, gdy kopia ją przywraca (scalanie, nie zastępowanie).
    addSupplement({ name: "Omega", when: "wieczorem" });
    await restoreFullBackup(backup, ALL);
    expect(supplementDump().list.map((x) => x.name).sort()).toEqual(["Kreatyna", "Omega"]);
  });

  it("dieta: posiłki i cele wracają z kopii; przywracanie scala i nie kasuje", async () => {
    const m = addMeal({ text: "Owsianka", time: "08:00", kcal: 400, protein: 14, day: "2026-10-20" });
    expect(m).not.toBeNull();
    setDietGoals({ kcal: 2400 });
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    expect(JSON.parse(backup.diet!).meals.map((x: { text: string }) => x.text)).toEqual(["Owsianka"]);

    removeMeal(m!.id);
    expect(dietDump().meals).toEqual([]);
    await restoreFullBackup(backup, ALL);
    expect(dietDump()).toMatchObject({ meals: [{ text: "Owsianka", kcal: 400 }], goals: { kcal: 2400 } });

    addMeal({ text: "Kolacja", day: "2026-10-20" });
    await restoreFullBackup(backup, ALL);
    expect(dietDump().meals.map((x) => x.text).sort()).toEqual(["Kolacja", "Owsianka"]);
  });

  it("trening: dziennik serii i plany wracają z kopii; przywracanie scala", async () => {
    const e = addTrainingEntry({ exerciseId: "triceps-nad-glowa", sets: [{ reps: 10, kg: 8 }], day: "2026-10-20" });
    expect(e).not.toBeNull();
    addPlanDay({ name: "Triceps", exerciseIds: ["triceps-nad-glowa"], targetSets: 3, targetReps: 12 });
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    expect(JSON.parse(backup.training!).entries).toHaveLength(1);

    removeTrainingEntry(e!.id);
    expect(trainingDump().entries).toEqual([]);
    await restoreFullBackup(backup, ALL);
    expect(trainingDump()).toMatchObject({ entries: [{ exerciseId: "triceps-nad-glowa" }], plans: [{ name: "Triceps" }] });
  });

  it("punkty w pomieszczeniach wracają z kopii (H2.1)", async () => {
    const room = addRoom("site-1", "", "lazienka")!;
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    removeRoom("site-1", room.id);
    expect(getSitePoints("site-1").points).toHaveLength(0);
    await restoreFullBackup(backup, ALL);
    expect(getSitePoints("site-1").rooms.map((r) => r.name)).toEqual(["Łazienka"]);
    expect(getSitePoints("site-1").points.map((p) => p.type)).toEqual(["umywalka", "wc-stelaz", "prysznic", "pralka"]);
  });

  it("sposób rozliczenia wraca z kopii (H3.1)", async () => {
    setPointRate("site-1", "wc-stelaz", 250);
    setLump("site-1", 8000);
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    setPointRate("site-1", "wc-stelaz", null);
    setLump("site-1", null);
    expect(getSiteBilling("site-1").lump).toBeUndefined();
    await restoreFullBackup(backup, ALL);
    expect(getSiteBilling("site-1")).toMatchObject({ lump: 8000, typeRates: { "wc-stelaz": 250 } });
  });

  it("zlecenia własne z wyceną wracają z kopii (H3.4)", async () => {
    setJobMeta("fucha-1", { status: "done", scope: "Wymiana baterii" });
    saveQuoteItem("fucha-1", { id: "q1", kind: "labor", name: "Wymiana baterii", qty: 1, unit: "usł.", price: 150, order: 0 });
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    removeJob("fucha-1");
    expect(getJobs().has("fucha-1")).toBe(false);
    await restoreFullBackup(backup, ALL);
    expect(getJobs().get("fucha-1")).toMatchObject({ status: "done", scope: "Wymiana baterii", items: [{ id: "q1", price: 150 }] });
    // 2.7: w kopii może nie być najnowszych faktur, więc okno faktury zapyta o ostatni numer.
    expect(JSON.parse(localStorage.getItem("kaczy.study.issuedNumbers.v1")!)).toMatchObject({ ask: ["FV", "FK"] });
  });

  it("materiał w aucie wraca z kopii (H1.3)", async () => {
    saveVanItem({ id: "v-k", name: "Kolano 16", unit: "szt.", min: 10, at: 1, order: 0 });
    addVanEvent({ id: "e1", item: "v-k", kind: "count", qty: 20, at: 2 });
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    removeVanItem("v-k");
    expect(getVan().items).toHaveLength(0);
    await restoreFullBackup(backup, ALL);
    expect(getVan().items.map((i) => i.name)).toEqual(["Kolano 16"]);
    expect(getVan().events).toMatchObject([{ id: "e1", qty: 20 }]);
  });

  it("zestawy materiału wracają z kopii (H1.2)", async () => {
    saveKit({ id: "k-moj", name: "Moja łazienka", fittings: [{ name: "Kolano 16", qty: 4 }], pipes: [{ name: "Rura PEX 16×2", cm: 600 }] });
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    expect(JSON.parse(backup.kits!).kits.some((k: { id: string }) => k.id === "k-moj")).toBe(true);
    removeKit("k-moj");
    expect(getKits().kits.some((k) => k.id === "k-moj")).toBe(false);
    await restoreFullBackup(backup, ALL);
    expect(getKits().kits.find((k) => k.id === "k-moj")).toMatchObject({ name: "Moja łazienka", pipes: [{ name: "Rura PEX 16×2", cm: 600 }] });
  });

  it("lista przed wejściem wraca z kopii (własne punkty i odhaczenia)", async () => {
    saveEntryCheckItems([{ id: "k-1", text: "Klucz do skrzynki" }]);
    toggleEntryCheck("s1", "2026-10-22", "k-1");
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    expect(JSON.parse(backup.entryCheck!).items).toEqual([{ id: "k-1", text: "Klucz do skrzynki" }]);

    resetEntryCheckItems();
    expect(entryCheckDump().items).toBeUndefined();
    await restoreFullBackup(backup, ALL);
    expect(entryCheckDump().items).toEqual([{ id: "k-1", text: "Klucz do skrzynki" }]);
    expect(entryCheckDump().records.some((r) => r.site === "s1" && r.done.includes("k-1"))).toBe(true);
  });

  it("długi wracają z kopii; przywracanie scala i nie kasuje", async () => {
    const d = addDebt({ person: "Ania", kind: "lent", amount: 12_500, at: "2026-10-20" });
    expect(d).not.toBeNull();
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    expect(JSON.parse(backup.debts!).map((x: { person: string }) => x.person)).toEqual(["Ania"]);

    removeDebt(d!.id);
    expect(debtsDump()).toEqual([]);
    await restoreFullBackup(backup, ALL);
    expect(debtsDump().map((x) => x.person)).toEqual(["Ania"]);

    addDebt({ person: "Marek", kind: "borrowed", amount: 500, at: "2026-10-20" });
    await restoreFullBackup(backup, ALL);
    expect(debtsDump().map((x) => x.person).sort()).toEqual(["Ania", "Marek"]);
  });

  it("klienci i ich budowy wracają z kopii; przywracanie scala i nie nadpisuje", async () => {
    const ania = addClient({ name: "Ania Test", phone: "600 100 200", nip: "5260250274", kind: "company" });
    expect(ania).not.toBeNull();
    linkSiteToClient("budowa-ania", ania!.id);
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    expect(JSON.parse(backup.clients!).clients.map((x: { name: string }) => x.name)).toEqual(["Ania Test"]);

    removeClient(ania!.id);
    expect(clientsDump().clients).toEqual([]);
    await restoreFullBackup(backup, ALL);
    expect(clientsDump().clients.map((x) => x.name)).toEqual(["Ania Test"]);
    expect(clientsDump().sites).toEqual({ "budowa-ania": ania!.id });

    addClient({ name: "Marek Test" });
    await restoreFullBackup(backup, ALL);
    expect(clientsDump().clients.map((x) => x.name).sort()).toEqual(["Ania Test", "Marek Test"]);
  });

  it("cenniki (robocizna i kształtki) wracają z kopii; przywracanie scala, a stara kopia z kluczami localStorage ich importuje", async () => {
    setPricing({ items: [{ id: "p1", name: "WC podwieszane", price: 350, pointType: "H-4", createdAt: 1 }] });
    setFittingPrice("Kolano 16", 4.5);
    const backup = await parseFullBackup(JSON.stringify(await buildFullBackup()));
    expect(JSON.parse(backup.pricing!).labor.map((x: { name: string }) => x.name)).toEqual(["WC podwieszane"]);

    setPricing({ items: [] });
    setFittingPrice("Kolano 16", null);
    await restoreFullBackup(backup, ALL);
    expect(getPricing().items.map((i) => i.name)).toEqual(["WC podwieszane"]);
    expect(getPrices()).toEqual({ "kolano 16": 4.5 });

    // Kopia sprzed synchronizacji cenników: ceny siedzą wśród ustawień pod starymi kluczami.
    const old = { version: 3, exportedAt: 1, notes: [], labels: [], folders: [], settings: {
      "kaczy.study.pricing.v1": JSON.stringify({ items: [{ id: "x", name: "Wymiana baterii", price: 120, pointType: "H-4", createdAt: 2 }] }),
      "kaczy.study.prices.v1": JSON.stringify({ trojnik: 6 }),
    } };
    await restoreFullBackup(await parseFullBackup(JSON.stringify(old)), ALL);
    expect(getPricing().items.map((i) => i.name).sort()).toEqual(["WC podwieszane", "Wymiana baterii"]);
    expect(getPrices()).toEqual({ "kolano 16": 4.5, trojnik: 6 });
    expect(localStorage.getItem("kaczy.study.pricing.v1")).toBeNull();
  });

  it("stara kopia bez sekcji klientów nie rusza kartoteki", async () => {
    const klient = addClient({ name: "Zostaje" });
    const old = { version: 3, exportedAt: 1, notes: [], labels: [], folders: [] };
    await restoreFullBackup(await parseFullBackup(JSON.stringify(old)), ALL);
    expect(clientsDump().clients.map((x) => x.id)).toContain(klient!.id);
  });

  it("czyta starą kopię, w której Nauka była tylko wśród ustawień", async () => {
    const legacy = { journal: [entry], rounds: 3, bestPercent: 90, streak: 2, lastDay: "2026-10-12", board: { spadki: "doing" } };
    const old = { version: 3, exportedAt: 1, notes: [], labels: [], folders: [], settings: { "kaczy.study.v1": JSON.stringify(legacy) } };
    await restoreFullBackup(await parseFullBackup(JSON.stringify(old)), ALL);
    expect(yStudy.get()).toMatchObject({ journal: [entry], rounds: 3, bestPercent: 90, streak: 2, lastDay: "2026-10-12", board: { spadki: "doing" } });
  });
});

describe("ustawienia w kopii — zakres i push", () => {
  it("carries review day, badge and vault auto-lock, but not the sync pairing code or dictation consent", async () => {
    localStorage.setItem("kaczy:review.day", "5");
    localStorage.setItem("kaczy:badge.enabled", "false");
    localStorage.setItem("kaczy.vault.autolock.v1", "10");
    localStorage.setItem("kaczy.dictation.consent", "yes");
    localStorage.setItem("kaczy.sync.v1", JSON.stringify({ code: "SEKRET" }));
    const backup = await buildFullBackup();
    expect(backup.settings?.["kaczy:review.day"]).toBe("5");
    expect(backup.settings?.["kaczy:badge.enabled"]).toBe("false");
    expect(backup.settings?.["kaczy.vault.autolock.v1"]).toBe("10");
    expect(backup.settings?.["kaczy.dictation.consent"]).toBeUndefined();
    expect(JSON.stringify(backup)).not.toContain("SEKRET");
  });

  it("Z-15.4 p. 11: zapis wymiany kodu, v2Only i mapa syncControl nie trafiają do kopii", async () => {
    localStorage.setItem("kaczy.sync.rekey.v1", JSON.stringify({ v: 1, oldCode: "STARYSEKRET1", newCode: "NOWYSEKRET".padEnd(28, "A") }));
    localStorage.setItem("kaczy.sync.v2only.v1", JSON.stringify({ Tablet: 1 }));
    yjsStore.doc.getMap("syncControl").set(`rekey:${"a".repeat(32)}`, { v: 1, tag: "b".repeat(32), at: 1 });
    const text = JSON.stringify(await buildFullBackup());
    for (const needle of ["kaczy.sync.rekey", "kaczy.sync.v2only", "STARYSEKRET1", "NOWYSEKRET", "syncControl", "b".repeat(32)]) {
      expect(text, needle).not.toContain(needle);
    }
  });

  it("restores push switched off, without device state and WITHOUT the server address (a malicious backup must not redirect the token)", async () => {
    const backup = await buildFullBackup();
    backup.settings = {
      ...backup.settings,
      "kaczy.push.v1": JSON.stringify({ server: "https://push.example.com", enabled: true, sentHash: "abc", last: { at: 1, ok: true } }),
    };
    await restoreFullBackup(backup, { versions: false, settings: true, achievements: false, shifts: false, study: false });
    const restored = JSON.parse(localStorage.getItem("kaczy.push.v1")!);
    expect(restored).toEqual({ server: "", enabled: false, off: [] });
  });

  it("keeps switched-off push categories when restoring", async () => {
    const backup = await buildFullBackup();
    backup.settings = { ...backup.settings, "kaczy.push.v1": JSON.stringify({ server: "https://p.example.com", enabled: true, off: ["raporty", "serwis"] }) };
    await restoreFullBackup(backup, { versions: false, settings: true, achievements: false, shifts: false, study: false });
    expect(JSON.parse(localStorage.getItem("kaczy.push.v1")!).off).toEqual(["raporty", "serwis"]);
  });
});
