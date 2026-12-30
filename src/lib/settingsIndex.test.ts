import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { pushPrefs } from "@/lib/push/prefs";
import { SETTINGS_INDEX, searchSettings } from "./settingsIndex";

const dir = resolve(process.cwd(), "src/components/settings");
const sources = [
  ...readdirSync(dir).filter((f) => f.endsWith(".tsx") && !f.includes(".test.")).map((f) => join(dir, f)),
  resolve(process.cwd(), "src/components/SyncSettings.tsx"),
].map((p) => readFileSync(p, "utf8")).join("\n");

describe("indeks Ustawień w palecie", () => {
  it.each(SETTINGS_INDEX.flatMap((e) => e.at ? [] : [e.title, ...(e.also ?? [])]))("sekcja „%s” nadal istnieje w kodzie Ustawień", (title) => {
    // Tytuł wprost albo jako jedna z gałęzi wyrażenia (np. inny tytuł w APK: `title={native ? "…" : "…"}`).
    const esc = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Do tego tytuł z wartością na końcu (`Autozapis ${…}`), przełącznik (`label`) i zwykły nagłówek (Sync).
    expect(sources).toMatch(new RegExp(`title=(?:"${esc}"|\\{[^}]*"${esc}"[^}]*\\}|\\{\`${esc} )|label="${esc}"|<h3[^>]*>${esc}<`));
  });

  it("szuka bez polskich znaków i po słowach zastępczych", () => {
    expect(searchSettings("krój")[0]?.title).toBe("Krój tekstu");
    expect(searchSettings("czcionka").map((e) => e.title)).toContain("Krój tekstu");
    expect(searchSettings("skarbiec")[0]).toMatchObject({ title: "Prywatne notatki", tab: "general" });
    expect(searchSettings("jasnosc")[0]?.title).toBe("Jasność");
  });

  it("początek słowa, nie środek: „sta” znajduje stawkę, a nie pół spisu", () => {
    expect(searchSettings("sta", 50).map((e) => e.title)).toEqual(expect.arrayContaining(["Cennik robocizny (zlecenia własne)"]));
    expect(searchSettings("sta", 50).length).toBeLessThan(6);
    expect(searchSettings("wieczor", 12).map((e) => e.title)).toContain("Styl na noc");
    expect(searchSettings("kopia")[0].title).toMatch(/^Kopi/);
  });

  it("znajduje parowanie, autozapis i kosz; samo „ustawienia” niczego nie zawęża", () => {
    expect(searchSettings("parowanie")[0]).toMatchObject({ title: "Dodaj urządzenie", tab: "sync" });
    expect(searchSettings("qr")[0]?.title).toBe("Dodaj urządzenie");
    expect(searchSettings("autosave")[0]?.title).toBe("Autozapis");
    expect(searchSettings("kosz").map((e) => e.title)).toContain("Pytaj przed przeniesieniem do kosza");
    expect(searchSettings("ustawienia autozapis")[0]?.title).toBe("Autozapis");
    expect(searchSettings("ustawienia")).toEqual([]);
  });

  it("alarm, budzik i cisza prowadzą do Powiadomień", () => {
    for (const q of ["alarm", "budzik", "cisza"]) expect(searchSettings(q)[0], q).toMatchObject({ tab: "notifications" });
    expect(searchSettings("cisza")[0].title).toBe("Godziny ciszy");
  });

  it("„Poranne podsumowanie” dopiero przy włączonych powiadomieniach, „Alarmy telefonu” tylko w APK", () => {
    const before = pushPrefs.get();
    const titles = () => searchSettings("alarm", 20).map((e) => e.title);
    expect(titles()).not.toContain("Poranne podsumowanie");
    pushPrefs.set({ ...before, enabled: true });
    expect(titles()).toContain("Poranne podsumowanie");
    pushPrefs.set(before);
    expect(titles()).not.toContain("Alarmy telefonu");
  });

  it("bez zapisu do plików nie proponuje „Miejsca zapisu kopii”", () => {
    expect(searchSettings("folder", 20).map((e) => e.title)).not.toContain("Miejsce zapisu kopii");
  });

  it("puste i jednoznakowe zapytanie nic nie zwraca", () => {
    expect(searchSettings("")).toEqual([]);
    expect(searchSettings("a")).toEqual([]);
  });
});
