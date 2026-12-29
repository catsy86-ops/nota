import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { _electron } from "@playwright/test";

/**
 * Próba powłoki na komputerze: `npm --prefix desktop run smoke` (po `npm run build`). Osobny, tymczasowy profil, więc nie
 * rusza danych zainstalowanej aplikacji. `SMOKE_SHOT=plik.png` zapisuje zrzut okna.
 */
const here = import.meta.dirname;
const profile = mkdtempSync(path.join(tmpdir(), "notki-desktop-"));
const start = () => _electron.launch({ executablePath: createRequire(import.meta.url)("electron"), args: [here, `--user-data-dir=${profile}`] });
const fail = [];
const check = (name, ok, info = "") => { console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : ` ${info}`}`); if (!ok) fail.push(name); };

try {
  let app = await start();
  let page = await app.firstWindow();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("notepad.exe")) errors.push(m.text()); }); // próba `file:` niżej ma zostać zablokowana
  await page.waitForSelector("main", { timeout: 30_000 });
  check("adres aplikacji", page.url().startsWith("app://notki/"), page.url());
  const env = await page.evaluate(async () => ({
    secure: isSecureContext, node: typeof window.require, notify: Notification.permission, sw: (await navigator.serviceWorker?.getRegistrations().catch(() => []))?.length ?? 0,
    csp: (await fetch("/")).headers.get("content-security-policy"), picker: "showSaveFilePicker" in window, idb: (await indexedDB.databases()).length,
  }));
  check("bezpieczny kontekst, bez Node w stronie", env.secure && env.node === "undefined", JSON.stringify(env));
  check("polityka CSP", !!env.csp?.includes("script-src 'self'"));
  check("powiadomienia dozwolone, bez service workera", env.notify === "granted" && env.sw === 0, JSON.stringify(env));
  check("baza danych i zapis do pliku", env.idb > 0 && env.picker, JSON.stringify(env));

  await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = async (u) => { globalThis.opened.push(u); }; });
  await page.evaluate(() => { window.open("https://example.com/", "_blank", "noopener"); window.open("file:///C:/Windows/notepad.exe"); });
  await page.waitForTimeout(500);
  const opened = await app.evaluate(() => globalThis.opened);
  check("link na zewnątrz idzie do przeglądarki, file: nigdzie", JSON.stringify(opened) === '["https://example.com/"]' && app.windows().length === 1, JSON.stringify(opened));

  const blob = app.waitForEvent("window");
  await page.evaluate(() => { const w = window.open("", "_blank"); w.location.href = URL.createObjectURL(new Blob(["<p>zalacznik</p>"], { type: "text/html" })); });
  const child = await blob;
  await child.waitForSelector("text=zalacznik", { timeout: 5_000 }).then(() => check("załącznik w osobnym oknie", true), (e) => check("załącznik w osobnym oknie", false, String(e).slice(0, 200)));
  await child.close();

  await page.evaluate(() => localStorage.setItem("kaczy.tour.seen.v1", "1"));
  await page.goto("app://notki/praca");
  await page.getByRole("tab", { name: "Dziennik" }).waitFor({ timeout: 15_000 }).then(() => check("adres widoku (/praca)", true), () => check("adres widoku (/praca)", false, page.url()));
  await page.goto("app://notki/notatki?nowa=1").catch(() => {});
  await page.evaluate(async () => { localStorage.setItem("proba", "zostaje"); });
  if (process.env.SMOKE_SHOT) { await page.goto("app://notki/dzis"); await page.waitForTimeout(3500); await page.screenshot({ path: process.env.SMOKE_SHOT }); }
  check("bez błędów w konsoli", errors.length === 0, errors.slice(0, 5).join(" | "));
  await app.close();

  app = await start();
  page = await app.firstWindow();
  await page.waitForSelector("main", { timeout: 30_000 });
  check("dane zostają po zamknięciu", await page.evaluate(() => localStorage.getItem("proba") === "zostaje"));
  await app.close();
} finally {
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
process.exit(fail.length ? 1 : 0);
